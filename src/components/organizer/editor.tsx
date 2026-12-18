"use client";

import { PhotoPicker } from "./photo-picker";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  APPROVAL_FIELDS,
  missingForPublish,
  organizerPackages,
  repo,
  type Organizer,
  type Package,
  type PackageContent,
  type PackageTicketFile,
  BALANCE_DAYS,
  daysBefore,
} from "@/lib/db/repo";
import { formatDate, formatPeso, formatRefundWindow } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { cx } from "@/components/ui/cx";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { SubmitBar } from "@/components/ui/submit-bar";
import { EmptyState, Notice } from "@/components/ui/surface";
import { BackTo } from "@/components/bookings/booking-frame";
import { OrganizerScreen, PackageChips, PageHead, errorText, manilaToday, useFlash, type OrgCtx } from "./kit";

/* ── Form model ─────────────────────────────────────────────────────────── */

interface Day {
  key: string;
  title: string;
  details: string;
}
interface Form {
  name: string;
  destination: string;
  international: boolean;
  meetingPoint: string;
  callTime: string;
  thingsToBring: string;
  extraCostPerSeat: string;
  startDate: string;
  endDate: string;
  balanceDueDate: string;
  itinerary: Day[];
  inclusions: string;
  travelDocs: string;
  exclusions: string;
  pricePerSeat: string;
  childPricePerSeat: string;
  infantPricePerSeat: string;
  downPaymentPerSeat: string;
  totalSlots: string;
  minSlots: string;
  refundPolicy: string;
  refundable: boolean;
  refundDaysBefore: string;
  processingFeePercent: string;
}
type Key = Exclude<keyof Form, "itinerary"> | "itinerary";

let dayKey = 0;
const newKey = () => `d${++dayKey}`;

function fromContent(c: PackageContent): Form {
  return {
    name: c.name,
    destination: c.destination,
    international: !!c.international,
    meetingPoint: c.meetingPoint,
    callTime: c.callTime ?? "",
    thingsToBring: (c.thingsToBring ?? []).join("\n"),
    extraCostPerSeat: c.extraCostPerSeat !== undefined ? String(c.extraCostPerSeat) : "",
    startDate: c.startDate,
    endDate: c.endDate,
    balanceDueDate: c.balanceDueDate,
    itinerary: (c.itinerary.length ? c.itinerary : [{ title: "", details: "" }]).map((d) => ({ key: newKey(), ...d })),
    inclusions: c.inclusions.join("\n"),
    travelDocs: c.travelDocs ?? "",
    exclusions: c.exclusions.join("\n"),
    pricePerSeat: c.pricePerSeat ? String(c.pricePerSeat) : "",
    childPricePerSeat: c.childPricePerSeat !== undefined ? String(c.childPricePerSeat) : "",
    infantPricePerSeat: c.infantPricePerSeat !== undefined ? String(c.infantPricePerSeat) : "",
    downPaymentPerSeat: c.downPaymentPerSeat ? String(c.downPaymentPerSeat) : "",
    totalSlots: c.totalSlots ? String(c.totalSlots) : "",
    minSlots: c.minSlots ? String(c.minSlots) : "",
    refundPolicy: c.refundPolicy,
    // Left empty when unset: filling in the default would read as a change that needs admin approval.
    processingFeePercent: c.processingFeePercent !== undefined ? String(c.processingFeePercent) : "",
    refundable: c.refundable !== false,
    refundDaysBefore: c.refundDaysBefore !== undefined ? String(c.refundDaysBefore) : "",
  };
}

const lines = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean);
const num = (s: string) => (s.trim() === "" ? 0 : Number(s.replace(/[,\s₱]/g, "")));

function toContent(f: Form, photos: string[], ticketFile?: PackageTicketFile): PackageContent {
  return {
    name: f.name.trim(),
    destination: f.destination.trim(),
    ...(f.international ? { international: true } : {}),
    startDate: f.startDate,
    endDate: f.endDate,
    meetingPoint: f.meetingPoint.trim(),
    // Empty optional fields are left out, so an untouched package compares equal.
    ...(f.callTime ? { callTime: f.callTime } : {}),
    ...(lines(f.thingsToBring).length ? { thingsToBring: lines(f.thingsToBring) } : {}),
    ...(f.extraCostPerSeat.trim() ? { extraCostPerSeat: num(f.extraCostPerSeat) } : {}),
    itinerary: f.itinerary.map((d) => ({ title: d.title.trim(), details: d.details.trim() })),
    inclusions: lines(f.inclusions),
    travelDocs: f.travelDocs.trim() || undefined,
    exclusions: lines(f.exclusions),
    pricePerSeat: num(f.pricePerSeat),
    ...(f.childPricePerSeat.trim() ? { childPricePerSeat: num(f.childPricePerSeat) } : {}),
    ...(f.infantPricePerSeat.trim() ? { infantPricePerSeat: num(f.infantPricePerSeat) } : {}),
    totalSlots: num(f.totalSlots),
    // Empty means no minimum: leave the key out so an untouched package compares equal.
    ...(f.minSlots.trim() ? { minSlots: num(f.minSlots) } : {}),
    downPaymentPerSeat: num(f.downPaymentPerSeat),
    balanceDueDate: f.balanceDueDate,
    ...(f.processingFeePercent.trim() ? { processingFeePercent: num(f.processingFeePercent) } : {}),
    refundPolicy: f.refundPolicy.trim(),
    // Unset means refundable with no window, so an untouched package compares equal.
    ...(!f.refundable ? { refundable: false } : f.refundDaysBefore.trim() ? { refundable: true, refundDaysBefore: num(f.refundDaysBefore) } : {}),
    photos,
    ...(ticketFile ? { ticketFile } : {}),
  };
}

