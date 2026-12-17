import { dmChannel } from "./actions";
import { nowOf, slotsTaken } from "./rules";
import { organizerRating, tripView, type TripView } from "./selectors";
import type {
  Announcement,
  AppNotification,
  BookingStatus,
  DbState,
  Message,
  Organizer,
  Package,
  PackageContent,
  PackageStatus,
  Payment,
  Report,
  Reschedule,
  Review,
  TimelineEvent,
  User,
} from "./types";

const userOf = (s: DbState, id: string): User =>
  s.users.find((u) => u.id === id) ?? { id, name: "Former user", email: "", phone: "", role: "traveler" };

// ── messages ───────────────────────────────────────────────────────────────

export interface ThreadRow {
  channel: string;
  packageId: string;
  trip: TripView;
  traveler: User;
  organizerName: string;
  last: Message | null;
  count: number;
  /** Organizer view: this traveler has no active booking on the trip yet (a pre-booking question). */
  preBooking: boolean;
}

function threadsWhere(s: DbState, match: (packageId: string, travelerId: string) => boolean): ThreadRow[] {
  const byChannel = new Map<string, Message[]>();
  for (const m of s.messages) {
    if (!m.channel.startsWith("dm:")) continue;
    const [, packageId, travelerId] = m.channel.split(":");
    if (!match(packageId, travelerId)) continue;
    byChannel.set(m.channel, [...(byChannel.get(m.channel) ?? []), m]);
  }
  const rows: ThreadRow[] = [];
  for (const [channel, msgs] of byChannel) {
    const [, packageId, travelerId] = channel.split(":");
    const trip = tripView(s, packageId);
    if (!trip) continue;
    const sorted = [...msgs].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    rows.push({
      channel,
      packageId,
      trip,
      traveler: userOf(s, travelerId),
      organizerName: trip.organizer.brand,
      last: sorted[sorted.length - 1] ?? null,
      count: sorted.length,
      preBooking: !s.bookings.some(
        (b) =>
          b.packageId === packageId &&
          b.travelerId === travelerId &&
          ["awaiting_payment", "confirmed", "completed"].includes(b.status),
      ),
    });
  }
  return rows.sort((a, b) => (b.last?.createdAt ?? "").localeCompare(a.last?.createdAt ?? ""));
}

export function travelerThreads(s: DbState, travelerId: string): ThreadRow[] {
  return threadsWhere(s, (_p, t) => t === travelerId);
}

export function organizerThreads(s: DbState, organizerId: string): ThreadRow[] {
  const mine = new Set(s.packages.filter((p) => p.organizerId === organizerId).map((p) => p.id));
  return threadsWhere(s, (p) => mine.has(p));
}

export function threadMessages(s: DbState, channel: string): (Message & { author: User })[] {
  return s.messages
    .filter((m) => m.channel === channel)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((m) => ({ ...m, author: userOf(s, m.authorId) }));
}

/** Messages in a chat from other people that this person has not read yet, and how many there are in all. */
export function chatStatus(s: DbState, userId: string, channel: string): { unread: number; total: number; firstUnreadId: string | null } {
  const readAt = s.users.find((u) => u.id === userId)?.chatReadAt?.[channel] ?? "";
  const all = s.messages.filter((m) => m.channel === channel);
  const unread = all.filter((m) => m.authorId !== userId && m.createdAt > readAt);
  const first = unread.reduce<(typeof unread)[number] | null>((f, m) => (!f || m.createdAt < f.createdAt ? m : f), null);
  return { unread: unread.length, total: all.length, firstUnreadId: first?.id ?? null };
}

/** One row of a traveler's Messages page: a conversation with an organizer, or a trip's group chat. */
export interface InboxRow {
  kind: "dm" | "group";
  channel: string;
  packageId: string;
  /** Group chats only: the booking whose group page holds the chat. */
  bookingId: string | null;
  trip: TripView;
  /** Undefined for a booked trip nobody has written in yet. */
  last?: Message & { author: User };
  unread: number;
}

