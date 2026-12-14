import { SEED_HASH, SEED_SALT } from "@/lib/password";
import { kindFor, sampleCover } from "@/lib/photos";
import { refundTermsOf } from "./rules";
import { DB_VERSION, createSeed } from "./seed";
import type { Booking, DbState, Package, PackageContent } from "./types";

/**
 * Upgrades saved data (localStorage) to the current DB_VERSION.
 *
 * - current version: returned as it is.
 * - v2: seed packages (and their pending edits) still carrying the old seed refund text with no
 *   terms get the seed's terms and text; a refund window that is not a whole number of days, 0 or
 *   more, is dropped; bookings without terms get a snapshot of their package.
 * - v3: bookings the organizer typed in (a removed feature) are dropped with their payments and refunds.
 * - v4: sample trips get a cover. v5: sample (.test) accounts get the demo password.
 * - v6: there is no organizer approval any more, so a request waiting for one waits for payment instead.
 * - v7: travel funds become Lakbay credit (any organizer); open refunds lose their approval steps and wait to be sent.
 * - anything else, or data missing its lists: null, and the caller starts from a fresh seed.
 *
 * Never changes the object it is given.
 */

/** Refund texts the seed used before packages had refund terms (commit 39710a8). */
const OLD_STANDARD =
  "Full refund of verified payments if you cancel 14 or more days before departure. 50% from 7 to 13 days. No refund within 6 days. If the organizer cancels, you get a full refund.";
const OLD_STRICT =
  "Down payment is non-refundable once approved. Balance is refunded in full if you cancel 10 or more days before departure. If the organizer cancels, you get a full refund.";
const OLD_SEED_TEXT: Record<string, string> = {
  pk_siargao: OLD_STANDARD,
  pk_elnido: OLD_STANDARD,
  pk_batanes: OLD_STRICT,
  pk_sagada: OLD_STANDARD,
  pk_moalboal: OLD_STANDARD,
  pk_pulag: OLD_STANDARD,
  pk_camiguin: OLD_STANDARD,
  pk_coron: OLD_STANDARD,
  pk_bohol_review: OLD_STANDARD,
  pk_draft: "",
};

const LISTS = [
  "users",
  "organizers",
  "packages",
  "bookings",
  "payments",
  "refunds",
  "reviews",
  "questions",
  "messages",
  "announcements",
  "notifications",
  "reports",
] as const;

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Every list item is an object keyed by a string id (organizers by userId). */
const hasId = (v: unknown): v is Record<string, unknown> => isObject(v) && typeof v.id === "string";

/** Enough shape that the app can run on it; the rest is trusted as this app wrote it. */
function wellFormed(s: Record<string, unknown>): boolean {
  if (!LISTS.every((k) => Array.isArray(s[k]))) return false;
  if (s.sessionUserId !== null && typeof s.sessionUserId !== "string") return false;
  if (typeof s.seq !== "number" || typeof s.demoOffsetMs !== "number" || typeof s.seededAt !== "string") return false;
  for (const k of LISTS) {
    const items = s[k] as unknown[];
    const ok =
      k === "organizers"
        ? items.every((o) => isObject(o) && typeof o.userId === "string")
        : items.every(hasId);
    if (!ok) return false;
  }
  return (
    (s.packages as Record<string, unknown>[]).every((p) => isObject(p.content)) &&
    (s.bookings as Record<string, unknown>[]).every((b) => typeof b.packageId === "string")
  );
}

/**
 * Seed content from before refund terms: both fields unset AND the seed's old text untouched.
 * Both unset with any other text is a deliberate "refundable, no window" choice made in the
 * editor after 39710a8, so it is kept.
 */
function upgradeSeedContent(id: string, c: PackageContent, now: PackageContent): PackageContent {
  if (c.refundable !== undefined || c.refundDaysBefore !== undefined) return c;
  if (c.refundPolicy !== OLD_SEED_TEXT[id]) return c;
  const next = { ...c, refundPolicy: now.refundPolicy };
  if (now.refundable !== undefined) next.refundable = now.refundable;
  if (now.refundDaysBefore !== undefined) next.refundDaysBefore = now.refundDaysBefore;
  return next;
}

/** A refund window that is not a whole number of days, 0 or more, is dropped (as if never set). */
function dropBadRefundDays(c: PackageContent): PackageContent {
  if (!("refundDaysBefore" in c)) return c;
  const days: unknown = c.refundDaysBefore;
  if (typeof days === "number" && Number.isInteger(days) && days >= 0) return c;
  const next = { ...c };
  delete next.refundDaysBefore;
  return next;
}

function fromV2(s: DbState): DbState {
  const seed = new Map(createSeed().packages.map((p) => [p.id, p.content]));

  const packages = s.packages.map((p): Package => {
    const now = seed.get(p.id);
    const isSeed = !!now && Object.hasOwn(OLD_SEED_TEXT, p.id); // otherwise user-created
    let content = isSeed ? upgradeSeedContent(p.id, p.content, now) : p.content;
    // A pending edit of the same package follows the same rule, so an untouched old text
    // ends up identical to the upgraded content and the admin diff shows no refund change.
    let pendingEdit = isSeed && isObject(p.pendingEdit) ? upgradeSeedContent(p.id, p.pendingEdit, now) : p.pendingEdit;
    content = dropBadRefundDays(content);
    if (isObject(pendingEdit)) pendingEdit = dropBadRefundDays(pendingEdit);
    return content === p.content && pendingEdit === p.pendingEdit ? p : { ...p, content, pendingEdit };
  });

  const byId = new Map(packages.map((p) => [p.id, p]));
  const bookings = s.bookings.map((b): Booking => {
    if (b.refundTerms) return b;
    const p = byId.get(b.packageId);
    return p ? { ...b, refundTerms: refundTermsOf(p.content) } : b;
  });

  return { ...s, version: 3, packages, bookings };
}

