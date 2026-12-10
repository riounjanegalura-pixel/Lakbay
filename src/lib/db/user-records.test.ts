import { describe, expect, it } from "vitest";
import { userRecordsForAdmin } from "./phase5-selectors";
import { createSeed } from "./seed";

const seed = createSeed(new Date("2026-12-01T02:00:00Z"));

describe("userRecordsForAdmin", () => {
  it("splits a traveler's bookings into active and past", () => {
    const r = userRecordsForAdmin(seed, "u_ana")!;
    expect(r.kind).toBe("bookings");
    if (r.kind !== "bookings") return;
    expect(r.active.length + r.rest.length).toBe(seed.bookings.filter((b) => b.travelerId === "u_ana").length);
    expect(r.active.every((x) => ["pending", "awaiting_payment", "confirmed"].includes(x.status))).toBe(true);
    expect(r.rest.every((x) => ["completed", "declined", "expired", "cancelled"].includes(x.status))).toBe(true);
    expect(r.active[0].name).toBeTruthy();
  });
  it("splits an organizer's packages, and names a nameless one Untitled", () => {
    const first = seed.packages.find((p) => p.organizerId === "u_org1")!;
    const s = { ...seed, packages: [...seed.packages, { ...first, id: "pk_blank", status: "draft" as const, content: { ...first.content, name: "  " } }, { ...first, id: "pk_review", status: "pending_review" as const }] };
    const r = userRecordsForAdmin(s, "u_org1")!;
    expect(r.kind).toBe("packages");
    if (r.kind !== "packages") return;
    expect(r.rest.find((x) => x.id === "pk_blank")?.name).toBe("Untitled");
    expect(r.active.every((x) => x.status === "published")).toBe(true);
    expect(r.rest.some((x) => x.id === "pk_review")).toBe(true);
  });
  it("has nothing for admins or unknown ids", () => {
    expect(userRecordsForAdmin(seed, seed.users.find((u) => u.role === "admin")!.id)).toBeNull();
    expect(userRecordsForAdmin(seed, "nope")).toBeNull();
  });
});
