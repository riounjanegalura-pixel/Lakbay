import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSeed } from "@/lib/db/seed";
import type { DbState } from "@/lib/db/types";
import { DEMO_PASSWORD } from "@/lib/password";
import { POST } from "./route";

// No network: fetch is a mock that serves the shared record and records what would go to Brevo.
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]);
let ip = 0;

function form(fields: Partial<Record<"bookingId" | "email" | "password", string>>, file: File | null = new File([PDF], "ferry.pdf", { type: "application/pdf" })) {
  const f = new FormData();
  for (const [k, v] of Object.entries({ bookingId: "bk_107", email: "marco@example.test", password: DEMO_PASSWORD, ...fields })) f.set(k, v);
  if (file) f.set("file", file);
  ip += 1;
  return new Request("http://localhost/api/ticket", { method: "POST", headers: { "x-forwarded-for": `9.9.9.${ip}` }, body: f });
}

function shared(edit: (s: DbState) => void = () => {}) {
  const s = createSeed();
  s.users = s.users.map((u) => (u.id === "u_ben" ? { ...u, email: "ben@gmail.com" } : u));
  edit(s);
  const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async (url) => (String(url).includes("lakbay_state") ? Response.json([{ data: s }]) : new Response("{}", { status: 201 })));
  vi.stubGlobal("fetch", fetchMock);
  const brevo = () => fetchMock.mock.calls.filter(([u]) => String(u).includes("brevo"));
  return { fetchMock, brevo };
}

beforeEach(() => {
  vi.stubEnv("BREVO_API_KEY", "xkeysib-test");
  vi.stubEnv("MAIL_FROM_ADDRESS", "from@lakbay.ph");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.example.test");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("POST /api/ticket", () => {
  it("emails the ticket to the person who booked, taken from the record", async () => {
    const { brevo } = shared();
    const res = await POST(form({}));
    expect(await res.json()).toEqual({ sent: true });
    expect(brevo()).toHaveLength(1);
    const body = JSON.parse(String(brevo()[0][1]?.body));
    expect(body.to).toEqual([{ email: "ben@gmail.com" }]);
    expect(body.attachment).toEqual([{ name: "ferry.pdf", content: Buffer.from(PDF).toString("base64") }]);
  });

  it("refuses a file that is not a PDF, JPG or PNG before anything is read or sent", async () => {
    const { fetchMock } = shared();
    const res = await POST(form({}, new File(["<html>"], "ticket.html", { type: "text/html" })));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/PDF, JPG or PNG/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses a file whose content is not what its name says", async () => {
    const { brevo } = shared();
    const res = await POST(form({}, new File(["<html>"], "ticket.pdf", { type: "application/pdf" })));
    expect(res.status).toBe(400);
    expect(brevo()).toHaveLength(0);
  });

  it("refuses a missing file and a bad booking id", async () => {
    const { fetchMock } = shared();
    expect((await POST(form({}, null))).status).toBe(400);
    expect((await POST(form({ bookingId: "../x" }))).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("gives the same answer for an unknown email and a wrong password", async () => {
    const { brevo } = shared();
    const wrong = await POST(form({ password: "wrong-pass1" }));
    const unknown = await POST(form({ email: "nobody@example.test" }));
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(await wrong.json()).toEqual(await unknown.json());
    expect(brevo()).toHaveLength(0);
  });

  it("refuses another organizer and a booking that is not confirmed", async () => {
    const { brevo } = shared((s) => {
      s.bookings.find((b) => b.id === "bk_103")!.status = "cancelled";
    });
    const other = await POST(form({ email: "liza@example.test" }));
    expect(other.status).toBe(409);
    const down = await POST(form({ bookingId: "bk_103" }));
    expect((await down.json()).error).toMatch(/confirmed booking/);
    expect(brevo()).toHaveLength(0);
  });

  it("does not email a sample account", async () => {
    const { brevo } = shared((s) => {
      s.users = s.users.map((u) => (u.id === "u_ben" ? { ...u, email: "ben@example.test" } : u));
    });
    const res = await POST(form({}));
    const json = await res.json();
    expect(json.sent).toBe(false);
    expect(json.reason).toMatch(/sample/);
    expect(brevo()).toHaveLength(0);
  });

  it("sends nothing when email is not set up", async () => {
    vi.stubEnv("BREVO_API_KEY", "");
    const { fetchMock } = shared();
    const json = await (await POST(form({}))).json();
    expect(json.sent).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("says the email failed, not PayMongo, and leaks no details", async () => {
    const s = createSeed();
    s.users = s.users.map((u) => (u.id === "u_ben" ? { ...u, email: "ben@gmail.com" } : u));
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (String(url).includes("lakbay_state") ? Response.json([{ data: s }]) : new Response("secret detail", { status: 400 }))));
    const res = await POST(form({}));
    expect(res.status).toBe(502);
    const { error } = await res.json();
    expect(error).toBe("The email could not be sent. Try again.");
  });
});
