import { describe, expect, it } from "vitest";
import { TICKET_BATCH, eligibleIds, inBatches, mergeResults, peopleText, problemsOf, pruneSelection, resultsFor, selectState, sentCount, toggleAll, toggleBooking, withoutSent } from "./ticket-select";

const rows = [{ bookingId: "B1" }, { bookingId: "B1" }, { bookingId: "B2" }, { bookingId: "B3" }];
const refusal = (id: string) => (id === "B2" ? "Ticket needs full payment." : null);

describe("eligibleIds", () => {
  it("lists each bookable booking once and skips refused ones", () => {
    expect(eligibleIds(rows, refusal)).toEqual(["B1", "B3"]);
    expect(eligibleIds([], refusal)).toEqual([]);
  });
});

describe("selection", () => {
  it("toggles one booking without changing the original set", () => {
    const a = new Set<string>();
    const b = toggleBooking(a, "B1", true);
    expect([...b]).toEqual(["B1"]);
    expect(a.size).toBe(0);
    expect(toggleBooking(b, "B1", false).size).toBe(0);
  });

  it("select all ticks only eligible bookings and clearing keeps others", () => {
    const all = toggleAll(new Set(["B2"]), ["B1", "B3"], true);
    expect([...all].sort()).toEqual(["B1", "B2", "B3"]);
    expect([...toggleAll(all, ["B1", "B3"], false)]).toEqual(["B2"]);
  });

  it("reports none, some or all of the eligible", () => {
    const eligible = ["B1", "B3"];
    expect(selectState(new Set(), eligible)).toBe("none");
    expect(selectState(new Set(["B1"]), eligible)).toBe("some");
    expect(selectState(new Set(["B1", "B3"]), eligible)).toBe("all");
    expect(selectState(new Set(["B2"]), eligible)).toBe("none");
    expect(selectState(new Set(), [])).toBe("none");
  });

  it("prunes bookings that can no longer get a ticket", () => {
    expect([...pruneSelection(new Set(["B1", "B2"]), ["B1", "B3"])]).toEqual(["B1"]);
  });

  it("drops only the bookings that were sent", () => {
    const left = withoutSent(new Set(["B1", "B3"]), [
      { bookingId: "B1", sent: true },
      { bookingId: "B3", sent: false, reason: "x" },
    ]);
    expect([...left]).toEqual(["B3"]);
  });
});

describe("inBatches", () => {
  it("splits into requests of at most 25 in order", () => {
    const ids = Array.from({ length: 52 }, (_, i) => `B${i}`);
    const b = inBatches(ids);
    expect(b.map((x) => x.length)).toEqual([25, 25, 2]);
    expect(b.flat()).toEqual(ids);
    expect(TICKET_BATCH).toBe(25);
    expect(inBatches([])).toEqual([]);
  });
});

describe("results", () => {
  it("answers for every id asked, marking a missing one as not sent", () => {
    const r = resultsFor(["B1", "B2", "B3"], [
      { bookingId: "B2", sent: false, reason: "Ticket needs full payment." },
      { bookingId: "B1", sent: true },
      { bookingId: "B9", sent: true },
    ]);
    expect(r.map((x) => [x.bookingId, x.sent])).toEqual([["B1", true], ["B2", false], ["B3", false]]);
    expect(r[1].reason).toBe("Ticket needs full payment.");
    expect(r[2].reason).toMatch(/try again/i);
    expect(sentCount(r)).toBe(1);
  });

  it("names who was not sent and why", () => {
    const p = problemsOf(
      [
        { bookingId: "B1", sent: true },
        { bookingId: "B2", sent: false, reason: "Ticket needs full payment." },
        { bookingId: "B3", sent: false },
      ],
      (id) => `Name ${id}`,
    );
    expect(p).toEqual([
      { bookingId: "B2", name: "Name B2", reason: "Ticket needs full payment." },
      { bookingId: "B3", name: "Name B3", reason: "The ticket could not be sent." },
    ]);
  });

  it("writes counts in plain words", () => {
    expect(peopleText(1)).toBe("1 person");
    expect(peopleText(3)).toBe("3 people");
  });
});

describe("mergeResults", () => {
  it("lets the latest answer for a booking win and keeps the first position", () => {
    const m = mergeResults(
      [{ bookingId: "B1", sent: false, reason: "x" }, { bookingId: "B2", sent: true }],
      [{ bookingId: "B1", sent: true }, { bookingId: "B3", sent: false, reason: "y" }],
    );
    expect(m).toEqual([{ bookingId: "B1", sent: true }, { bookingId: "B2", sent: true }, { bookingId: "B3", sent: false, reason: "y" }]);
  });

  it("covers a partial batch, a failed batch, then a retry of the rest", () => {
    const batch1 = [{ bookingId: "B1", sent: true }, { bookingId: "B2", sent: false, reason: "Mail failed" }];
    // Batch 2 failed as a whole request: nothing to add. The retry sends B2 again plus the batch 2 bookings.
    const retry = [{ bookingId: "B2", sent: true }, { bookingId: "B3", sent: true }];
    const all = mergeResults(batch1, retry);
    expect(all.map((r) => r.bookingId)).toEqual(["B1", "B2", "B3"]);
    expect(sentCount(all)).toBe(3);
    expect(problemsOf(all, (id) => id)).toEqual([]);
  });
});
