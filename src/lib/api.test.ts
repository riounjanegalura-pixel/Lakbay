import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as refund } from "@/app/api/refund/route";
import { tooMany } from "./api";
import { EMAILED } from "./mail";

const from = (ip: string, body: object = {}) =>
  new Request("http://localhost/api/x", { method: "POST", headers: { "x-forwarded-for": ip }, body: JSON.stringify(body) });

afterEach(() => vi.unstubAllEnvs());

describe("server routes", () => {
  it("stops one visitor after the limit, not the others", () => {
    for (let i = 0; i < 3; i++) expect(tooMany(from("1.1.1.1"), "t", 3, 60_000, 1000)).toBeNull();
    expect(tooMany(from("1.1.1.1"), "t", 3, 60_000, 1000)?.status).toBe(429);
    expect(tooMany(from("2.2.2.2"), "t", 3, 60_000, 1000)).toBeNull();
    expect(tooMany(from("1.1.1.1"), "t", 3, 60_000, 70_000)).toBeNull();
  });

  it("refuses to refund real money while anyone can call it", async () => {
    vi.stubEnv("PAYMONGO_SECRET_KEY", "sk_live_x");
    const res = await refund(from("3.3.3.3", { intentId: "pi_abc123456" }));
    expect(res.status).toBe(403);
  });

  it("emails only titles the app really sends", () => {
    const actions = readFileSync("src/lib/db/actions.ts", "utf8");
    for (const t of EMAILED) expect(actions.includes(`"${t}"`), t).toBe(true);
  });

  it("emails the events a traveler must act on", () => {
    for (const t of ["Receipt rejected", "Balance due soon", "Balance overdue", "Refund sent", "Meeting details changed", "Lakbay credit expires soon"])
      expect(EMAILED.has(t), t).toBe(true);
  });
});
