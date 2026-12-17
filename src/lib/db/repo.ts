"use client";

/**
 * The one module the UI imports for data. Reads: `useDb()` + selectors.
 * Writes: `repo.*`. Swap this file for a real API later; nothing else changes.
 */
import * as actions from "./actions";
import { createSeed } from "./seed";
import { publishedTrips, type TripView } from "./selectors";
import { commit, dismissNotice, heardFromShared, tick, useDb, useSynced, useSyncNotices } from "./store";
import type { DbState, EmergencyContact, PackageContent, PaymentMethod, PaymentPlan } from "./types";

export { heardFromShared, useDb, useSynced, useSyncNotices };
export type { SyncNotice } from "./store";
export * from "./selectors";
export * from "./organizer-selectors";
export * from "./phase5-selectors";
export * from "./planning";
export * from "./types";
export { nowOf, graceEndsAt, refundEligibility, bookingTerms, bookingRefundEligibility, rebookWindow, missingForPublish, needsApproval, APPROVAL_FIELDS, gcashNumber } from "./rules";
export { emptyContent, dmChannel, groupChannel, seatReleaseRefusal, creditCancelRefusal, cashCancelRefusal, rebookRefusal, rebookTargets, rebookCarry, rebookQuote, swapRefusal, PHONE_ERROR } from "./actions";
export type { ReportOutcome } from "./actions";
export {
  HOLD_MS,
  GRACE_MS,
  liveBookingOnTrip,
  MIN_ALERT_DAYS,
  minimumStatus,
  balanceDueFor,
  isOpenRefund,
  qrPending,
  refundAfterFee,
  feePercent,
  lateReview,
  refundSender,
  releaseDate,
  releaseRefusal,
  ticketRefusal,
  SELF_SENT_TICKET,
  canRelease,
  heldAmount,
  creditPreview,
  creditUsed,
  payMongoNeedsNoNumber,
  creditBalance,
  spendableCredits,
  CREDIT_DAYS,
  DEFAULT_FEE_PERCENT,
  LAKBAY_CUT,
  LAKBAY_GCASH,
  REFUND_DAYS,
  refundDueBy,
  seatPrice,
  daysBefore,
  BALANCE_DAYS,
  canReschedule,
  canAnswerDateChange,
  daysUntil,
  slotsLeft,
  holdsSeats,
  bookingTotal,
  bookingDown,
  bookingBalance,
} from "./rules";

/**
 * The trips on sale in the sample data the store starts from, read without touching the store.
 * For first-render placeholders (server HTML and the first client render, when `useDb()` is
 * still null), so the row matches what the store shows once it loads on a first visit.
 */
export function seedPublishedTrips(): TripView[] {
  return publishedTrips(createSeed());
}

const wrap =
  <A extends unknown[]>(fn: (s: DbState, ...a: A) => DbState) =>
  (...args: A): void =>
    commit((s) => ({ state: fn(s, ...args), result: undefined }));

/** Names one sign-in. Not randomUUID: that needs https, and the demo is also opened by LAN address. */
const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

