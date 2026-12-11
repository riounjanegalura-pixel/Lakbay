"use client";

/**
 * The one module the UI imports for data. Reads: `useDb()` + selectors.
 * Writes: `repo.*`. Swap this file for a real API later; nothing else changes.
 */
import * as actions from "./actions";
import { createSeed } from "./seed";
import { publishedTrips, type TripView } from "./selectors";
import { commit, dismissNotice, resetDb, revertDemo, takeDemoSnapshot, tick, useDb, useDemoSnapshot, useSyncNotices } from "./store";
import type { DbState, EmergencyContact, PackageContent, PaymentMethod, PaymentPlan } from "./types";

export { useDb, useDemoSnapshot, useSyncNotices };
export type { SyncNotice, DemoSnapshotInfo } from "./store";
export * from "./selectors";
export * from "./organizer-selectors";
export * from "./phase5-selectors";
export * from "./planning";
export * from "./types";
export { nowOf, graceEndsAt, refundEligibility, bookingTerms, bookingRefundEligibility, missingForPublish, needsApproval, APPROVAL_FIELDS, gcashNumber } from "./rules";
export { emptyContent, dmChannel, groupChannel, seatReleaseRefusal, swapRefusal, PHONE_ERROR } from "./actions";
export type { ReportOutcome } from "./actions";
export {
  HOLD_MS,
  GRACE_MS,
  MAX_SEATS,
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
  canRelease,
  heldAmount,
  LAKBAY_CUT,
  LAKBAY_GCASH,
  LAKBAY_BANK,
  seatPrice,
  daysBefore,
  BALANCE_DAYS,
  canReschedule,
  canAnswerDateChange,
  daysUntil,
  slotsLeft,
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

export const repo = {
  /** Returns the new booking id. Throws RuleError with a message fit to show. */
  requestBooking(input: {
    packageId: string;
    travelerId: string;
    travelerNames: string[];
    travelerBirthdates: string[];
    emergencyContact?: EmergencyContact;
    refundGcash?: string;
    acknowledgedCloseTrips?: boolean;
    useFundId?: string;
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
  approveBooking: wrap((s, input: { bookingId: string; organizerId: string }) => actions.approveBooking(s, input)),
  declineBooking: wrap((s, input: { bookingId: string; organizerId: string; reason: string }) => actions.declineBooking(s, input)),
  submitReceipt: wrap(
    (
      s,
      input: { bookingId: string; travelerId: string; method: PaymentMethod; referenceNumber: string; receiptName: string; receiptData: string | null },
    ) => actions.submitReceipt(s, input),
  ),
  verifyReceipt: wrap((s, input: { paymentId: string; adminId: string; amountReceived: number }) => actions.verifyReceipt(s, input)),
  rejectReceipt: wrap((s, input: { paymentId: string; adminId: string; reason: string }) => actions.rejectReceipt(s, input)),
  startQrPayment: wrap((s, input: { bookingId: string; travelerId: string; intentId: string; image: string; test?: boolean; testUrl?: string }) => actions.startQrPayment(s, input)),
  settleQrPayment: wrap((s, input: { bookingId: string; intentId: string; paymentId: string }) => actions.settleQrPayment(s, input)),
  dropQrPayment: wrap((s, input: { bookingId: string; intentId: string }) => actions.dropQrPayment(s, input)),
  releasePayout: wrap((s, input: { adminId: string; bookingId: string }) => actions.releasePayout(s, input)),
  cancelBooking: wrap((s, input: { bookingId: string; travelerId: string; reason?: string }) => actions.cancelBooking(s, input)),

  respondToDateChange: wrap((s, input: { bookingId: string; travelerId: string; accept: boolean; choice?: "refund" | "fund" }) => actions.respondToDateChange(s, input)),
  requestRefund: wrap((s, input: { bookingId: string; travelerId: string; reason: string }) => actions.requestRefund(s, input)),
  withdrawRefund: wrap((s, input: { refundId: string; travelerId: string }) => actions.withdrawRefund(s, input)),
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
  approveRefund: wrap((s, input: { refundId: string; actorId: string }) => actions.approveRefund(s, input)),
  rejectRefund: wrap((s, input: { refundId: string; actorId: string; reason: string }) => actions.rejectRefund(s, input)),
  decideLatePayment: wrap((s, input: { paymentId: string; adminId: string; decision: "refund_per_policy" | "refund_full" | "no_refund"; note: string }) => actions.decideLatePayment(s, input)),
  refundRejectedPayment: wrap((s, input: { paymentId: string; adminId: string; reference: string }) => actions.refundRejectedPayment(s, input)),
  recordRefund: wrap((s, input: { refundId: string; actorId: string; reference: string; claimLinks?: string[] }) => actions.recordRefund(s, input)),
  cancelOverdueBooking: wrap((s, input: { bookingId: string; organizerId: string; reason: string }) => actions.cancelOverdueBooking(s, input)),
  postAnnouncement: wrap((s, input: { packageId: string; organizerId: string; title: string; text: string }) => actions.postAnnouncement(s, input)),
  updateOrganizerProfile: wrap((s, input: { organizerId: string; brand: string; bio: string; gcashNumber: string; bankDetails: string }) => actions.updateOrganizerProfile(s, input)),
  submitVerificationDocs: wrap((s, input: actions.VerificationDocsInput) => actions.submitVerificationDocs(s, input)),

  // Accounts (demo-level salted password hashes)
  signUp(input: { name: string; email: string; phone: string; role: "traveler" | "organizer"; brand?: string; salt: string; passwordHash: string }): string {
    return commit((s) => {
      const r = actions.signUp(s, input);
      return { state: r.state, result: r.userId };
    });
  },
  signIn(input: { email: string; passwordHash: string }): string {
    return commit((s) => {
      const r = actions.signIn(s, input);
      return { state: r.state, result: r.userId };
    });
  },
  setPassword: wrap((s, input: { email: string; salt: string; passwordHash: string }) => actions.setPassword(s, input)),
  signOut: wrap((s) => actions.signOut(s)),
  updateProfile: wrap((s, input: { userId: string; name: string; phone: string }) => actions.updateProfile(s, input)),

  // Admin
  reviewOrganizer: wrap((s, input: { adminId: string; organizerId: string; approve: boolean; note?: string }) => actions.reviewOrganizer(s, input)),
  approvePackage: wrap((s, input: { adminId: string; packageId: string }) => actions.approvePackage(s, input)),
  rejectPackage: wrap((s, input: { adminId: string; packageId: string; note: string }) => actions.rejectPackage(s, input)),
  replyToReport: wrap((s, input: { reportId: string; organizerId: string; text: string }) => actions.replyToReport(s, input)),
  resolveReport: wrap((s, input: { adminId: string; reportId: string; resolution: string; outcome?: actions.ReportOutcome }) => actions.resolveReport(s, input)),
  leaveSuspendedTrip: wrap((s, input: { bookingId: string; travelerId: string }) => actions.leaveSuspendedTrip(s, input)),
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

  // Session (demo role switcher)
  switchUser: wrap((s, userId: string) => ({ ...s, sessionUserId: userId })),
  markNotificationsRead: wrap((s, userId: string) => ({
    ...s,
    notifications: s.notifications.map((n) => (n.userId === userId ? { ...n, read: true } : n)),
  })),

  // DEMO CONTROLS: delete these with src/components/demo to remove the demo clock.
  /** Moves the demo clock on. The first jump saves the data as it was, for `revertDemo`. */
  advanceDemoClock(ms: number): void {
    takeDemoSnapshot();
    // Not counted as a change: Revert undoes the clock jumps anyway.
    commit((s) => ({ state: actions.reconcile({ ...s, demoOffsetMs: s.demoOffsetMs + ms }), result: undefined }), false);
  },
  /** Only sets the clock back; what time already changed stays. Kept for the old button until it moves to `revertDemo`. */
  resetDemoClock(): void {
    commit((s) => ({ state: { ...s, demoOffsetMs: 0 }, result: undefined }), false);
  },
  /** Puts back the data from before the first clock jump, with the clock at the real time, for every device. */
  revertDemo: (): boolean => revertDemo(),
  /** Demo: a test notification for the signed-in user, to see the bell, the list and its sheet. */
  demoNotify: wrap((s) =>
    s.sessionUserId
      ? {
          ...s,
          notifications: [
            { id: `n_demo_${s.notifications.length + 1}`, userId: s.sessionUserId, title: "Test notification", body: "This is a sample message to try the bell and the list.", href: "/notifications", createdAt: new Date(Date.now() + s.demoOffsetMs).toISOString(), read: false },
            ...s.notifications,
          ],
        }
      : s,
  ),
  /** Demo: a travel fund for the signed-in traveler, with the first organizer, to see the wallet and the booking checkbox. */
  demoFund: wrap((s) => {
    const org = s.organizers[0];
    if (!s.sessionUserId || !org) return s;
    const today = new Date(Date.now() + s.demoOffsetMs + 8 * 3_600_000).toISOString().slice(0, 10);
    const exp = new Date(new Date(today).getTime() + 365 * 86_400_000).toISOString().slice(0, 10);
    const fund = { id: `tf_demo_${(s.travelFunds?.length ?? 0) + 1}`, travelerId: s.sessionUserId, organizerId: org.userId, total: 1500, amount: 1500, expiresOn: exp, sourceBookingId: s.bookings[0]?.id ?? "" };
    return { ...s, travelFunds: [...(s.travelFunds ?? []), fund] };
  }),
  reset: () => resetDb(),
  /** Hide one "your change was not saved" notice (from useSyncNotices). Only this tab, nothing is saved. */
  dismissNotice: (id: number) => dismissNotice(id),
  /** Apply time-driven changes (expiry, completion, overdue). Called by the demo bar and on an interval. */
  tick,
};
