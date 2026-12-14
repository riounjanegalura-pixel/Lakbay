/**
 * Walkthroughs for showing the panel how each case runs, one step at a time. Each step signs in as
 * the right person and opens the right page; the presenter does the action, then presses Next.
 * Part of the demo folder: delete it with the rest of panel mode.
 */
import { bookingRefundEligibility, nowOf, slotsLeft, verifiedPaid } from "@/lib/db/rules";
import type { Booking, DbState } from "@/lib/db/types";

export interface Run {
  flow: string;
  step: number;
  /** App time when it started, so only bookings and reports made during it count. */
  since: string;
  pkgId?: string;
  bookingId?: string;
}

type Who = "Traveler" | "Organizer" | "Admin" | "Visitor";

export interface Step {
  who: Who;
  /** What to do and what to point out. */
  say: string;
  /** User to sign in as. null = signed out. */
  as: (db: DbState, run: Run) => string | null | undefined;
  /** null until the step before it has been done. */
  href: (db: DbState, run: Run) => string | null;
}

export interface Flow {
  id: string;
  title: string;
  about: string;
  /** What the run is about, or why it can't start. */
  start: (db: DbState) => Pick<Run, "pkgId" | "bookingId"> | string;
  steps: Step[];
}

const ANA = "u_ana";
const LIVE = ["awaiting_payment", "confirmed"];

const pkgOf = (db: DbState, id?: string) => db.packages.find((p) => p.id === id);
const ownerOf = (db: DbState, run: Run) => pkgOf(db, run.pkgId)?.organizerId;
/** The booking made during this run, or the one the run was started on. */
function bookingOf(db: DbState, run: Run): Booking | undefined {
  if (run.bookingId) return db.bookings.find((b) => b.id === run.bookingId);
  return db.bookings.filter((b) => b.travelerId === ANA && b.packageId === run.pkgId && b.createdAt >= run.since).at(-1);
}
const at = (db: DbState, run: Run, ok: (b: Booking) => boolean, path: (b: Booking) => string) => {
  const b = bookingOf(db, run);
  return b && ok(b) ? path(b) : null;
};
const paying = (b: Booking) => b.status === "awaiting_payment" || b.status === "confirmed";
const confirmed = (b: Booking) => b.status === "confirmed" || b.status === "completed";

const traveler = (say: string, href: Step["href"]): Step => ({ who: "Traveler", say, as: (db, run) => bookingOf(db, run)?.travelerId ?? ANA, href });
const organizer = (say: string, href: Step["href"]): Step => ({ who: "Organizer", say, as: ownerOf, href });
const admin = (say: string, href: Step["href"]): Step => ({ who: "Admin", say, as: () => "u_admin", href });

/** A trip Ana can still book: on sale, far enough ahead for a down payment, and not already hers. */
function freshTrip(db: DbState): Pick<Run, "pkgId"> | string {
  const soonest = new Date(nowOf(db).getTime() + 40 * 86_400_000).toISOString().slice(0, 10);
  const pkg = db.packages.find((p) => {
    const org = db.organizers.find((o) => o.userId === p.organizerId);
    return (
      p.status === "published" &&
      org?.verification === "verified" &&
      !org.suspended &&
      p.content.startDate > soonest &&
      slotsLeft(p, db.bookings, db.payments) > 0 &&
      !db.bookings.some((b) => b.travelerId === ANA && b.packageId === p.id && LIVE.includes(b.status))
    );
  });
  return pkg ? { pkgId: pkg.id } : "No trip is left to book. Reset the sample data.";
}

/** A paid, confirmed booking to act on, Ana's newest first. */
function paidBooking(db: DbState, ok: (b: Booking) => boolean): Pick<Run, "pkgId" | "bookingId"> | string {
  const fits = db.bookings.filter(
    (b) => b.status === "confirmed" && verifiedPaid(db.payments, b.id) > 0 && !db.refunds.some((r) => r.bookingId === b.id) && ok(b),
  );
  const b = fits.filter((x) => x.travelerId === ANA).at(-1) ?? fits.at(-1);
  return b ? { pkgId: b.packageId, bookingId: b.id } : "No paid booking fits. Run Book and pay first.";
}

const request = traveler("Fill in the joiner and send the request. Nothing is paid yet, and the slot is held for 24 hours.", (db, run) =>
  bookingOf(db, run) ? at(db, run, () => true, (b) => `/bookings/${b.id}`) : `/trips/${run.pkgId}/book`,
);
const approve = organizer("Approve the request. The traveler's 24-hour clock to pay starts.", (db, run) => (bookingOf(db, run) ? "/organizer/requests" : null));

