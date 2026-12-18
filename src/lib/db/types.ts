export type Role = "traveler" | "organizer" | "admin";

/** A new booking is `awaiting_payment` straight away: there is no organizer approval. `declined` is kept for older bookings. */
export type BookingStatus =
  | "awaiting_payment"
  | "confirmed"
  | "completed"
  | "declined"
  | "expired"
  | "cancelled";

export type PaymentStatus =
  | "unpaid"
  | "receipt_submitted"
  | "receipt_rejected"
  | "partially_paid"
  | "fully_paid"
  | "refund_requested"
  | "refunded";

export type PaymentPlan = "full" | "down_plus_balance";
export type PaymentKind = "full" | "down" | "balance";
export type PaymentMethod = "gcash" | "fund" | "qr";
export type ReceiptDecision = "submitted" | "verified" | "rejected";
/**
 * `approved`: owed back and waiting to be sent (no approval steps any more). `recorded`: sent, with a reference.
 * `credited`: the traveler took it as Lakbay credit instead of cash. `requested`, `organizer_approved` and `rejected`
 * are from older data (migration turns open ones into `approved`); `rejected` is also used to close a refund that has
 * nothing left to pay.
 */
export type RefundStatus = "requested" | "organizer_approved" | "approved" | "rejected" | "recorded" | "credited";
export type Verification = "unverified" | "pending" | "verified" | "rejected";
export type PackageStatus =
  | "draft"
  | "pending_review"
  | "published"
  | "rejected"
  | "cancelled";
/** Why a booking has a 24-hour clock running: it waits for its payment. */
export type HoldReason = "receipt_upload";
/** Why a booking ended in "cancelled". Set when it is cancelled; never parsed from text. */
/** `late_review`: closed by an admin's decision on a payment verified after departure (the decision settled the money). */
/** `full`: a QR payment arrived after the trip had filled, so the booking closed and the money is owed back. */
/** `rebook`: the traveler moved the booking to another departure of the same trip; the money went with them. */
export type CancelKind = "traveler" | "departure" | "overdue" | "refund" | "dates" | "late_review" | "full" | "rebook";
/** Who opened a refund: the traveler asked, or the organizer opened it (departure cancelled, overdue cancel). */
export type RefundOrigin = "traveler" | "organizer" | "admin";

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: Role;
  /** Trips a traveler saved to decide on later, newest first. */
  savedTripIds?: string[];
  /** Per chat channel, the time of the newest message this person has read. */
  chatReadAt?: Record<string, string>;
  /** Demo-level salted hash of the password (see lib/password.ts). Never the password itself. */
  salt?: string;
  passwordHash?: string;
  /** A traveler the administrator suspended: no new bookings. Bookings already made stay. */
  suspended?: { at: string; reason: string };
}

export interface Organizer {
  userId: string;
  /** Set by the admin: no listings, requests or approvals until lifted. Existing bookings stay. */
  suspended?: { at: string; reason: string };
  brand: string;
  bio: string;
  verification: Verification;
  idDocName: string | null;
  permitDocName: string | null;
  /** Optional DOT accreditation document. */
  dotDocName?: string | null;
  /** The documents themselves, as small data URLs. Older accounts have only the file names. */
  idDocData?: string | null;
  permitDocData?: string | null;
  dotDocData?: string | null;
  verificationNote?: string;
  gcashNumber: string;
}

export interface ItineraryDay {
  title: string;
  details: string;
}

/** The fields an organizer fills in. Admin approval applies to this whole shape. */
export interface PackageContent {
  name: string;
  destination: string;
  /** A trip outside the Philippines. Left out means domestic. */
  international?: boolean;
  /** Manila calendar date, YYYY-MM-DD */
  startDate: string;
  endDate: string;
  meetingPoint: string;
  /** When joiners must be at the meeting point on day 1, "HH:MM" (24-hour, Manila). */
  callTime?: string;
  itinerary: ItineraryDay[];
  inclusions: string[];
  /** Documents joiners must bring, such as a passport or visa. */
  travelDocs?: string;
  exclusions: string[];
  /** What each joiner should pack or carry. */
  thingsToBring?: string[];
  /** The organizer's estimate of what a joiner spends outside the price, whole pesos. */
  extraCostPerSeat?: number;
  /** PHP, whole pesos, per joiner (seat) */
  pricePerSeat: number;
  totalSlots: number;
  /** Fewest joiners needed for the trip to go ahead. Optional; never above totalSlots. */
  minSlots?: number;
  /** PHP per seat */
  downPaymentPerSeat: number;
  /** Ages 3 to 11 on the start date. Unset: the adult price. */
  childPricePerSeat?: number;
  /** Under 3 on the start date. Unset: the adult price. */
  infantPricePerSeat?: number;
  /** Share of what was paid that stays with the organizer when the traveler cancels. Unset: 10. */
  processingFeePercent?: number;
  /** Manila calendar date, before departure */
  balanceDueDate: string;
  refundPolicy: string;
  /** false = non-refundable once money is paid. Unset counts as refundable. */
  refundable?: boolean;
  /** Refund requests are accepted until this many days before departure. Unset = until the day before departure (refunds close at 00:00 Manila on the start day). */
  refundDaysBefore?: number;
  photos: string[];
  /**
   * The transport ticket the organizer attached when making the package. It is kept in the shared record (so keep it small
   * and free of personal details) and is only sent when the organizer chooses to email it to a booking.
   */
  ticketFile?: PackageTicketFile;
}