/** Everything a traveler can read in Messages, newest first. A group chat shows once it has a message; a booked trip always has a direct row. */
export function travelerInbox(s: DbState, userId: string): InboxRow[] {
  const rows: InboxRow[] = [];
  const add = (kind: InboxRow["kind"], channel: string, packageId: string, bookingId: string | null, trip: TripView, keepEmpty = false) => {
    const msgs = threadMessages(s, channel);
    const last = msgs[msgs.length - 1];
    if (last || keepEmpty) rows.push({ kind, channel, packageId, bookingId, trip, last, unread: chatStatus(s, userId, channel).unread });
  };
  for (const t of travelerThreads(s, userId)) add("dm", t.channel, t.packageId, null, t.trip);
  const seen = new Set<string>();
  for (const b of s.bookings) {
    if (b.travelerId !== userId || (b.status !== "confirmed" && b.status !== "completed") || seen.has(b.packageId)) continue;
    seen.add(b.packageId);
    const trip = tripView(s, b.packageId);
    if (!trip) continue;
    add("group", `group:${b.packageId}`, b.packageId, b.id, trip);
    const dm = dmChannel(b.packageId, userId);
    if (!rows.some((r) => r.channel === dm)) add("dm", dm, b.packageId, null, trip, true);
  }
  return rows.sort((a, b) => {
    if (a.last && b.last) return b.last.createdAt.localeCompare(a.last.createdAt);
    if (a.last || b.last) return a.last ? -1 : 1;
    return a.trip.c.name.localeCompare(b.trip.c.name) || a.channel.localeCompare(b.channel);
  });
}

// ── group page (/bookings/[id]/group) ──────────────────────────────────────

export interface GroupView {
  trip: TripView;
  announcements: (Announcement & { organizerName: string })[];
  messages: (Message & { author: User; isOrganizer: boolean })[];
  /** How many confirmed or completed bookings are in this departure (no names are shown to other joiners). */
  joinerCount: number;
  seatCount: number;
  channel: string;
}

/** The group is open to confirmed and completed bookings only. */
export function groupFor(s: DbState, bookingId: string): GroupView | null {
  const b = s.bookings.find((x) => x.id === bookingId);
  if (!b || (b.status !== "confirmed" && b.status !== "completed")) return null;
  const trip = tripView(s, b.packageId);
  if (!trip) return null;
  const channel = `group:${b.packageId}`;
  const active = s.bookings.filter((x) => x.packageId === b.packageId && (x.status === "confirmed" || x.status === "completed"));
  return {
    trip,
    channel,
    announcements: s.announcements
      .filter((a) => a.packageId === b.packageId)
      .sort((a, c) => c.createdAt.localeCompare(a.createdAt))
      .map((a) => ({ ...a, organizerName: trip.organizer.brand })),
    messages: threadMessages(s, channel).map((m) => ({ ...m, isOrganizer: m.authorId === trip.pkg.organizerId })),
    joinerCount: active.length,
    seatCount: active.reduce((n, x) => n + x.seats, 0),
  };
}

// ── reviews ────────────────────────────────────────────────────────────────

export interface ReviewRow {
  review: Review;
  traveler: User;
  trip: TripView | null;
}

export function tripReviews(s: DbState, packageId: string): ReviewRow[] {
  return s.reviews
    .filter((r) => r.packageId === packageId)
    .map((review) => ({ review, traveler: userOf(s, review.travelerId), trip: tripView(s, packageId) }));
}

export function organizerReviews(s: DbState, organizerId: string): ReviewRow[] {
  const mine = new Set(s.packages.filter((p) => p.organizerId === organizerId).map((p) => p.id));
  return s.reviews
    .filter((r) => mine.has(r.packageId))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((review) => ({ review, traveler: userOf(s, review.travelerId), trip: tripView(s, review.packageId) }));
}