/** Version 3 let organizers add bookings for people with no account. Those go, which frees their seats. */
function fromV3(s: DbState): DbState {
  const gone = new Set(s.bookings.filter((b) => "walkIn" in b).map((b) => b.id));
  return {
    ...s,
    version: 4,
    bookings: s.bookings.filter((b) => !gone.has(b.id)),
    payments: s.payments.filter((p) => !gone.has(p.bookingId)),
    // Before version 4 the organizer's approval was the last one. Now Lakbay approves next, so an approved refund that was not sent yet waits for Lakbay.
    refunds: s.refunds.filter((r) => !gone.has(r.bookingId)).map((r) => (r.status === "approved" ? { ...r, status: "organizer_approved" as const } : r)),
  };
}

/** Version 4 trips had no photos. The sample trips get a generated cover; trips an organizer made stay as they are. */
const SAMPLE_TRIPS = new Set(["pk_siargao", "pk_elnido", "pk_batanes", "pk_sagada", "pk_moalboal", "pk_pulag", "pk_camiguin", "pk_coron", "pk_bohol_review", "pk_draft"]);
function fromV4(s: DbState): DbState {
  const cover = <T extends { photos: string[]; destination: string }>(c: T): T => (c.photos.length === 0 ? { ...c, photos: [sampleCover(kindFor(c.destination))] } : c);
  return {
    ...s,
    version: 5,
    packages: s.packages.map((p) => (SAMPLE_TRIPS.has(p.id) ? { ...p, content: cover(p.content), pendingEdit: p.pendingEdit ? cover(p.pendingEdit) : p.pendingEdit } : p)),
  };
}

/** Version 5 accounts had no passwords. The sample (.test) accounts get the demo password; real ones set one via Can't sign in. */
function fromV5(s: DbState): DbState {
  return {
    ...s,
    version: 6,
    users: s.users.map((u) => (u.email.toLowerCase().endsWith(".test") && !u.passwordHash ? { ...u, salt: SEED_SALT, passwordHash: SEED_HASH } : u)),
  };
}

/**
 * Version 6 bookings waited for the organizer's approval ("pending"). Approval is gone: such a booking now waits
 * for payment, keeping its 24-hour clock. The travel fund it meant to use on approval is not applied; the traveler
 * pays as usual. Unpaid, it takes no seat (see holdsSeats).
 */
function fromV6(s: DbState): DbState {
  return {
    ...s,
    version: 7,
    bookings: s.bookings.map((b): Booking => {
      if ((b.status as string) !== "pending") return b;
      const next = { ...b, status: "awaiting_payment" as const, holdReason: "receipt_upload" as const };
      delete (next as { useFundId?: string }).useFundId;
      return next;
    }),
  };
}

interface OldFund {
  id: string;
  travelerId: string;
  organizerId?: string;
  total: number;
  amount: number;
  expiresOn: string;
  sourceBookingId: string;
  remindedAt?: string;
}

/**
 * Version 7 kept travel funds tied to one organizer: each becomes Lakbay credit with the same id (payments point to it),
 * money and expiry, usable with any organizer. Refund approvals are gone: every refund still open (asked, or approved
 * by one side) is owed back as a mandatory refund waiting to be sent, at the same amount, so no money is lost.
 */
function fromV7(s: DbState): DbState {
  const { travelFunds, ...rest } = s as DbState & { travelFunds?: OldFund[] };
  const credits = (travelFunds ?? []).map((f) => ({
    id: f.id,
    travelerId: f.travelerId,
    total: f.total,
    amount: f.amount,
    // Funds lasted a year: issued 365 days before they expire.
    issuedAt: new Date(new Date(`${f.expiresOn}T00:00:00+08:00`).getTime() - 365 * 86_400_000).toISOString(),
    expiresOn: f.expiresOn,
    sourceBookingId: f.sourceBookingId,
    ...(f.remindedAt ? { remindedAt: f.remindedAt } : {}),
  }));
  return {
    ...rest,
    version: DB_VERSION,
    credits: [...(s.credits ?? []), ...credits],
    refunds: s.refunds.map((r) => (r.status === "requested" || r.status === "organizer_approved" ? { ...r, status: "approved" as const, mandatory: true } : r)),
  };
}

/** The removed demo clock could leave saved data ahead of real time: load it at real time. */
function realTime(s: DbState | null): DbState | null {
  return s && s.demoOffsetMs !== 0 ? { ...s, demoOffsetMs: 0 } : s;
}

export function migrate(raw: unknown): DbState | null {
  return realTime(upgrade(raw));
}

function upgrade(raw: unknown): DbState | null {
  if (!isObject(raw) || !wellFormed(raw)) return null;
  if (raw.version === DB_VERSION) return raw as unknown as DbState;
  if (raw.version === 2) return fromV7(fromV6(fromV5(fromV4(fromV3(fromV2(raw as unknown as DbState))))));
  if (raw.version === 3) return fromV7(fromV6(fromV5(fromV4(fromV3(raw as unknown as DbState)))));
  if (raw.version === 4) return fromV7(fromV6(fromV5(fromV4(raw as unknown as DbState))));
  if (raw.version === 5) return fromV7(fromV6(fromV5(raw as unknown as DbState)));
  if (raw.version === 6) return fromV7(fromV6(raw as unknown as DbState));
  if (raw.version === 7) return fromV7(raw as unknown as DbState);
  return null;
}

/** Saved text to current-version data, or null when it cannot be used. */
export function parseSaved(raw: string | null): DbState | null {
  if (!raw) return null;
  try {
    return migrate(JSON.parse(raw));
  } catch {
    return null;
  }
}