const LABEL: Record<keyof PackageContent, string> = {
  name: "Name",
  destination: "Destination",
  international: "Trip type",
  startDate: "Start date",
  endDate: "End date",
  meetingPoint: "Meeting point",
  callTime: "Call time",
  thingsToBring: "Things to bring",
  extraCostPerSeat: "Estimated extra expenses",
  itinerary: "Itinerary",
  inclusions: "Inclusions",
  travelDocs: "Visa or passport",
  exclusions: "Exclusions",
  pricePerSeat: "Price per joiner",
  childPricePerSeat: "Child price (ages 3 to 11)",
  infantPricePerSeat: "Infant price (under 3)",
  totalSlots: "Total slots",
  minSlots: "Minimum joiners",
  downPaymentPerSeat: "Down payment",
  balanceDueDate: "Balance due date",
  processingFeePercent: "Processing fee",
  refundPolicy: "Refund policy",
  refundable: "Refundable",
  refundDaysBefore: "Refund window",
  photos: "Photos",
  ticketFile: "Ticket file",
};

/** DOM order, for "focus the first problem". */
const ORDER: Key[] = ["name", "destination", "meetingPoint", "callTime", "startDate", "endDate", "balanceDueDate", "itinerary", "inclusions", "exclusions", "thingsToBring", "pricePerSeat", "childPricePerSeat", "infantPricePerSeat", "downPaymentPerSeat", "extraCostPerSeat", "totalSlots", "minSlots", "refundable", "refundDaysBefore", "processingFeePercent", "refundPolicy"];
const fieldId = (k: Key) => (k === "itinerary" ? "f-day-0-title" : `f-${k}`);

/** The 11 things an admin needs before a package can go live (exclusions and photos are optional). */
const CHECKLIST: { item: string; key: Key; label: string }[] = [
  { item: "name", key: "name", label: "Name" },
  { item: "destination", key: "destination", label: "Destination" },
  { item: "meeting point", key: "meetingPoint", label: "Meeting point" },
  { item: "dates", key: "startDate", label: "Start and end dates" },
  { item: "balance due date", key: "balanceDueDate", label: "Balance due date, 30 days or more before departure" },
  { item: "day-by-day itinerary", key: "itinerary", label: "A title and details for every day" },
  { item: "inclusions", key: "inclusions", label: "At least one inclusion" },
  { item: "price per joiner", key: "pricePerSeat", label: "Price per joiner" },
  { item: "down payment", key: "downPaymentPerSeat", label: "Down payment, up to the price" },
  { item: "total slots", key: "totalSlots", label: "Total slots" },
  { item: "refund policy", key: "refundPolicy", label: "Refund policy" },
];
const checklistMissing = (missing: string[], item: string) =>
  missing.includes(item) || (item === "balance due date" && missing.some((m) => m.startsWith("balance due date"))) || (item === "dates" && missing.some((m) => m.startsWith("a start date")));

/**
 * Problems with what was typed. `full` adds the "required to publish" checks
 * (submit for review, or saving a published package, which must stay complete).
 */
function problems(f: Form, opts: { today?: string; full: boolean; minSlots: number }): Partial<Record<Key, string>> {
  const e: Partial<Record<Key, string>> = {};
  const whole = (s: string) => s.trim() === "" || /^\d[\d,\s]*$/.test(s.trim().replace(/^₱/, ""));
  if (!whole(f.pricePerSeat)) e.pricePerSeat = "Enter the price in whole pesos, like 9800.";
  if (!whole(f.downPaymentPerSeat)) e.downPaymentPerSeat = "Enter the down payment in whole pesos, like 3000.";
  if (!whole(f.totalSlots)) e.totalSlots = "Enter a whole number of slots, like 12.";
  if (!whole(f.extraCostPerSeat)) e.extraCostPerSeat = "Enter the estimate in whole pesos, like 1500, or leave it empty.";
  if (!whole(f.processingFeePercent) || num(f.processingFeePercent) > 100) e.processingFeePercent = "Enter a whole percent from 0 to 100.";
  else if (opts.full && !f.processingFeePercent.trim()) e.processingFeePercent = "Enter the processing fee for this trip. Type 0 for no fee.";
  const price = num(f.pricePerSeat);
  for (const k of ["childPricePerSeat", "infantPricePerSeat"] as const) {
    if (!whole(f[k])) e[k] = "Enter whole pesos, or leave it empty.";
    else if (f[k].trim() && price > 0 && num(f[k]) > price) e[k] = `This can't be more than the adult price (${formatPeso(price)}).`;
  }
  const down = num(f.downPaymentPerSeat);
  const slots = num(f.totalSlots);
  if (!e.downPaymentPerSeat && down > 0 && price > 0 && down > price) e.downPaymentPerSeat = `The down payment can't be more than the price (${formatPeso(price)}).`;
  if (!e.totalSlots && f.totalSlots.trim() && slots < Math.max(1, opts.minSlots))
    e.totalSlots = opts.minSlots > 0 ? `${opts.minSlots} slots are already booked. Total slots can't go below that.` : "A trip needs at least 1 slot.";
  if (f.refundable && !whole(f.refundDaysBefore)) e.refundDaysBefore = "Enter a whole number of days, like 14, or leave it empty.";
  if (!whole(f.minSlots)) e.minSlots = "Enter a whole number of joiners, like 6, or leave it empty.";
  const min = num(f.minSlots);
  if (!e.minSlots && f.minSlots.trim() && min < 1) e.minSlots = "Enter at least 1, or leave it empty for no minimum.";
  else if (!e.minSlots && !e.totalSlots && f.minSlots.trim() && slots > 0 && min > slots) e.minSlots = `The minimum can't be more than the total slots (${slots}).`;
  if (opts.today && f.startDate && f.startDate < daysBefore(opts.today, -BALANCE_DAYS))
    e.startDate = "Choose a departure at least 30 days from today.";
  if (f.startDate && f.endDate && f.endDate < f.startDate) e.endDate = "The end date can't be before the start date.";
  if (opts.today && f.balanceDueDate && f.balanceDueDate < opts.today) e.balanceDueDate = "Choose today or a later date.";
  else if (f.balanceDueDate && f.startDate && f.balanceDueDate > daysBefore(f.startDate, BALANCE_DAYS)) e.balanceDueDate = `The balance is due at least ${BALANCE_DAYS} days before departure.`;

  if (opts.full) {
    const need = (k: Key, ok: boolean, msg: string) => {
      if (!e[k] && !ok) e[k] = msg;
    };
    need("name", !!f.name.trim(), "Name the package.");
    need("destination", !!f.destination.trim(), "Add the destination.");
    need("meetingPoint", !!f.meetingPoint.trim(), "Say where joiners meet.");
    need("startDate", !!f.startDate, "Pick the start date.");
    need("endDate", !!f.endDate, "Pick the end date.");
    need("balanceDueDate", !!f.balanceDueDate, "Pick when the balance is due.");
    need("itinerary", f.itinerary.length > 0 && f.itinerary.every((d) => d.title.trim() && d.details.trim()), "Give every day a title and details.");
    need("inclusions", lines(f.inclusions).length > 0, "List at least one inclusion.");
    need("pricePerSeat", price > 0, "Set the price per joiner.");
    need("downPaymentPerSeat", down > 0, "Set a down payment above ₱0. Make it equal to the price for pay in full only.");
    need("totalSlots", slots > 0, "Set how many slots the trip has.");
    need("refundPolicy", !!f.refundPolicy.trim(), "Write the refund policy joiners agree to.");
  }
  return e;
}

