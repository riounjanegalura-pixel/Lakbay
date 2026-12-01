import { describe, expect, it } from "vitest";
import { createReport, dmChannel, resolveReport, sendMessage } from "./actions";
import { bookingReports, reportEvidence } from "./phase5-selectors";
import { createSeed } from "./seed";

const NOW = new Date("2026-12-01T02:00:00Z");
const fresh = () => createSeed(NOW);
const REASON = "The organizer has not answered about my receipt.";

describe("dispute evidence for the admin", () => {
  const withReport = () => {
    let s = fresh();
    const b = s.bookings.find((x) => x.travelerId === "u_ana" && x.status === "confirmed")!;
    s = sendMessage(s, { channel: dmChannel(b.packageId, "u_ana"), authorId: "u_ana", text: "Did you get my GCash payment?" }, NOW);
    s = createReport(s, { reporterId: "u_ana", bookingId: b.id, reason: REASON }, NOW);
    return { s, b, report: s.reports[s.reports.length - 1] };
  };

  it("gathers the payments, the booking timeline and the direct thread", () => {
    const { s, b, report } = withReport();
    const ev = reportEvidence(s, report.id)!;
    expect(ev.payments.length).toBeGreaterThan(0);
    expect(ev.payments.every((p) => p.bookingId === b.id)).toBe(true);
    expect(ev.timeline.length).toBeGreaterThan(0);
    expect(ev.messages.map((m) => m.message.text)).toContain("Did you get my GCash payment?");
    expect(ev.messages.every((m) => m.message.channel === dmChannel(b.packageId, "u_ana"))).toBe(true);
    expect(ev.messages[0].author.name).toBeTruthy();
  });

  it("never includes the booking group chat", () => {
    const { s, b, report } = withReport();
    s.messages.push({ id: "m_x", channel: `booking:${b.id}`, authorId: "u_ben", text: "group only", createdAt: NOW.toISOString() });
    expect(reportEvidence(s, report.id)!.messages.some((m) => m.message.text === "group only")).toBe(false);
  });

  it("is null for a report about a listing", () => {
    const s = createReport(fresh(), { reporterId: "u_ana", packageId: "pk_siargao", reason: REASON }, NOW);
    expect(reportEvidence(s, s.reports[s.reports.length - 1].id)).toBeNull();
  });
});

describe("reports shown on the booking itself", () => {
  it("lists the report and, once resolved, the note and when", () => {
    let s = fresh();
    const b = s.bookings.find((x) => x.travelerId === "u_ana" && x.status === "confirmed")!;
    expect(bookingReports(s, b.id)).toEqual([]);
    s = createReport(s, { reporterId: "u_ana", bookingId: b.id, reason: REASON }, NOW);
    const open = bookingReports(s, b.id);
    expect(open).toHaveLength(1);
    expect(open[0].status).toBe("open");
    s = resolveReport(s, { adminId: "u_admin", reportId: open[0].id, resolution: "Refund agreed." }, NOW);
    const done = bookingReports(s, b.id)[0];
    expect(done.status).toBe("resolved");
    expect(done.resolution).toBe("Refund agreed.");
    expect(done.resolvedAt).toBe(NOW.toISOString());
  });
});