export const repo = {
  /** Returns the new booking id. Throws RuleError with a message fit to show. */
  requestBooking(input: {
    packageId: string;
    travelerId: string;
    travelerNames: string[];
    travelerBirthdates: string[];
    emergencyContact?: EmergencyContact;
    acknowledgedCloseTrips?: boolean;
    useCredit?: boolean;
    expectedChildPricePerSeat?: number | null;
    expectedInfantPricePerSeat?: number | null;
    plan: PaymentPlan;
    expectedPricePerSeat?: number;
    expectedDownPaymentPerSeat?: number;
  }): string {
    return commit((s) => {
      const r = actions.requestBooking(s, input);
      return { state: r.state, result: r.bookingId };
    });
  },
  submitReceipt: wrap(
    (
      s,
      input: { bookingId: string; travelerId: string; method: PaymentMethod; referenceNumber: string; receiptName: string; receiptData: string | null },
    ) => actions.submitReceipt(s, input),
  ),
  verifyReceipt: wrap((s, input: { paymentId: string; adminId: string; amountReceived: number }) => actions.verifyReceipt(s, input)),
  rejectReceipt: wrap((s, input: { paymentId: string; adminId: string; reason: string }) => actions.rejectReceipt(s, input)),
  startQrPayment: wrap((s, input: { bookingId: string; travelerId: string; intentId: string; image: string; test?: boolean; testUrl?: string; channel?: "gcash"; payUrl?: string }) => actions.startQrPayment(s, input)),
  settleQrPayment: wrap((s, input: { bookingId: string; intentId: string; paymentId: string }) => actions.settleQrPayment(s, input)),
  setAsideQrPayment: wrap((s, input: { bookingId: string; intentId: string }) => actions.setAsideQrPayment(s, input)),
  dropQrPayment: wrap((s, input: { bookingId: string; intentId: string }) => actions.dropQrPayment(s, input)),
  releasePayout: wrap((s, input: { adminId: string; bookingId: string }) => actions.releasePayout(s, input)),
  cancelBooking: wrap((s, input: { bookingId: string; travelerId: string; reason?: string }) => actions.cancelBooking(s, input)),

  respondToDateChange: wrap((s, input: { bookingId: string; travelerId: string; accept: boolean; choice?: "refund" | "credit"; refundGcash?: string }) => actions.respondToDateChange(s, input)),
  /** Cancel a paid booking inside the refund window: Lakbay credit at once, paid minus the processing fee. */
  cancelForRefund: wrap((s, input: { bookingId: string; travelerId: string; reason?: string; gcash?: string }) => actions.cancelForRefund(s, input)),
  cancelForCredit: wrap((s, input: { bookingId: string; travelerId: string; reason?: string }) => actions.cancelForCredit(s, input)),
  /** Move a paid booking to another departure of the same trip. Returns the new booking id. */
  rebookBooking(input: { bookingId: string; travelerId: string; toPackageId: string }): string {
    return commit((s) => {
      const r = actions.rebookBooking(s, input);
      return { state: r.state, result: r.bookingId };
    });
  },
  /** Take money owed back as Lakbay credit instead of cash (no fee), while Lakbay still holds it. */
  takeAsCredit: wrap((s, input: { refundId: string; travelerId: string }) => actions.takeAsCredit(s, input)),
  setRefundGcash: wrap((s, input: { bookingId: string; travelerId: string; gcash: string }) => actions.setRefundGcash(s, input)),
  withdrawSubmission: wrap((s, input: { packageId: string; organizerId: string }) => actions.withdrawSubmission(s, input)),
  deleteDraft: wrap((s, input: { packageId: string; organizerId: string }) => actions.deleteDraft(s, input)),
  /** Give up a paid seat that has no refund (non-refundable, or the window closed). */
  releaseSeat: wrap((s, input: { bookingId: string; travelerId: string; reason?: string }) => actions.releaseSeat(s, input)),

  // Organizer
  createPackageDraft(input: { organizerId: string }): string {
    return commit((s) => {
      const r = actions.createPackageDraft(s, input);
      return { state: r.state, result: r.packageId };
    });
  },
  duplicatePackage(input: { packageId: string; organizerId: string }): string {
    return commit((s) => {
      const r = actions.duplicatePackage(s, input);
      return { state: r.state, result: r.packageId };
    });
  },
  savePackage: wrap((s, input: { packageId: string; organizerId: string; content: PackageContent }) => actions.savePackage(s, input)),
  submitPackageForReview: wrap((s, input: { packageId: string; organizerId: string }) => actions.submitPackageForReview(s, input)),
  rescheduleDeparture: wrap((s, input: { packageId: string; organizerId: string; startDate: string; endDate: string; reason: string; cause?: "minimum" | "calamity" | "other" }) => actions.rescheduleDeparture(s, input)),
  cancelDeparture: wrap((s, input: { packageId: string; organizerId: string; reason: string }) => actions.cancelDeparture(s, input)),
  decideLatePayment: wrap((s, input: { paymentId: string; adminId: string; decision: "refund_per_policy" | "refund_full" | "no_refund"; note: string }) => actions.decideLatePayment(s, input)),
  refundRejectedPayment: wrap((s, input: { paymentId: string; adminId: string; reference: string }) => actions.refundRejectedPayment(s, input)),
  recordRefund: wrap((s, input: { refundId: string; actorId: string; reference: string; claimLinks?: string[]; payMongo?: boolean; accountId?: string }) => actions.recordRefund(s, input)),
  saveSendingAccount: wrap((s, input: { actorId: string; name: string; number: string }) => actions.saveSendingAccount(s, input)),
  removeSendingAccount: wrap((s, input: { actorId: string; id: string }) => actions.removeSendingAccount(s, input)),
  cancelOverdueBooking: wrap((s, input: { bookingId: string; organizerId: string; reason: string }) => actions.cancelOverdueBooking(s, input)),
  postAnnouncement: wrap((s, input: { packageId: string; organizerId: string; title: string; text: string }) => actions.postAnnouncement(s, input)),
  updateOrganizerProfile: wrap((s, input: { organizerId: string; brand: string; bio: string; gcashNumber: string }) => actions.updateOrganizerProfile(s, input)),
  submitVerificationDocs: wrap((s, input: actions.VerificationDocsInput) => actions.submitVerificationDocs(s, input)),

  // Accounts (demo-level salted password hashes)
  signUp(input: { name: string; email: string; phone: string; role: "traveler" | "organizer"; brand?: string; salt: string; passwordHash: string }): string {
    const token = newToken(); // outside commit, so a replay on newer data keeps the same one
    const seenAt = new Date().toISOString();
    return commit((s) => {
      const r = actions.signUp(s, { ...input, token, seenAt });
      return { state: r.state, result: r.userId };
    });
  },
  /** `stay`: "keep me signed in" was ticked, so this sign-in has no time limit. */
  signIn(input: { email: string; passwordHash: string; stay?: boolean }): string {
    const token = newToken();
    const seenAt = new Date().toISOString();
    return commit((s) => {
      const r = actions.signIn(s, { ...input, token, seenAt });
      return { state: r.state, result: r.userId };
    });
  },
  setPassword: wrap((s, input: { email: string; salt: string; passwordHash: string }) => actions.setPassword(s, input)),
  signOut: wrap((s) => actions.signOut(s)),
  dismissSignedOut: wrap((s) => actions.dismissSignedOut(s)),
  updateProfile: wrap((s, input: { userId: string; name: string; phone: string }) => actions.updateProfile(s, input)),

  // Admin
  reviewOrganizer: wrap((s, input: { adminId: string; organizerId: string; approve: boolean; note?: string }) => actions.reviewOrganizer(s, input)),
  approvePackage: wrap((s, input: { adminId: string; packageId: string }) => actions.approvePackage(s, input)),
  rejectPackage: wrap((s, input: { adminId: string; packageId: string; note: string }) => actions.rejectPackage(s, input)),
  replyToReport: wrap((s, input: { reportId: string; organizerId: string; text: string }) => actions.replyToReport(s, input)),
  resolveReport: wrap((s, input: { adminId: string; reportId: string; resolution: string; outcome?: actions.ReportOutcome }) => actions.resolveReport(s, input)),
  leaveSuspendedTrip: wrap((s, input: { bookingId: string; travelerId: string }) => actions.leaveSuspendedTrip(s, input)),
  setTravelerSuspended: wrap((s, input: { adminId: string; travelerId: string; suspended: boolean; reason: string }) => actions.setTravelerSuspended(s, input)),
  setOrganizerSuspended: wrap((s, input: { adminId: string; organizerId: string; suspended: boolean; reason: string }) => actions.setOrganizerSuspended(s, input)),
  removeTrip: wrap((s, input: { adminId: string; packageId: string; reason: string }) => actions.removeTrip(s, input)),

  // Reports, reviews, messages, notifications
  createReport: wrap((s, input: { reporterId: string; packageId?: string; bookingId?: string; reason: string }) => actions.createReport(s, input)),
  submitReview: wrap((s, input: { bookingId: string; travelerId: string; rating: number; text: string }) => actions.submitReview(s, input)),
  sendMessage: wrap((s, input: { channel: string; authorId: string; text: string }) => actions.sendMessage(s, input)),
  markNotificationRead: wrap((s, input: { id: string; userId: string }) => actions.markNotificationRead(s, input)),

  // Saved trips and trip checklist
  markChatRead: wrap((s, input: { userId: string; channel: string }) => actions.markChatRead(s, input)),
  toggleSavedTrip: wrap((s, input: { userId: string; packageId: string }) => actions.toggleSavedTrip(s, input)),
  setChecklistItem: wrap((s, input: { bookingId: string; travelerId: string; key: string; done: boolean }) => actions.setChecklistItem(s, input)),
  addChecklistItem: wrap((s, input: { bookingId: string; travelerId: string; text: string }) => actions.addChecklistItem(s, input)),
  removeChecklistItem: wrap((s, input: { bookingId: string; travelerId: string; id: string }) => actions.removeChecklistItem(s, input)),

  // Joiner replacement, check-in
  requestSwap: wrap((s, input: { bookingId: string; travelerId: string; index: number; name: string; birthdate: string }) => actions.requestSwap(s, input)),
  decideSwap: wrap((s, input: { bookingId: string; organizerId: string; approve: boolean }) => actions.decideSwap(s, input)),
  setCheckIn: wrap((s, input: { bookingId: string; organizerId: string; index: number; present: boolean }) => actions.setCheckIn(s, input)),
  markTicketSent: wrap((s, input: { bookingId: string; organizerId: string; fileName: string }) => actions.markTicketSent(s, input)),
  markTicketClaimed: wrap((s, input: { bookingId: string; organizerId: string }) => actions.markTicketClaimed(s, input)),

  markNotificationsRead: wrap((s, userId: string) => ({
    ...s,
    notifications: s.notifications.map((n) => (n.userId === userId ? { ...n, read: true } : n)),
  })),

  /** Hide one "your change was not saved" notice (from useSyncNotices). Only this tab, nothing is saved. */
  dismissNotice: (id: number) => dismissNotice(id),
  /** Apply time-driven changes (expiry, completion, overdue). Called on an interval. */
  tick,
};