export function reviewOf(s: DbState, bookingId: string): Review | null {
  return s.reviews.find((r) => r.bookingId === bookingId) ?? null;
}

// ── notifications ──────────────────────────────────────────────────────────

export function notificationsFor(s: DbState, userId: string): AppNotification[] {
  // Unread first: a late-stamped notice (a hold that expired earlier) must not hide under ones already read.
  return s.notifications.filter((n) => n.userId === userId).sort((a, b) => Number(a.read) - Number(b.read) || b.createdAt.localeCompare(a.createdAt));
}

export function unreadCount(s: DbState, userId: string): number {
  return s.notifications.filter((n) => n.userId === userId && !n.read).length;
}

// ── public organizer page (/organizers/[id]) ───────────────────────────────

export interface OrganizerPublic {
  organizer: Organizer;
  user: User;
  rating: number | null;
  reviewCount: number;
  reviews: ReviewRow[];
  upcoming: TripView[];
  completedDepartures: number;
}

export function organizerPublic(s: DbState, organizerId: string): OrganizerPublic | null {
  const organizer = s.organizers.find((o) => o.userId === organizerId);
  const user = s.users.find((u) => u.id === organizerId);
  if (!organizer || !user) return null;
  const { rating, count } = organizerRating(s, organizerId);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(nowOf(s));
  const mine = s.packages.filter((p) => p.organizerId === organizerId);
  return {
    organizer,
    user,
    rating,
    reviewCount: count,
    reviews: organizerReviews(s, organizerId),
    // A suspended organizer's trips are hidden everywhere, this page included.
    upcoming: mine
      .filter((p) => !organizer.suspended && p.status === "published" && p.content.startDate > today)
      .map((p) => tripView(s, p.id))
      .filter((v): v is TripView => v !== null)
      .sort((a, b) => a.c.startDate.localeCompare(b.c.startDate)),
    completedDepartures: mine.filter((p) => p.status === "published" && p.content.endDate < today).length,
  };
}

// ── admin ──────────────────────────────────────────────────────────────────

export interface FieldChange {
  field: keyof PackageContent;
  before: PackageContent[keyof PackageContent];
  after: PackageContent[keyof PackageContent];
}

export function changedFields(before: PackageContent, after: PackageContent): FieldChange[] {
  const keys = [...new Set([...Object.keys(after), ...Object.keys(before)])] as (keyof PackageContent)[];
  return keys
    .filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]))
    .map((field) => ({ field, before: before[field], after: after[field] }));
}

export interface ListingRow {
  pkg: Package;
  organizer: Organizer;
  organizerUser: User;
  kind: "new" | "edit";
  /** For an edit: what changes against the live version. For a new package: empty. */
  changes: FieldChange[];
  /** Seats already booked at the current price (edits never change these). */
  activeBookings: number;
  trip: TripView | null;
}

export function pendingListings(s: DbState): ListingRow[] {
  const rows: ListingRow[] = [];
  for (const pkg of s.packages) {
    const organizer = s.organizers.find((o) => o.userId === pkg.organizerId);
    const organizerUser = s.users.find((u) => u.id === pkg.organizerId);
    if (!organizer || !organizerUser) continue;
    const activeBookings = s.bookings.filter((b) => b.packageId === pkg.id && ["awaiting_payment", "confirmed"].includes(b.status)).length;
    if (pkg.status === "pending_review")
      rows.push({ pkg, organizer, organizerUser, kind: "new", changes: [], activeBookings, trip: tripView(s, pkg.id) });
    else if (pkg.status === "published" && pkg.pendingEdit)
      rows.push({ pkg, organizer, organizerUser, kind: "edit", changes: changedFields(pkg.content, pkg.pendingEdit), activeBookings, trip: tripView(s, pkg.id) });
  }
  return rows.sort((a, b) => a.pkg.createdAt.localeCompare(b.pkg.createdAt));
}