export interface PackageTicketFile {
  name: string;
  /** image/jpeg, image/png or application/pdf. */
  type: string;
  size: number;
  /** The file as a data URL. */
  data: string;
}

/** One package = one dated departure. Duplicate it to repeat a trip. */
export interface Package {
  id: string;
  organizerId: string;
  status: PackageStatus;
  /** The approved (public) version. For a draft it is the working copy. */
  content: PackageContent;
  /** An edit to price/dates/inclusions/refund policy waiting for admin. */
  pendingEdit: PackageContent | null;
  /** Set once the organizer was warned the minimum is not reached close to departure. */
  minAlertAt?: string;
  reviewNote?: string;
  cancelReason?: string;
  /** Every organizer reschedule, oldest first. Old dates are the package's dates just before that move. */
  reschedules?: Reschedule[];
  createdAt: string;
}

export interface Reschedule {
  at: string;
  oldStart: string;
  oldEnd: string;
  newStart: string;
  newEnd: string;
  reason: string;
}

export type TimelineKind =
  | "requested"
  | "approved"
  | "declined"
  | "receipt_submitted"
  | "receipt_verified"
  | "receipt_rejected"
  | "expired"
  | "cancelled"
  | "completed"
  | "overdue"
  | "refund_requested"
  | "refund_approved"
  | "refund_rejected"
  | "refund_recorded"
  | "refund_withdrawn"
  | "payment_reviewed"
  | "dates_changed"
  | "dates_accepted"
  | "dates_declined"
  | "dates_lapsed"
  | "swap_requested"
  | "swap_approved"
  | "swap_declined";

export interface TimelineEvent {
  at: string;
  kind: TimelineKind;
  actor: Role | "system";
  note?: string;
}

export interface Booking {
  id: string;
  packageId: string;
  travelerId: string;
  seats: number;
  /** Full names; index 0 is the person who booked. Length === seats. */
  travelerNames: string[];
  plan: PaymentPlan;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  /** Snapshots: later price edits never change an existing booking. */
  pricePerSeat: number;
  downPaymentPerSeat: number;
  balanceDueDate: string;
  holdExpiresAt: string | null;
  holdReason: HoldReason | null;
  reason?: string;
  cancelKind?: CancelKind;
  /** The booking this one was made from when the traveler rebooked. A second move from here carries the processing fee. */
  rebookedFrom?: string;
  /** The booking the traveler moved to. Set on the closed booking. */
  rebookedTo?: string;
  overdueNotifiedAt?: string;
  /** Birth dates (YYYY-MM-DD), same order as travelerNames. Older bookings may not have them. */
  travelerBirthdates?: string[];
  /** Price of each seat, same order as travelerNames, when the package had child or infant prices. */
  seatPrices?: number[];
  /** A QR code waiting for PayMongo to say it was paid. */
  qr?: QrRequest;
  /** Attempts the traveler left for another way to pay. Still checked: their page can still be paid. */
  droppedQr?: QrRequest[];
  /** Lakbay released the money it held to the organizer. Recorded only, once. */
  release?: { at: string; amount: number; cut: number };
  /** The organizer moved the trip dates after this booking was made: the traveler accepts, or cancels (everything paid goes back). */
  dateChange?: DateChange;
  /** Cancelled by the traveler (date change, or giving up) with money paid and no refund: the seats stay paid for and empty, so nobody else can book them. */
  seatsKept?: boolean;
  /** A joiner replacement waiting for the organizer's answer. */
  swap?: JoinerSwap;
  /** Seats (positions in travelerNames) marked present at the meeting point. */
  checkedIn?: number[];
  /** Who to call if something happens on the trip. Older bookings may not have it. */
  emergencyContact?: EmergencyContact;
  /** GCash number (09XXXXXXXXX) a refund can be sent to without reaching the traveler first. Older bookings do not have it. */
  refundGcash?: string;
  /** The traveler's trip preparation: ticked items and their own reminders. */
  checklist?: TripChecklist;
  /** Automatic reminders already sent, so each goes out once ("balance-3d", "trip-7d", "trip-1d"). */
  remindersSent?: string[];
  /** Snapshot of the package's refund terms when the booking was made. Older bookings may not have it (they use the package's current terms). */
  refundTerms?: RefundTerms;
  /**
   * The transport ticket (flight, bus, ferry) the organizer booked outside Lakbay and sent to the traveler.
   * Only a record: the file itself is emailed and never stored. `fileName` is SELF_SENT_TICKET when the organizer sent it another way.
   * Lakbay never sends a ticket by itself: the organizer chooses when to email it.
   */
  ticket?: { fileName: string; sentAt: string; claimedAt?: string };
  createdAt: string;
  timeline: TimelineEvent[];
}

