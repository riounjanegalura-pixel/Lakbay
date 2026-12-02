import { describe, expect, it } from "vitest";
import { inProgressLine, quietQueuesLine, visibleQueues } from "./queue-rules";

const q = (label: string, count: number) => ({ label, count });

describe("visibleQueues", () => {
  it("shows queues with something waiting, in the given order, and keeps the rest quiet", () => {
    const queues = [q("Booking requests", 0), q("Receipts to check", 2), q("Refund requests", 0), q("Overdue balances", 1)];
    const { shown, quiet } = visibleQueues(queues);
    expect(shown.map((x) => x.label)).toEqual(["Receipts to check", "Overdue balances"]);
    expect(quiet.map((x) => x.label)).toEqual(["Booking requests", "Refund requests"]);
  });

  it("keeps a waiting queue visible when all its siblings are zero", () => {
    const { shown, quiet } = visibleQueues([q("Open reports", 0), q("Organizers to verify", 0), q("Listings to approve", 3)]);
    expect(shown.map((x) => x.label)).toEqual(["Listings to approve"]);
    expect(quiet).toHaveLength(2);
  });

  it("hides every queue when all are zero", () => {
    const { shown, quiet } = visibleQueues([q("A", 0), q("B", 0)]);
    expect(shown).toEqual([]);
    expect(quiet.map((x) => x.label)).toEqual(["A", "B"]);
  });

  it("shows every queue when none are zero", () => {
    const queues = [q("A", 1), q("B", 4)];
    const { shown, quiet } = visibleQueues(queues);
    expect(shown).toEqual(queues);
    expect(quiet).toEqual([]);
  });

  it("returns the same objects, not copies", () => {
    const a = q("A", 1);
    expect(visibleQueues([a]).shown[0]).toBe(a);
  });

  it("handles an empty list", () => {
    expect(visibleQueues([])).toEqual({ shown: [], quiet: [] });
  });
});

describe("quietQueuesLine", () => {
  it("joins quiet queue labels in plain words", () => {
    expect(quietQueuesLine(["Refund requests", "Overdue balances"])).toBe("Refund requests and overdue balances: nothing waiting.");
    expect(quietQueuesLine(["Booking requests", "Refund requests", "Overdue balances"])).toBe(
      "Booking requests, refund requests and overdue balances: nothing waiting.",
    );
    expect(quietQueuesLine(["Open reports"])).toBe("Open reports: nothing waiting.");
  });

  it("is empty when nothing is quiet", () => {
    expect(quietQueuesLine([])).toBe("");
  });
});

describe("inProgressLine", () => {
  it("names both parts", () => {
    expect(inProgressLine(1, 2)).toBe("1 package in admin review, 2 drafts.");
    expect(inProgressLine(3, 1)).toBe("3 packages in admin review, 1 draft.");
  });

  it("omits a part that is zero", () => {
    expect(inProgressLine(1, 0)).toBe("1 package in admin review.");
    expect(inProgressLine(0, 2)).toBe("2 drafts.");
  });

  it("is empty when both are zero", () => {
    expect(inProgressLine(0, 0)).toBe("");
  });
});