export const FLOWS: Flow[] = [
  {
    id: "qr",
    title: "Book and pay by QR",
    about: "Request, approval, QR payment, confirmed.",
    start: freshTrip,
    steps: [
      request,
      approve,
      traveler("Press Show QR code, then Simulate payment (test mode: do not scan). The screen shows the real price.", (db, run) => at(db, run, paying, (b) => `/bookings/${b.id}/pay`)),
      traveler("The booking confirmed by itself. Show the ledger, the checklist and the group chat.", (db, run) => at(db, run, confirmed, (b) => `/bookings/${b.id}`)),
      organizer("The new joiner is on this departure and its passenger list.", (db, run) => at(db, run, confirmed, (b) => `/organizer/departures/${b.packageId}`)),
      admin("Lakbay holds the money. Show the queues, payouts and charts.", (db, run) => at(db, run, confirmed, () => "/admin")),
    ],
  },
  {
    id: "receipt",
    title: "Pay with a receipt (backup)",
    about: "When the QR can't be used, admin checks a receipt.",
    start: freshTrip,
    steps: [
      request,
      approve,
      traveler("Choose Pay another way, type a reference number and upload any picture.", (db, run) => at(db, run, paying, (b) => `/bookings/${b.id}/pay`)),
      admin("Check the reference, then verify the amount that arrived.", (db, run) =>
        at(db, run, (b) => db.payments.some((p) => p.bookingId === b.id), () => "/admin/receipts"),
      ),
      traveler("Verified, so the booking is confirmed.", (db, run) => at(db, run, confirmed, (b) => `/bookings/${b.id}`)),
    ],
  },
  {
    id: "refund",
    title: "Cancel and refund",
    about: "Two approvals, then the money goes back.",
    start: (db) =>
      paidBooking(db, (b) => {
        const pkg = pkgOf(db, b.packageId);
        return !!pkg && bookingRefundEligibility(b, pkg.content, nowOf(db)).kind === "eligible";
      }),
    steps: [
      traveler("Ask for a refund and give a reason.", (db, run) => at(db, run, () => true, (b) => `/bookings/${b.id}/cancel`)),
      organizer("First approval: the organizer agrees.", (db, run) => (db.refunds.some((r) => r.bookingId === run.bookingId) ? "/organizer/refunds" : null)),
      admin("Second approval, then Record refund sent. For a QR payment press Simulate refund.", (db, run) =>
        db.refunds.some((r) => r.bookingId === run.bookingId && r.status !== "requested" && r.status !== "rejected") ? "/admin/refunds" : null,
      ),
      traveler("The refund shows here as sent, with its reference, and the booking is cancelled.", (db, run) =>
        db.refunds.some((r) => r.bookingId === run.bookingId && r.status === "recorded") ? `/bookings/${run.bookingId}` : null,
      ),
    ],
  },
  {
    id: "publish",
    title: "Post a new trip",
    about: "Organizer writes it, admin approves it.",
    start: () => ({ pkgId: "pk_siargao" }),
    steps: [
      organizer("Press New package, fill it in and Submit for review.", () => "/organizer/packages"),
      admin("Open the new listing and approve it.", () => "/admin/listings"),
      { who: "Visitor", say: "Signed out, the new trip is now in the list.", as: () => null, href: () => "/trips" },
    ],
  },
  {
    id: "report",
    title: "Report a problem",
    about: "Traveler reports, organizer replies, admin decides.",
    start: (db) => paidBooking(db, (b) => !db.reports.some((r) => r.bookingId === b.id)),
    steps: [
      traveler("Press Report a problem with this booking and describe it.", (db, run) => at(db, run, () => true, (b) => `/bookings/${b.id}`)),
      organizer("Reply to the report.", (db, run) => (db.reports.some((r) => r.bookingId === run.bookingId) ? "/organizer/disputes" : null)),
      admin("Resolve it: refund, warning or suspension.", (db, run) => (db.reports.some((r) => r.bookingId === run.bookingId) ? "/admin/reports" : null)),
    ],
  },
  {
    id: "suspend",
    title: "Suspended organizer",
    about: "What booked travelers see, and their choice.",
    start: (db) => {
      const today = nowOf(db).toISOString().slice(0, 10);
      return paidBooking(db, (b) => {
        const pkg = pkgOf(db, b.packageId);
        return !!pkg && pkg.content.startDate > today && !db.organizers.find((o) => o.userId === pkg.organizerId)?.suspended;
      });
    },
    steps: [
      admin("Suspend this trip's organizer and give a reason.", () => "/admin/organizers"),
      traveler("The traveler can wait for the suspension to lift, or cancel for a full refund.", (db, run) =>
        db.organizers.find((o) => o.userId === ownerOf(db, run))?.suspended ? `/bookings/${run.bookingId}` : null,
      ),
      admin("Lift the suspension. The trip goes on.", () => "/admin/organizers"),
    ],
  },
];
