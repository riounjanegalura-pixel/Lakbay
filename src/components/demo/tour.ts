/**
 * DEMO QA TOUR. One list of every screen, modal and notification worth looking at,
 * grouped by who sees it. Each stop signs in as the right person and opens the page.
 * Part of the demo folder: delete it with the rest of the demo controls.
 */
import type { Booking, DbState } from "@/lib/db/types";

export interface Stop {
  id: string;
  label: string;
  /** What to try on the screen: its modals, toasts and edge states. */
  tryIt: string;
  /** Who to sign in as. null = signed out. */
  as: (db: DbState) => string | null | undefined;
  href: (db: DbState) => string | null;
}

export interface TourGroup {
  title: string;
  stops: Stop[];
}

const bookingWith = (db: DbState, pick: (b: Booking) => boolean) => db.bookings.find(pick);
const ownerOf = (db: DbState, packageId: string) => db.packages.find((p) => p.id === packageId)?.organizerId;
const PK = "pk_siargao";

/** A booking-page stop: signs in as that booking's traveler. */
function booking(id: string, label: string, tryIt: string, pick: (b: Booking) => boolean, path: (b: Booking) => string): Stop {
  return {
    id,
    label,
    tryIt,
    as: (db) => bookingWith(db, pick)?.travelerId,
    href: (db) => {
      const b = bookingWith(db, pick);
      return b ? path(b) : null;
    },
  };
}

const traveler = (id: string, label: string, tryIt: string, href: string): Stop => ({ id, label, tryIt, as: () => "u_ana", href: () => href });
const organizer = (id: string, label: string, tryIt: string, href: string, pkg = PK): Stop => ({
  id,
  label,
  tryIt,
  as: (db) => ownerOf(db, pkg),
  href: () => href,
});
const admin = (id: string, label: string, tryIt: string, href: string): Stop => ({ id, label, tryIt, as: () => "u_admin", href: () => href });
const open = (id: string, label: string, tryIt: string, href: string): Stop => ({ id, label, tryIt, as: () => null, href: () => href });

export const TOUR: TourGroup[] = [
  {
    title: "Signed out",
    stops: [
      open("home", "Landing page", "Hero map, search, every section down to the footer.", "/"),
      open("trips", "Trip list", "Search, filters (sheet on a phone), price range, empty result.", "/trips"),
      open("trip", "Trip detail", "Itinerary, refund terms, Ask the organizer (sheet), Save, Book while signed out.", `/trips/${PK}`),
      open("compare", "Compare", "Pick two or three trips from the list, then open compare.", "/compare"),
      open("help", "Help", "Every rule in plain words: money, refunds, travel fund, forfeit.", "/help"),
      open("login", "Sign in", "Empty and wrong email errors, demo accounts list.", "/login"),
      open("signup", "Sign up", "Each field's error, the role choice.", "/signup"),
      open("forgot", "Forgot password", "Empty and sent states.", "/forgot"),
      open("404", "Not found", "A page that does not exist.", "/no-such-page"),
    ],
  },
  {
    title: "Traveler",
    stops: [
      traveler("t-saved", "Saved trips", "Open and gone tabs, Compare tray.", "/saved"),
      traveler("t-book", "Book a trip", "Joiners, child and infant prices, refund GCash, emergency contact, close-trip warning, travel fund checkbox.", `/trips/${PK}/book`),
      booking("t-pending", "Booking: waiting for approval", "Progress steps, cancel a request.", (b) => b.status === "pending", (b) => `/bookings/${b.id}`),
      booking("t-pay", "Pay: awaiting payment", "Receipt upload, reference number, down payment vs full, hold countdown.", (b) => b.status === "awaiting_payment", (b) => `/bookings/${b.id}/pay`),
      booking("t-conf", "Booking: confirmed", "Checklist, swap a joiner (sheet), balance, group chat link.", (b) => b.status === "confirmed", (b) => `/bookings/${b.id}`),
      booking("t-group", "Group chat", "Send a message, the send key on a phone.", (b) => b.status === "confirmed", (b) => `/bookings/${b.id}/group`),
      booking("t-cancel", "Cancel a booking", "Refund amount, travel fund choice, confirm sheet, non-refundable wording.", (b) => b.status === "confirmed", (b) => `/bookings/${b.id}/cancel`),
      booking("t-review", "Review a completed trip", "Rating, text, the report dialog.", (b) => b.status === "completed", (b) => `/bookings/${b.id}/review`),
      booking("t-done", "Booking: completed or cancelled", "Timeline, refund chip, forfeited or kept-seat wording.", (b) => b.status === "cancelled" || b.status === "completed", (b) => `/bookings/${b.id}`),
      traveler("t-bookings", "My bookings", "Every status in one list, ordering.", "/bookings"),
      traveler("t-wallet", "Travel fund wallet", "Empty at first. Use Make a travel fund below, then reload.", "/wallet"),
      traveler("t-msg", "Messages", "Organizer chat, empty state.", "/messages"),
      traveler("t-notif", "Notifications", "Open one (sheet), mark all read. Use Send a test notification below.", "/notifications"),
      traveler("t-profile", "Profile", "Edit name and phone, sign out.", "/profile"),
      traveler("t-org", "Organizer public page", "Reviews, trips, verification chip.", "/organizers/u_org1"),
    ],
  },
  {
    title: "Organizer",
    stops: [
      organizer("o-over", "Overview", "Four money cards (Collected, Released, Still to collect, Refunds to send), Waiting on you.", "/organizer"),
      organizer("o-pk", "Packages", "Status chips, a draft, one in review.", "/organizer/packages"),
      organizer("o-edit", "Package editor", "Every field, child and infant prices, processing fee, refund window, publish checklist.", `/organizer/packages/${PK}`),
      organizer("o-req", "Requests", "Approve and reject (reason sheet).", "/organizer/requests"),
      organizer("o-rec", "Receipts", "Waiting receipts, what Lakbay decided.", "/organizer/receipts"),
      organizer("o-dep", "Departures", "Reschedule, cancel a departure, close-trip view.", "/organizer/departures"),
      organizer("o-dep1", "One departure", "Joiners, check-in, date change, cancel sheet.", `/organizer/departures/${PK}`),
      organizer("o-man", "Passenger list", "Print, CSV, unconfirmed seats.", `/organizer/departures/${PK}/manifest`),
      organizer("o-ref", "Refunds", "First approval, reject with reason, record a refund with reference.", "/organizer/refunds"),
      organizer("o-dis", "Disputes", "Reply, resolved outcome.", "/organizer/disputes"),
      organizer("o-ann", "Announcements", "Write and send to joiners.", "/organizer/announcements"),
      organizer("o-msg", "Messages", "Joiner chats and group chat.", "/organizer/messages"),
      organizer("o-rev", "Reviews", "Reply, empty state.", "/organizer/reviews"),
      organizer("o-set", "Business settings", "Brand, GCash, ID and permit upload.", "/organizer/settings"),
    ],
  },
  {
    title: "Admin",
    stops: [
      admin("a-over", "Overview", "Queues: receipts, refunds, releases, edits.", "/admin"),
      admin("a-list", "Listings", "Approve and reject a package or an edit, diff view.", "/admin/listings"),
      admin("a-org", "Organizers", "Verify, suspend (reason sheet), lift.", "/admin/organizers"),
      admin("a-rep", "Reports", "Resolve with refund, warning or suspension.", "/admin/reports"),
      admin("a-users", "Users", "All accounts.", "/admin/users"),
    ],
  },
  {
    title: "Design",
    stops: [admin("d-style", "Style guide", "Every component and state in one place.", "/styleguide")],
  },
];