/* ── Screen ─────────────────────────────────────────────────────────────── */

export function PackageEditor({ id }: { id: string }) {
  return <OrganizerScreen title="Package editor">{(ctx) => <EditorGate ctx={ctx} id={id} />}</OrganizerScreen>;
}

function EditorGate({ ctx, id }: { ctx: OrgCtx; id: string }) {
  const row = organizerPackages(ctx.db, ctx.user.id).find((r) => r.pkg.id === id);
  if (!row) {
    return (
      <>
        <BackTo href="/organizer/packages" label="Packages" />
        <EmptyState as="h1" icon="package" title="Package not found">
          <p>It may belong to another organizer, or it was removed.</p>
        </EmptyState>
      </>
    );
  }
  // Keyed by package only, so a save that changes the status keeps the form and its message.
  const base = row.pkg.pendingEdit ?? row.pkg.content;
  return <Editor key={row.pkg.id} ctx={ctx} pkg={row.pkg} base={base} taken={row.taken} />;
}

function Editor({ ctx, pkg, base, taken }: { ctx: OrgCtx; pkg: Package; base: PackageContent; taken: number }) {
  const search = useSearchParams();
  const org = ctx.org;
  const [form, setForm] = useState<Form>(() => fromContent(base));
  const [photos, setPhotos] = useState<string[]>(base.photos);
  const [ticketFile] = useState<PackageTicketFile | undefined>(base.ticketFile);
  // Run through the form once, so what is stored in another shape (key order) doesn't read as unsaved.
  const [saved, setSaved] = useState<PackageContent>(() => toContent(fromContent(base), base.photos, base.ticketFile));
  const [savedHere, setSavedHere] = useState(false);
  const [touched, setTouched] = useState<Partial<Record<Key, boolean>>>({});
  const [tried, setTried] = useState<"save" | "full" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState("");
  const flash = useFlash();
  const formRef = useRef<HTMLFormElement>(null);

  const published = pkg.status === "published";
  const today = manilaToday(ctx.now);
  const ended = published && !!pkg.content.endDate && pkg.content.endDate < today;
  const started = published && !!pkg.content.startDate && pkg.content.startDate <= today;
  const readOnly = pkg.status === "cancelled" || ended || (published && pkg.pendingEdit !== null);
  const canSubmit = pkg.status === "draft" || pkg.status === "rejected";
  const verified = org.verification === "verified";

  const content = toContent(form, photos, ticketFile);
  const dirty = JSON.stringify(content) !== JSON.stringify(saved);
  const checkSchedule = !published || form.startDate !== pkg.content.startDate || form.balanceDueDate !== pkg.content.balanceDueDate;
  const earliestStart = daysBefore(today, -BALANCE_DAYS);
  const missing = missingForPublish(content, checkSchedule ? ctx.now : undefined);
  const done = CHECKLIST.filter((c) => !checklistMissing(missing, c.item)).length;
  const fullCheck = published || tried === "full";
  const errs = problems(form, { today: checkSchedule ? today : undefined, full: fullCheck, minSlots: published ? taken : 0 });
  const shown = (k: Key) => (touched[k] || tried ? errs[k] : undefined);

  // What changed against the public version, for published packages.
  const changed = published ? (Object.keys(LABEL) as (keyof PackageContent)[]).filter((k) => JSON.stringify(pkg.content[k]) !== JSON.stringify(content[k])) : [];
  const needAdmin = changed.filter((k) => APPROVAL_FIELDS.includes(k));
  const goLive = changed.filter((k) => !APPROVAL_FIELDS.includes(k));

  // Unsaved changes: the browser's own prompt on reload/close, and a confirm on in-app links.
  useEffect(() => {
    if (!dirty || readOnly) return;
    const onUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || (url.pathname === location.pathname && url.hash)) return;
      if (!window.confirm("You have unsaved changes to this package. Leave without saving?")) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", onUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty, readOnly]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setError(null);
  };
  const blur = (k: Key) => () => {
    setTouched((t) => ({ ...t, [k]: true }));
    const msg = problems(form, { today: checkSchedule ? today : undefined, full: fullCheck, minSlots: published ? taken : 0 })[k];
    if (msg) setLive(`${LABEL[k as keyof PackageContent] ?? k}: ${msg}`);
  };

  const focusFirst = (e: Partial<Record<Key, string>>) => {
    const first = ORDER.find((k) => e[k]);
    if (first) document.getElementById(fieldId(first))?.focus();
    return !!first;
  };

  const save = (mode: "save" | "submit") => {
    const full = mode === "submit" || published;
    setTried(full ? "full" : "save");
    const e = problems(form, { today: checkSchedule ? today : undefined, full, minSlots: published ? taken : 0 });
    if (focusFirst(e)) {
      flash.clear();
      setLive(`${Object.keys(e).length} ${Object.keys(e).length === 1 ? "field needs" : "fields need"} attention. The first one is focused.`);
      return;
    }
    try {
      if (dirty) repo.savePackage({ packageId: pkg.id, organizerId: ctx.user.id, content });
      if (mode === "submit") {
        repo.submitPackageForReview({ packageId: pkg.id, organizerId: ctx.user.id });
        flash.show("Submitted for admin review. You'll be notified when it is approved or needs changes.");
      } else if (published && needAdmin.length) {
        flash.show("Edit sent to the admin. The approved version stays public while it waits.");
      } else {
        flash.show(published ? "Saved. The changes are live now." : "Draft saved.", { focus: false });
      }
      setSaved(content);
      setSavedHere(true);
      setTried(null);
    } catch (err) {
      setError(errorText(err));
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    save("save");
  };

  const title = form.name.trim() || (pkg.status === "draft" && !base.name ? "New package" : "Untitled package");
  const submitBlocked = canSubmit && !verified;

  /* Actions, shared by the phone bar and the desktop side panel. */
  const actions = (where: "bar" | "side") => readOnly ? null : canSubmit ? (
    <>
      <Button type="submit" form="pkg-form" variant={submitBlocked ? "primary" : "secondary"}>
        Save draft
      </Button>
      {submitBlocked ? (
        <Button variant="secondary" aria-disabled="true" aria-describedby={`submit-blocked-${where}`} onClick={() => document.getElementById(`submit-blocked-${where}`)?.focus()}>
          Submit for review
        </Button>
      ) : (
        <Button variant="primary" onClick={() => save("submit")}>
          Submit for review
        </Button>
      )}
    </>
  ) : (
    <Button type="submit" form="pkg-form" variant="primary">
      {published && needAdmin.length ? "Send edit for review" : "Save changes"}
    </Button>
  );

  const blockedReason = (where: "bar" | "side") => submitBlocked ? (
    <p id={`submit-blocked-${where}`} tabIndex={-1} className="flex items-start gap-1.5 text-sm text-ink-2 focus:outline-none">
      <Icon name="shield" size={16} className="mt-0.5 flex-none text-warn" />
      <span>
        {org.verification === "pending" ? "Your documents are being checked. You can submit once you are verified." : "Verify your account before submitting. You can keep saving drafts."}{" "}
        <Link href="/organizer/settings#verification" className="font-semibold text-harbor-ink underline">
          Verification in Business settings
        </Link>
      </span>
    </p>
  ) : null;

  const checklist = (
    <Checklist missing={missing} done={done} hasCover={photos.length > 0} />
  );

  return (
    <>
      <BackTo href="/organizer/packages" label="Packages" />
      <PageHead title={title} eyebrow={<PackageChips pkg={pkg} />}>
        {pkg.status === "cancelled"
          ? "This departure was cancelled, so it can't be edited."
          : ended
            ? "This trip has ended. To run it again, duplicate it from Packages."
            : published
            ? "Live on Lakbay. Some edits need admin approval, others go live at once."
            : pkg.status === "pending_review"
              ? "An admin is reviewing this package. You can still adjust it while you wait."
              : "Save as often as you like. Submit for review once everything on the checklist is done."}
      </PageHead>

      {published && !ended ? (
        <p className="-mt-4 mb-5">
          <Link href={`/trips/${pkg.id}`} className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-harbor-ink underline pointer-fine:min-h-0">
            See what travelers see
            <Icon name="arrow-right" size={16} />
          </Link>
        </p>
      ) : null}

      {search.get("copied") && pkg.status === "draft" ? (
        <Notice tone="info" icon="copy" title="Copied as a new departure" className="mb-5">
          Set the new dates and balance due date, check the rest, then submit it for admin approval like any new package.
        </Notice>
      ) : null}

      {flash.node}
      <StatusNotice pkg={pkg} org={org} />

      {pkg.pendingEdit ? <PendingEdit pkg={pkg} /> : null}
      {pkg.pendingEdit || pkg.status === "pending_review" ? (
        <Button variant="quiet" className="mb-6" onClick={() => repo.withdrawSubmission({ packageId: pkg.id, organizerId: ctx.user.id })}>
          {pkg.pendingEdit ? "Withdraw this edit" : "Withdraw from review"}
        </Button>
      ) : null}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start xl:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0">
          {!readOnly && !published ? (
            <details className="mb-6 rounded-lg border border-line bg-card shadow-paper lg:hidden">
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2 [&::-webkit-details-marker]:hidden">
                <span className="font-semibold">Ready to publish</span>
                <span className="flex items-center gap-2 font-mono text-sm font-semibold tabular text-ink-2">
                  {done} of {CHECKLIST.length}
                  <Icon name="chevron-down" size={18} />
                </span>
              </summary>
              <div className="border-t border-line px-4 py-3">{checklist}</div>
            </details>
          ) : null}

          {published && !readOnly && changed.length ? <ChangeNotice needAdmin={needAdmin} goLive={goLive} className="mb-6 lg:hidden" /> : null}

          <form id="pkg-form" ref={formRef} noValidate onSubmit={onSubmit} aria-label="Package details">
            <fieldset disabled={readOnly} className="min-w-0 space-y-8">
              <Section title="Basics" note={published ? "Name and destination changes need admin approval." : undefined}>
                <Field id="f-name" label="Package name" error={shown("name")}>
                  {(ids) => <Input {...ids} value={form.name} maxLength={90} onChange={(e) => set("name", e.target.value)} onBlur={blur("name")} />}
                </Field>
                <Field id="f-international" label="Trip type">
                  {(ids) => (
                    <Select {...ids} value={form.international ? "international" : "domestic"} onChange={(e) => set("international", e.target.value === "international")}>
                      <option value="domestic">Domestic (in the Philippines)</option>
                      <option value="international">International (abroad)</option>
                    </Select>
                  )}
                </Field>
                <Field
                  id="f-destination"
                  label="Destination"
                  hint={form.international ? "City, then country. For example: Osaka, Japan." : "Place, then province. For example: Siargao, Surigao del Norte."}
                  error={shown("destination")}
                >
                  {(ids) => <Input {...ids} value={form.destination} maxLength={80} onChange={(e) => set("destination", e.target.value)} onBlur={blur("destination")} />}
                </Field>
                <Field id="f-meetingPoint" label="Meeting point" hint="Where the group meets on day 1." error={shown("meetingPoint")}>
                  {(ids) => <Input {...ids} value={form.meetingPoint} maxLength={120} onChange={(e) => set("meetingPoint", e.target.value)} onBlur={blur("meetingPoint")} />}
                </Field>
                <Field id="f-callTime" label="Call time (optional)" hint="When joiners must be at the meeting point.">
                  {(ids) => <Input {...ids} type="time" value={form.callTime} onChange={(e) => set("callTime", e.target.value)} />}
                </Field>
              </Section>

              <Section title="Dates" note={started ? "This trip has started, so the start and end dates can't change." : published ? "Date changes need admin approval. Once approved, people who already booked are asked to accept the new dates or cancel (cancelling gets back everything they paid)." : undefined}>
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field id="f-startDate" label="Start date" error={shown("startDate")}>
                    {(ids) => <Input {...ids} type="date" disabled={started} min={earliestStart} value={form.startDate} onChange={(e) => set("startDate", e.target.value)} onBlur={blur("startDate")} />}
                  </Field>
                  <Field id="f-endDate" label="End date" error={shown("endDate")}>
                    {(ids) => <Input {...ids} type="date" disabled={started} min={form.startDate || undefined} value={form.endDate} onChange={(e) => set("endDate", e.target.value)} onBlur={blur("endDate")} />}
                  </Field>
                </div>
                <Field
                  id="f-balanceDueDate"
                  label="Balance due date"
                  hint="Choose today or later, at least 30 days before departure."
                  error={shown("balanceDueDate")}
                >
                  {(ids) => <Input {...ids} type="date" min={today} max={form.startDate ? daysBefore(form.startDate, BALANCE_DAYS) : undefined} value={form.balanceDueDate} onChange={(e) => set("balanceDueDate", e.target.value)} onBlur={blur("balanceDueDate")} />}
                </Field>
              </Section>

              <Section title="Photos (optional)" note="The first photo is the cover on trip cards. Others open from the trip page.">
                <PhotoPicker photos={photos} onChange={(p) => { setPhotos(p); setError(null); }} readOnly={readOnly} />
              </Section>


              <Section title="Day-by-day itinerary" note={published ? "Itinerary changes need admin approval." : undefined}>
                <Itinerary
                  days={form.itinerary}
                  error={shown("itinerary")}
                  onChange={(d) => set("itinerary", d)}
                  onBlur={blur("itinerary")}
                  readOnly={readOnly}
                />
              </Section>

              <Section title="What's included" note={published ? "Inclusion and exclusion changes need admin approval." : undefined}>
                <Field label="Visa or passport (optional)" hint="Documents joiners need. For example: passport valid for 6 months, visa on arrival.">
                  {(ids) => <Textarea {...ids} rows={2} maxLength={300} value={form.travelDocs} onChange={(e) => set("travelDocs", e.target.value)} />}
                </Field>
                <Field id="f-inclusions" label="Inclusions" hint="One per line. For example: 3 nights shared room." error={shown("inclusions")}>
                  {(ids) => <Textarea {...ids} rows={5} value={form.inclusions} onChange={(e) => set("inclusions", e.target.value)} onBlur={blur("inclusions")} />}
                </Field>
                <Field id="f-exclusions" label="Exclusions (optional)" hint="One per line. What joiners pay for themselves, like airfare.">
                  {(ids) => <Textarea {...ids} rows={3} value={form.exclusions} onChange={(e) => set("exclusions", e.target.value)} />}
                </Field>
                <Field id="f-thingsToBring" label="Things to bring (optional)" hint="One per line. Joiners get these as a checklist. For example: Valid ID.">
                  {(ids) => <Textarea {...ids} rows={4} value={form.thingsToBring} onChange={(e) => set("thingsToBring", e.target.value)} />}
                </Field>
              </Section>

              <Section title="Price and slots" note={published ? "Price and down payment changes need admin approval and apply to new bookings only." : "Price changes after publishing apply to new bookings only."}>
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field id="f-pricePerSeat" label="Price per joiner (PHP)" error={shown("pricePerSeat")}>
                    {(ids) => <Input {...ids} inputMode="numeric" autoComplete="off" className="font-mono tabular" value={form.pricePerSeat} onChange={(e) => set("pricePerSeat", e.target.value)} onBlur={blur("pricePerSeat")} />}
                  </Field>
                  <Field id="f-downPaymentPerSeat" label="Down payment per joiner (PHP)" hint="Equal to the price means pay in full only." error={shown("downPaymentPerSeat")}>
                    {(ids) => <Input {...ids} inputMode="numeric" autoComplete="off" className="font-mono tabular" value={form.downPaymentPerSeat} onChange={(e) => set("downPaymentPerSeat", e.target.value)} onBlur={blur("downPaymentPerSeat")} />}
                  </Field>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  {(["childPricePerSeat", "infantPricePerSeat"] as const).map((k) => (
                    <Field key={k} id={`f-${k}`} label={k === "childPricePerSeat" ? "Child price, ages 3 to 11 (optional)" : "Infant price, under 3 (optional)"} hint="Empty means the adult price." error={shown(k)}>
                      {(ids) => <Input {...ids} inputMode="numeric" autoComplete="off" className="font-mono tabular" value={form[k]} onChange={(e) => set(k, e.target.value)} onBlur={blur(k)} />}
                    </Field>
                  ))}
                </div>
                <Field id="f-extraCostPerSeat" label="Estimated extra expenses per joiner (PHP, optional)" hint="Meals, fares and fees not included, so joiners can budget." error={shown("extraCostPerSeat")}>
                  {(ids) => <Input {...ids} inputMode="numeric" autoComplete="off" className="font-mono tabular" value={form.extraCostPerSeat} onChange={(e) => set("extraCostPerSeat", e.target.value)} onBlur={blur("extraCostPerSeat")} />}
                </Field>
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field
                    id="f-totalSlots"
                    label="Total slots"
                    hint={published ? `${taken} already held or booked. You can't go below that.` : "Seats for joiners. Slots are never oversold."}
                    error={shown("totalSlots")}
                  >
                    {(ids) => <Input {...ids} inputMode="numeric" autoComplete="off" className="font-mono tabular" value={form.totalSlots} onChange={(e) => set("totalSlots", e.target.value)} onBlur={blur("totalSlots")} />}
                  </Field>
                  <Field
                    id="f-minSlots"
                    label="Minimum joiners (optional)"
                    hint="The trip goes ahead only if at least this many join. Close to departure you're warned and can move the date or cancel with full refunds."
                    error={shown("minSlots")}
                  >
                    {(ids) => <Input {...ids} inputMode="numeric" autoComplete="off" className="font-mono tabular" value={form.minSlots} onChange={(e) => set("minSlots", e.target.value)} onBlur={blur("minSlots")} />}
                  </Field>
                </div>
              </Section>

              <Section title="Refund policy" note={published ? "Refund policy changes need admin approval." : undefined}>
                <Field id="f-refundable" label="Can joiners get a refund?" hint="Joiners see this when they try to cancel. Existing bookings keep the terms they were made under; a change only applies to new bookings.">
                  {(ids) => (
                    <Select {...ids} value={form.refundable ? "yes" : "no"} onChange={(e) => set("refundable", e.target.value === "yes")}>
                      <option value="yes">Refundable until a cut-off</option>
                      <option value="no">Non-refundable once paid</option>
                    </Select>
                  )}
                </Field>
                {form.refundable ? (
                  <Field id="f-refundDaysBefore" label="Refund window (days before departure)" hint={`A joiner who cancels at least this many days before departure can ask for a refund. 0 or empty means ${formatRefundWindow(undefined)}.`} error={shown("refundDaysBefore")}>
                    {(ids) => <Input {...ids} inputMode="numeric" autoComplete="off" className="font-mono tabular" value={form.refundDaysBefore} onChange={(e) => set("refundDaysBefore", e.target.value)} onBlur={blur("refundDaysBefore")} />}
                  </Field>
                ) : null}
                <Field id="f-processingFeePercent" label="Processing fee (%)" hint="Kept from the refund when a traveler cancels. You set it: type 0 for no fee." error={shown("processingFeePercent")}>
                  {(ids) => <Input {...ids} inputMode="numeric" autoComplete="off" className="font-mono tabular" value={form.processingFeePercent} onChange={(e) => set("processingFeePercent", e.target.value)} onBlur={blur("processingFeePercent")} />}
                </Field>
                <Field id="f-refundPolicy" label="Refund policy" hint="Plain words joiners agree to when they book. Say what happens if you cancel, too." error={shown("refundPolicy")}>
                  {(ids) => <Textarea {...ids} rows={4} value={form.refundPolicy} onChange={(e) => set("refundPolicy", e.target.value)} onBlur={blur("refundPolicy")} />}
                </Field>
              </Section>
            </fieldset>

            {error ? (
              <div role="alert" className="mt-6">
                <Notice tone="danger" icon="alert" title="Not saved">
                  {error}
                </Notice>
              </div>
            ) : null}

            {!readOnly ? (
              <SubmitBar
                className="mt-8 lg:hidden"
                figureLabel={dirty ? "Unsaved changes" : savedHere ? "Saved" : published ? "No changes" : "Checklist"}
                figure={published ? (changed.length ? `${changed.length} changed` : "Live") : `${done}/${CHECKLIST.length}`}
                note={submitBlocked ? undefined : published && needAdmin.length ? "Waits for admin" : undefined}
              >
                <div className="flex flex-wrap gap-2 [&>*]:flex-1">{actions("bar")}</div>
                {blockedReason("bar")}
              </SubmitBar>
            ) : null}
          </form>
          <p role="status" className="sr-only">
            {live}
          </p>
        </div>

        <aside aria-label="Publishing" className="hidden space-y-4 lg:sticky lg:top-6 lg:block">
          {!readOnly && !published ? (
            <div className="rounded-lg border border-line bg-card p-4 shadow-paper">
              <h2 className="flex items-baseline justify-between gap-2 text-lg font-bold">
                Ready to publish
                <span className="font-mono text-sm font-semibold tabular text-ink-2">
                  {done} of {CHECKLIST.length}
                </span>
              </h2>
              <div className="mt-3">{checklist}</div>
            </div>
          ) : null}
          {published && !readOnly && changed.length ? <ChangeNotice needAdmin={needAdmin} goLive={goLive} /> : null}
          {!readOnly ? (
            <div className="space-y-3 rounded-lg border border-line bg-card p-4 shadow-paper">
              <p className="text-sm text-ink-2">{dirty ? "You have unsaved changes." : "All changes saved."}</p>
              <div className="flex flex-col gap-2">{actions("side")}</div>
              {blockedReason("side")}
            </div>
          ) : null}
        </aside>
      </div>
    </>
  );
}

/* ── Pieces ─────────────────────────────────────────────────────────────── */

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  const id = `s-${title.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <section aria-labelledby={id} className="space-y-5 rounded-lg border border-line bg-card p-4 shadow-paper sm:p-5">
      <div>
        <h2 id={id} className="text-xl font-bold">
          {title}
        </h2>
        {note ? <p className="mt-0.5 text-sm text-ink-3">{note}</p> : null}
      </div>
      {children}
    </section>
  );
}

function Checklist({ missing, done, hasCover }: { missing: string[]; done: number; hasCover: boolean }) {
  return (
    <>
      <p className="sr-only">
        {done} of {CHECKLIST.length} done.
      </p>
      <ul className="space-y-1">
        {CHECKLIST.map((c) => {
          const ok = !checklistMissing(missing, c.item);
          return (
            <li key={c.item}>
              <a
                href={`#${fieldId(c.key)}`}
                onClick={(e) => {
                  e.preventDefault();
                  document.getElementById(fieldId(c.key))?.focus();
                }}
                className={cx("flex min-h-11 items-start gap-2 rounded-sm py-1 text-[0.9375rem] pointer-fine:min-h-9 no-underline hover:underline", ok ? "text-ink-2" : "text-ink")}
              >
                <span
                  className={cx(
                    "mt-0.5 grid size-5 flex-none place-items-center rounded-full border",
                    ok ? "border-ok bg-ok-wash text-ok" : "border-line-3 bg-card text-transparent",
                  )}
                  aria-hidden="true"
                >
                  <Icon name="check" size={13} />
                </span>
                <span>
                  {c.label}
                  <span className="sr-only">{ok ? ", done" : ", still needed"}</span>
                </span>
              </a>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-sm text-ink-3">{hasCover ? "Photos are optional." : "No cover photo yet. Photos are optional, but trips with one get noticed."}</p>
    </>
  );
}