export interface RescheduledRow {
  packageId: string;
  name: string;
  brand: string;
  /** The package's status now: "published", or "cancelled" if the organizer cancelled it after moving it. */
  status: PackageStatus;
  /** Newest move first (a copy; the package's own log stays oldest first). */
  moves: Reschedule[];
}

/** Departures an organizer moved, for the admin to read. Packages ordered by their latest move. */
export function rescheduledListings(s: DbState): RescheduledRow[] {
  return s.packages
    .filter((p) => (p.reschedules?.length ?? 0) > 0)
    .map((p) => ({
      packageId: p.id,
      name: p.content.name,
      brand: s.organizers.find((o) => o.userId === p.organizerId)?.brand ?? userOf(s, p.organizerId).name,
      status: p.status,
      moves: [...p.reschedules!].sort((a, b) => b.at.localeCompare(a.at)),
    }))
    .sort((a, b) => b.moves[0].at.localeCompare(a.moves[0].at));
}

export interface OrganizerReviewRow {
  organizer: Organizer;
  user: User;
  packages: number;
}

/** `pending` first (documents waiting), then the rest by status. */
export function organizersForAdmin(s: DbState): { pending: OrganizerReviewRow[]; others: OrganizerReviewRow[] } {
  const rows = s.organizers.map((organizer) => ({
    organizer,
    user: userOf(s, organizer.userId),
    packages: s.packages.filter((p) => p.organizerId === organizer.userId).length,
  }));
  return {
    pending: rows.filter((r) => r.organizer.verification === "pending"),
    others: rows.filter((r) => r.organizer.verification !== "pending"),
  };
}

export interface ReportRow {
  report: Report;
  reporter: User;
  trip: TripView | null;
  bookingRef: string | null;
}