export interface QrRequest {
  intentId: string;
  kind: PaymentKind;
  /** The Lakbay amount this code pays for. The code itself charges ₱1 (demo). */
  amount: number;
  /** The QR picture, as PayMongo sent it. */
  image: string;
  /** Made with a PayMongo test key: not to be scanned. testUrl is where the payment is simulated. */
  test?: boolean;
  testUrl?: string;
  createdAt: string;
}

export interface JoinerSwap {
  /** Position in travelerNames being replaced. */
  index: number;
  name: string;
  birthdate: string;
  requestedAt: string;
  /**
   * The new joiner's government ID (a photo or PDF as a data URL) for the organizer to check. Removed with the
   * request once the organizer decides. Missing on requests made before this was asked for.
   */
  idFile?: { name: string; data: string };
}

export interface EmergencyContact {
  name: string;
  phone: string;
}

export interface TripChecklist {
  /** Keys of ticked items (see `checklistOf`). */
  checked: string[];
  own: { id: string; text: string }[];
}

/** The refund terms a traveler agreed to when booking. Later package edits never change them. */
export interface RefundTerms {
  refundable?: boolean;
  refundDaysBefore?: number;
  refundPolicy: string;
  processingFeePercent?: number;
}

export interface DateChange {
  oldStart: string;
  oldEnd: string;
  newStart: string;
  newEnd: string;
  offeredAt: string;
  /** "lapsed": nobody answered before the new start day, so the change closed and the booking stays on the new dates. */
  status: "open" | "accepted" | "declined" | "lapsed";
  /** The trip was moved for too few joiners or a calamity (not the organizer's fault). */
  cause?: "minimum" | "calamity";
  respondedAt?: string;
  /** Set when the organizer rescheduled (for example after a typhoon). Absent for an admin-approved edit. */
  reason?: string;
}

/** Lakbay credit: money a traveler keeps with Lakbay to spend on any trip of any organizer within 365 days. */
export interface Credit {
  id: string;
  travelerId: string;
  /** What the credit started with: this much of the source booking's money became the traveler's credit. */
  total: number;
  /** What is still unused. */
  amount: number;
  issuedAt: string;
  /** Last Manila day it can be used (YYYY-MM-DD). */
  expiresOn: string;
  sourceBookingId: string;
  /** The traveler was told it expires soon. */
  remindedAt?: string;
}

export interface Payment {
  /** The Lakbay credit a "fund" payment came from. */
  fundId?: string;
  /** The PayMongo payment intent behind a "qr" payment. */
  intentId?: string;
  /** Paid in PayMongo test mode: no money moved. */
  test?: boolean;
  id: string;
  bookingId: string;
  kind: PaymentKind;
  amount: number;
  method: PaymentMethod;
  receiptName: string;
  /** Small data URL of the image or PDF; null on sample data (name only). */
  receiptData: string | null;
  status: ReceiptDecision;
  rejectReason?: string;
  submittedAt: string;
  decidedAt?: string;
  /** The GCash reference number the traveler typed. Every new submission has one. */
  referenceNumber?: string;
  /** The admins were told this receipt was still unchecked on departure day. */
  staleNotifiedAt?: string;
  /** Verified on or after the trip's start day: Lakbay decides whether any of it goes back. */
  lateReview?: LateReview;
}

/** A payment verified after departure, waiting for or carrying an admin decision. Never refunded automatically. */
export interface LateReview {
  /** Who was late: Lakbay (the receipt was sent before the start day) or the traveler. */
  cause: "lakbay_late" | "traveler_late";
  reviewedAt?: string;
  reviewedBy?: string;
  decision?: "refund_per_policy" | "refund_full" | "no_refund";
  note?: string;
  /** The refund opened by "refund_per_policy" or "refund_full". */
  refundId?: string;
}