function ChangeNotice({ needAdmin, goLive, className }: { needAdmin: (keyof PackageContent)[]; goLive: (keyof PackageContent)[]; className?: string }) {
  return (
    <div className={cx("space-y-3", className)} aria-live="polite">
      {needAdmin.length ? (
        <Notice tone="warn" icon="clock" title="These changes wait for admin approval">
          <p>{needAdmin.map((k) => LABEL[k]).join(", ")}.</p>
          <p className="mt-1">The approved version stays public while an edit waits. Price changes apply to new bookings only.</p>
          {needAdmin.includes("startDate") || needAdmin.includes("endDate") ? (
            <p className="mt-1 font-semibold">
              New dates: once approved, people who already booked will be asked to accept the new dates or cancel (cancelling gets back everything they paid).
            </p>
          ) : null}
        </Notice>
      ) : null}
      {goLive.length ? (
        <Notice tone="info" icon="check" title={needAdmin.length ? "These go live with the edit" : "These go live at once"}>
          <p>{goLive.map((k) => LABEL[k]).join(", ")}.</p>
          {needAdmin.length ? <p className="mt-1">Saved together, the whole edit waits for the admin.</p> : null}
        </Notice>
      ) : null}
    </div>
  );
}

function StatusNotice({ pkg, org }: { pkg: Package; org: Organizer }) {
  if (pkg.status === "cancelled")
    return (
      <Notice tone="info" icon="ban" title="Cancelled departure" className="mb-6">
        {pkg.cancelReason ? <>Reason given to joiners: {pkg.cancelReason}</> : "Joiners were notified."} Duplicate it from Packages to run the trip again.
      </Notice>
    );
  if (pkg.status === "rejected")
    return (
      <Notice tone="danger" icon="x" title="The admin asked for changes" className="mb-6">
        {pkg.reviewNote ? <>Admin note: {pkg.reviewNote.replace(/\.\s*$/, "")}. </> : null}Fix it, then submit for review again.
      </Notice>
    );
  if (pkg.status === "published" && !pkg.pendingEdit && pkg.reviewNote)
    return (
      <Notice tone="warn" icon="rotate" title="The admin sent your last edit back" className="mb-6">
        Admin note: {pkg.reviewNote.replace(/\.\s*$/, "")}. The approved version is still the public one. Change it and send the edit again if you still need it.
      </Notice>
    );
  if (pkg.status === "draft" && org.verification !== "verified")
    return (
      <Notice tone="warn" icon="shield" title="You can draft, but not publish yet" className="mb-6">
        Unverified organizers can&apos;t submit packages for review. Upload your government ID and business permit in{" "}
        <Link href="/organizer/settings#verification" className="font-semibold text-harbor-ink underline">
          Business settings
        </Link>
        .
      </Notice>
    );
  return null;
}

