export type Role = "traveler" | "organizer" | "admin";

export type BookingStatus =
  | "pending"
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
export type PaymentMethod = "gcash" | "bank" | "cash";
export type ReceiptDecision = "submitted" | "verified" | "rejected";
export type RefundStatus = "requested" | "approved" | "rejected" | "recorded";
export type Verification = "unverified" | "pending" | "verified" | "rejected";
export type PackageStatus =
  | "draft"
  | "pending_review"
  | "published"
  | "rejected"
  | "cancelled";
export type HoldReason = "organizer_reply" | "receipt_upload";
/** Why a booking ended in "cancelled". Set when it is cancelled; never parsed from text. */
export type CancelKind = "traveler" | "departure" | "overdue" | "refund" | "dates";
/** Who opened a refund: the traveler asked, or the organizer opened it (departure cancelled, overdue cancel). */
export type RefundOrigin = "traveler" | "organizer";

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: Role;
  /** Trips a traveler saved to decide on later, newest first. */
  savedTripIds?: string[];
}

export interface Organizer {
  userId: string;
  brand: string;
  bio: string;
  verification: Verification;
  idDocName: string | null;
  permitDocName: string | null;
  /** Optional DOT accreditation document. */
  dotDocName?: string | null;
  verificationNote?: string;
  gcashNumber: string;
  bankDetails: string;
}

export interface ItineraryDay {
  title: string;
  details: string;
}

/** The fields an organizer fills in. Admin approval applies to this whole shape. */
export interface PackageContent {
  name: string;
  destination: string;
  /** Manila calendar date, YYYY-MM-DD */
  startDate: string;
  endDate: string;
  meetingPoint: string;
  /** When joiners must be at the meeting point on day 1, "HH:MM" (24-hour, Manila). */
  callTime?: string;
  itinerary: ItineraryDay[];
  inclusions: string[];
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
  /** Manila calendar date, before departure */
  balanceDueDate: string;
  refundPolicy: string;
  /** false = non-refundable once money is paid. Unset counts as refundable. */
  refundable?: boolean;
  /** Refund requests are accepted until this many days before departure. Unset = until the day before departure (refunds close at 00:00 Manila on the start day). */
  refundDaysBefore?: number;
  photos: string[];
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
  overdueNotifiedAt?: string;
  /** Birth dates (YYYY-MM-DD), same order as travelerNames. Older bookings may not have them. */
  travelerBirthdates?: string[];
  /** The organizer moved the trip dates after this booking was made: the traveler accepts, or cancels (refunded only within the refund terms). */
  dateChange?: DateChange;
  /** Cancelled by the traveler (date change, or giving up) with money paid and no refund: the seats stay paid for and empty, so nobody else can book them. */
  seatsKept?: boolean;
  /** Added by the organizer for someone who booked outside the app: no account, so no notifications. */
  walkIn?: { phone: string };
  /** A joiner replacement waiting for the organizer's answer. */
  swap?: JoinerSwap;
  /** Seats (positions in travelerNames) marked present at the meeting point. */
  checkedIn?: number[];
  /** Who to call if something happens on the trip. Older bookings may not have it. */
  emergencyContact?: EmergencyContact;
  /** The traveler's trip preparation: ticked items and their own reminders. */
  checklist?: TripChecklist;
  /** Automatic reminders already sent, so each goes out once ("balance-3d", "trip-7d", "trip-1d"). */
  remindersSent?: string[];
  /** Snapshot of the package's refund terms when the booking was made. Older bookings may not have it (they use the package's current terms). */
  refundTerms?: RefundTerms;
  createdAt: string;
  timeline: TimelineEvent[];
}

export interface JoinerSwap {
  /** Position in travelerNames being replaced. */
  index: number;
  name: string;
  birthdate: string;
  requestedAt: string;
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
}

export interface DateChange {
  oldStart: string;
  oldEnd: string;
  newStart: string;
  newEnd: string;
  offeredAt: string;
  /** "lapsed": nobody answered before the new start day, so the change closed and the booking stays on the new dates. */
  status: "open" | "accepted" | "declined" | "lapsed";
  respondedAt?: string;
  /** Set when the organizer rescheduled (for example after a typhoon). Absent for an admin-approved edit. */
  reason?: string;
}

export interface Payment {
  id: string;
  bookingId: string;
  kind: PaymentKind;
  amount: number;
  method: PaymentMethod;
  receiptName: string;
  /** Small data URL for images; null for PDFs (name only). */
  receiptData: string | null;
  status: ReceiptDecision;
  rejectReason?: string;
  submittedAt: string;
  decidedAt?: string;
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
}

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
  /** DEMO CONTROL: added to the real clock. Remove with src/components/demo. */
  demoOffsetMs: number;
  sessionUserId: string | null;
  users: User[];
  organizers: Organizer[];
  packages: Package[];
  bookings: Booking[];
  payments: Payment[];
  refunds: Refund[];
  reviews: Review[];
  questions: Question[];
  messages: Message[];
  announcements: Announcement[];
  notifications: AppNotification[];
  reports: Report[];
}

export class RuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RuleError";
  }
}