/** Booking disputes a traveler filed about this organizer's trips, newest first. */
export function organizerDisputes(s: DbState, organizerId: string): ReportRow[] {
  const mine = new Set(s.packages.filter((p) => p.organizerId === organizerId).map((p) => p.id));
  return s.reports
    .filter((r) => {
      if (!r.bookingId || !r.packageId || !mine.has(r.packageId)) return false;
      const b = s.bookings.find((x) => x.id === r.bookingId);
      return !!b && r.reporterId === b.travelerId;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((report) => ({
      report,
      reporter: userOf(s, report.reporterId),
      trip: report.packageId ? tripView(s, report.packageId) : null,
      bookingRef: report.bookingId,
    }));
}

/** Disputes still waiting for this organizer's reply (open, no reply yet). Drives the nav badge. */
export function disputesAwaitingReply(s: DbState, organizerId: string): number {
  return organizerDisputes(s, organizerId).filter((r) => r.report.status === "open" && !r.report.organizerReply).length;
}

/** What an admin may read before resolving a booking dispute. Read-only; never the booking's group chat. */
export interface DisputeEvidence {
  payments: Payment[];
  timeline: TimelineEvent[];
  /** The direct thread between this traveler and the organizer about the trip, oldest first. */
  messages: { message: Message; author: User }[];
}

export function reportEvidence(s: DbState, reportId: string): DisputeEvidence | null {
  const r = s.reports.find((x) => x.id === reportId);
  const b = r?.bookingId ? s.bookings.find((x) => x.id === r.bookingId) : undefined;
  if (!r || !b) return null;
  const channel = `dm:${b.packageId}:${b.travelerId}`;
  return {
    payments: s.payments.filter((p) => p.bookingId === b.id).sort((x, y) => x.submittedAt.localeCompare(y.submittedAt)),
    timeline: [...b.timeline].sort((x, y) => x.at.localeCompare(y.at)),
    messages: s.messages
      .filter((m) => m.channel === channel)
      .sort((x, y) => x.createdAt.localeCompare(y.createdAt))
      .map((message) => ({ message, author: userOf(s, message.authorId) })),
  };
}

/** Reports filed about one booking (newest first), so the booking itself shows where they stand. */
export function bookingReports(s: DbState, bookingId: string): Report[] {
  return s.reports.filter((r) => r.bookingId === bookingId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * What the traveler may see about reports on their own booking: their own reports in full; a report
 * someone else filed (the organizer) only once resolved, and then only the outcome and when, never its reason.
 */
export type TravelerReportRow = { own: true; report: Report } | { own: false; id: string; resolution: string; resolvedAt?: string };

export function travelerReports(s: DbState, bookingId: string): TravelerReportRow[] {
  const b = s.bookings.find((x) => x.id === bookingId);
  if (!b) return [];
  return bookingReports(s, bookingId).flatMap((r): TravelerReportRow[] => {
    if (r.reporterId === b.travelerId) return [{ own: true, report: r }];
    if (r.status !== "resolved") return [];
    return [{ own: false, id: r.id, resolution: r.resolution ?? "", ...(r.resolvedAt ? { resolvedAt: r.resolvedAt } : {}) }];
  });
}

export function reportsForAdmin(s: DbState): { open: ReportRow[]; resolved: ReportRow[] } {
  const rows: ReportRow[] = s.reports.map((report) => ({
    report,
    reporter: userOf(s, report.reporterId),
    trip: report.packageId ? tripView(s, report.packageId) : null,
    bookingRef: report.bookingId,
  }));
  return { open: rows.filter((r) => r.report.status === "open"), resolved: rows.filter((r) => r.report.status === "resolved") };
}

export interface UserRow {
  user: User;
  organizer: Organizer | null;
  bookings: number;
  packages: number;
}

export function usersForAdmin(s: DbState): UserRow[] {
  return s.users.map((user) => ({
    user,
    organizer: s.organizers.find((o) => o.userId === user.id) ?? null,
    bookings: s.bookings.filter((b) => b.travelerId === user.id).length,
    packages: s.packages.filter((p) => p.organizerId === user.id).length,
  }));
}

export interface UserRecord<S> {
  id: string;
  name: string;
  status: S;
}

export type UserRecords =
  | { kind: "bookings"; active: UserRecord<BookingStatus>[]; rest: UserRecord<BookingStatus>[] }
  | { kind: "packages"; active: UserRecord<PackageStatus>[]; rest: UserRecord<PackageStatus>[] };

/** What the admin can look at behind one account: a traveler's bookings or an organizer's packages. Read-only. */
export function userRecordsForAdmin(s: DbState, userId: string): UserRecords | null {
  const split = <S>(rows: UserRecord<S>[], live: S[]) => ({
    active: rows.filter((r) => live.includes(r.status)),
    rest: rows.filter((r) => !live.includes(r.status)),
  });
  const nameOf = (p: Package | undefined) => p?.content.name.trim() || "Untitled";
  const role = s.users.find((u) => u.id === userId)?.role;
  if (role === "traveler") {
    const rows = s.bookings
      .filter((b) => b.travelerId === userId)
      .map((b) => ({ id: b.id, name: nameOf(s.packages.find((p) => p.id === b.packageId)), status: b.status }));
    return { kind: "bookings", ...split(rows, ["awaiting_payment", "confirmed"]) };
  }
  if (role === "organizer") {
    const rows = s.packages.filter((p) => p.organizerId === userId).map((p) => ({ id: p.id, name: nameOf(p), status: p.status }));
    return { kind: "packages", ...split(rows, ["published"]) };
  }
  return null;
}

export function adminOverview(s: DbState) {
  return {
    organizersPending: organizersForAdmin(s).pending.length,
    listingsPending: pendingListings(s).length,
    reportsOpen: s.reports.filter((r) => r.status === "open").length,
    users: s.users.length,
    publishedTrips: s.packages.filter((p) => p.status === "published").length,
    seatsHeld: s.packages.reduce((n, p) => n + slotsTaken(s.bookings, s.payments, p.id), 0),
  };
}