export interface Refund {
  id: string;
  bookingId: string;
  amount: number;
  reason: string;
  origin: RefundOrigin;
  status: RefundStatus;
  decisionNote?: string;
  requestedAt: string;
  decidedAt?: string;
  recordedAt?: string;
  /** Who turned it down; their reason is decisionNote. */
  rejectedBy?: "organizer" | "admin";
  /** The rules promise this money back (a cancelled trip, declined dates, an upheld report): nobody can reject it. */
  mandatory?: boolean;
  /** Reference number of the money sent back. */
  reference?: string;
  /** PayMongo pages where the traveler claims a QR refund. Each works for 3 days. */
  claimLinks?: string[];
  /** Only extra money goes back: the booking carries on. */
  keepsBooking?: boolean;
  /** Older data: the part that goes back to the credit it came from instead of as cash (`amount` is the cash part). */
  fundCredit?: number;
  /** The sending account Lakbay used for this refund (admin refunds only). */
  accountId?: string;
}

/** An account Lakbay sends refunds from. */
/** A GCash number Lakbay sends refunds from. GCash is the only kind. */
export type SendingAccount = { id: string; kind: "gcash"; name: string; number: string };

export interface Review {
  id: string;
  bookingId: string;
  packageId: string;
  travelerId: string;
  rating: number;
  text: string;
  createdAt: string;
}

export interface Question {
  id: string;
  packageId: string;
  travelerId: string;
  text: string;
  answer?: string;
  createdAt: string;
}

export interface Message {
  id: string;
  /** "group:<packageId>" group chat or "dm:<packageId>:<travelerId>" */
  channel: string;
  authorId: string;
  text: string;
  createdAt: string;
}

export interface Announcement {
  id: string;
  packageId: string;
  organizerId: string;
  title: string;
  text: string;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  userId: string;
  title: string;
  body: string;
  href: string;
  createdAt: string;
  read: boolean;
  /** Chat messages this one stands for. Absent means one. */
  count?: number;
  /** An organizer's own announcement: its title is theirs, so it is never emailed as a booking event. */
  announcement?: boolean;
}

export interface Report {
  id: string;
  packageId: string | null;
  bookingId: string | null;
  reporterId: string;
  reason: string;
  status: "open" | "resolved";
  resolution?: string;
  /** The organizer's one reply to a booking dispute a traveler filed (before the admin resolves it). */
  organizerReply?: string;
  organizerRepliedAt?: string;
  /** When the admin resolved it. Older reports may not have it. */
  resolvedAt?: string;
  createdAt: string;
}

export interface DbState {
  version: number;
  seq: number;
  seededAt: string;
  /** Added to the real clock. Always 0 in saved data (migrate.ts); unit tests set it to move time. */
  demoOffsetMs: number;
  sessionUserId: string | null;
  /** This browser's sign-in. Never shared. */
  sessionToken?: string;
  /** The account's shared sign-in as it was when this browser signed in. Never shared. */
  sessionBefore?: string;
  /** This browser was signed out by a sign-in elsewhere and has not moved on yet. Never shared. */
  signedOutElsewhere?: boolean;
  /** This sign-in was made with "keep me signed in" ticked, so it has no time limit. Never shared. */
  staySignedIn?: boolean;
  /** When this browser last saw the signed-in person (real clock, ISO). Without "keep me signed in", 12 hours away ends the sign-in. Never shared. */
  lastSeenAt?: string;
  /** This browser was signed out for being away too long and has not moved on yet. Never shared. */
  signedOutIdle?: boolean;
  /** The one sign-in each account has now, by user id. A newer one ends the older (sync.ts). */
  sessions?: Record<string, string>;
  users: User[];
  organizers: Organizer[];
  packages: Package[];
  bookings: Booking[];
  payments: Payment[];
  refunds: Refund[];
  /** Older saved data has none. */
  sendingAccounts?: SendingAccount[];
  reviews: Review[];
  questions: Question[];
  messages: Message[];
  announcements: Announcement[];
  notifications: AppNotification[];
  reports: Report[];
  credits: Credit[];
  /** What admins and organizers did outside a single booking. Booking events live on each booking's timeline. */
  audit?: AuditEntry[];
  /**
   * Ids of the latest changes already in this data, oldest first, capped (see sync.ts).
   * A change redone during sharing is skipped when its id is here, so it is never applied twice.
   */
  appliedOps?: string[];
}

export interface AuditEntry {
  at: string;
  actorId: string;
  action: string;
  subject: string;
  /** Id of the organizer or package it was about. Older entries do not have it. */
  ref?: string;
}

export class RuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RuleError";
  }
}