function PendingEdit({ pkg }: { pkg: Package }) {
  const edit = pkg.pendingEdit;
  if (!edit) return null;
  const keys = (Object.keys(LABEL) as (keyof PackageContent)[]).filter((k) => JSON.stringify(pkg.content[k]) !== JSON.stringify(edit[k]));
  const show = (k: keyof PackageContent, c: PackageContent) => {
    const v = c[k];
    if (k === "pricePerSeat" || k === "downPaymentPerSeat" || k === "childPricePerSeat" || k === "infantPricePerSeat") return v === undefined ? "not set" : formatPeso(v as number);
    if (k === "startDate" || k === "endDate" || k === "balanceDueDate") return v ? formatDate(v as string) : "not set";
    if (k === "minSlots") return v ? String(v) : "No minimum";
    if (Array.isArray(v)) return `${v.length} ${v.length === 1 ? "item" : "items"}${c === edit && JSON.stringify(v) !== JSON.stringify(pkg.content[k]) ? ", changed" : ""}`;
    if (k === "refundable") return v === false ? "No" : "Yes";
    if (v === undefined || v === "") return "not set";
    if (k === "processingFeePercent") return `${v}%`;
    return String(v);
  };
  return (
    <section aria-labelledby="pe-h" className="mb-6 rounded-lg border border-warn/30 bg-warn-wash p-4 sm:p-5">
      <h2 id="pe-h" className="flex items-center gap-2 text-lg font-bold text-warn">
        <Icon name="clock" size={20} />
        Edit waiting for admin
      </h2>
      <p className="mt-1 text-ink-2">
        The approved version stays public while this edit waits. Editing is paused until the admin decides. Price changes apply to new bookings only.
      </p>
      {keys.includes("startDate") || keys.includes("endDate") ? (
        <p className="mt-1 font-semibold text-ink">
          New dates: once approved, people who already booked will be asked to accept the new dates or cancel (cancelling gets back everything they paid).
        </p>
      ) : null}
      <dl className="mt-3 divide-y divide-warn/20 rounded-md border border-warn/20 bg-card">
        {keys.map((k) => (
          <div key={k} className="grid gap-x-3 gap-y-0.5 px-3.5 py-2.5 sm:grid-cols-[10rem_minmax(0,1fr)]">
            <dt className="font-semibold">{LABEL[k]}</dt>
            <dd className="min-w-0 text-ink-2 [overflow-wrap:anywhere]">
              <span className="line-through decoration-ink-3">{show(k, pkg.content)}</span>
              <Icon name="arrow-right" size={14} className="mx-1.5 inline align-middle text-ink-3" />
              <span className="sr-only">changes to </span>
              <span className="font-semibold text-ink">{show(k, edit)}</span>
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-sm text-ink-3">Below is the edit as sent, read-only.</p>
    </section>
  );
}

function Itinerary({
  days,
  error,
  onChange,
  onBlur,
  readOnly,
}: {
  days: Day[];
  error?: string;
  onChange: (d: Day[]) => void;
  onBlur: () => void;
  readOnly: boolean;
}) {
  const refocus = useRef<string | null>(null);
  useEffect(() => {
    if (refocus.current) {
      document.getElementById(refocus.current)?.focus();
      refocus.current = null;
    }
  });
  const update = (i: number, patch: Partial<Day>) => onChange(days.map((d, j) => (j === i ? { ...d, ...patch } : d)));
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= days.length) return;
    const next = [...days];
    [next[i], next[j]] = [next[j], next[i]];
    // Keep focus on the same button of the moved day; if that edge button is now disabled, the other one.
    const edge = (dir === -1 && j === 0) || (dir === 1 && j === days.length - 1);
    refocus.current = `f-day-${j}-${edge ? (dir === -1 ? "down" : "up") : dir === -1 ? "up" : "down"}`;
    onChange(next);
  };
  const remove = (i: number) => {
    const next = days.filter((_, j) => j !== i);
    refocus.current = next.length ? `f-day-${Math.max(0, i - 1)}-title` : "f-day-add";
    onChange(next);
  };
  const add = () => {
    refocus.current = `f-day-${days.length}-title`;
    onChange([...days, { key: newKey(), title: "", details: "" }]);
  };

  return (
    <div>
      {error ? (
        <p className="mb-3 flex items-start gap-1.5 text-sm font-medium text-danger" id="f-itinerary-error">
          <Icon name="alert" size={16} className="mt-0.5" />
          {error}
        </p>
      ) : null}
      <ol className="space-y-4">
        {days.map((d, i) => {
          const missingDay = !!error && (!d.title.trim() || !d.details.trim());
          return (
            <li key={d.key} className="rounded-md border border-line bg-paper p-3.5">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-mono text-sm font-semibold uppercase tracking-wider text-ink-2">Day {i + 1}</h3>
                {!readOnly ? (
                  <div className="flex gap-1">
                    <Button id={`f-day-${i}-up`} size="sm" variant="quiet" className="px-2 disabled:invisible pointer-coarse:min-w-11" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move day ${i + 1} up`}>
                      <Icon name="chevron-down" size={18} className="rotate-180" />
                    </Button>
                    <Button id={`f-day-${i}-down`} size="sm" variant="quiet" className="px-2 disabled:invisible pointer-coarse:min-w-11" disabled={i === days.length - 1} onClick={() => move(i, 1)} aria-label={`Move day ${i + 1} down`}>
                      <Icon name="chevron-down" size={18} />
                    </Button>
                    <Button size="sm" variant="quiet" className="px-2 disabled:invisible pointer-coarse:min-w-11" disabled={days.length === 1} onClick={() => remove(i)} aria-label={`Remove day ${i + 1}`}>
                      <Icon name="x" size={18} />
                    </Button>
                  </div>
                ) : null}
              </div>
              <div className="space-y-3">
                <Field id={`f-day-${i}-title`} label="Title" error={missingDay && !d.title.trim() ? "Add a title for this day." : undefined}>
                  {(ids) => <Input {...ids} value={d.title} maxLength={80} onChange={(e) => update(i, { title: e.target.value })} onBlur={onBlur} />}
                </Field>
                <Field id={`f-day-${i}-details`} label="Details" error={missingDay && !d.details.trim() ? "Say what happens on this day." : undefined}>
                  {(ids) => <Textarea {...ids} rows={2} className="min-h-20" value={d.details} onChange={(e) => update(i, { details: e.target.value })} onBlur={onBlur} />}
                </Field>
              </div>
            </li>
          );
        })}
      </ol>
      {!readOnly ? (
        <Button id="f-day-add" variant="secondary" className="mt-4 max-sm:w-full" onClick={add}>
          <Icon name="plus" size={18} />
          Add day {days.length + 1}
        </Button>
      ) : null}
    </div>
  );
}
