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

function singlePassengerSeed() {
  const s = createSeed();
  for (const b of s.bookings) {
    if (b.id !== "bk_107" && b.id !== "bk_109") continue;
    b.travelerNames = b.travelerNames.slice(0, 1);
    b.seats = 1;
  }
  return s;
}

function shared(edit: (s: DbState) => void = () => {}) {
  const s = singlePassengerSeed();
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
  it("accepts exactly 4 MB combined and rejects one extra byte or an invalid second file before delivery", async () => {
    const { brevo } = shared();
    const data = await form({}, new File([PDF, new Uint8Array(4 * 1024 * 1024 - 2 * PDF.length)], "first.pdf", { type: "application/pdf" })).formData();
    const send = () => POST(new Request("http://localhost/api/ticket", { method: "POST", body: data }));
    data.append("file", new File(["bad"], "second.pdf", { type: "application/pdf" }));
    expect((await send()).status).toBe(400);
    expect(brevo()).toHaveLength(0);
    const first = data.get("file") as File;
    data.set("file", first);
    data.append("file", new File([PDF], "second.pdf", { type: "application/pdf" }));
    expect((await send()).ok).toBe(true);
    data.append("file", new File(["x"], "extra.pdf", { type: "application/pdf" }));
    expect(await (await send()).json()).toMatchObject({ error: expect.stringContaining("4 MB") });
    expect(brevo()).toHaveLength(1);
  });

  it("requires distinct tickets in roster order and sends one labeled email to the booker", async () => {
    const { brevo } = shared((s) => {
      const b = s.bookings.find((b) => b.id === "bk_107")!;
      b.travelerNames = ["Ben", "Ana"];
      b.seats = 2;
    });
    const data = await form({}).formData();
    const send = () => POST(new Request("http://localhost/api/ticket", { method: "POST", body: data }));
    expect((await send()).status).toBe(409);
    data.append("passenger", "Ben");
    data.append("passenger", "Ana");
    data.append("file", new File([PDF], "ferry.pdf", { type: "application/pdf" }));
    expect((await send()).ok).toBe(false);
    expect(brevo()).toHaveLength(0);
    data.delete("file");
    for (const suffix of ["A", "B"]) data.append("file", new File([PDF, suffix], "ferry.pdf", { type: "application/pdf" }));
    expect((await send()).ok).toBe(true);
    expect(brevo()).toHaveLength(1);
    const mail = JSON.parse(String(brevo()[0][1]?.body));
    expect(mail.to).toEqual([{ email: "ben@gmail.com" }]);
    expect(mail.attachment.map((a: { name: string }) => a.name)).toEqual(["1-Ben-ferry.pdf", "2-Ana-ferry.pdf"]);
    data.set("passenger", "Changed");
    data.append("passenger", "Ana");
    expect((await send()).status).toBe(409);
    expect(brevo()).toHaveLength(1);
  });

  it("sends two tickets together only for a single booking", async () => {
    const { brevo } = shared();
    const data = await form({}).formData();
    data.append("file", new File([PDF], "second.pdf", { type: "application/pdf" }));
    const send = () => POST(new Request("http://localhost/api/ticket", { method: "POST", body: data }));
    expect((await send()).ok).toBe(true);
    expect(JSON.parse(String(brevo()[0][1]?.body)).attachment).toMatchObject([{ name: "ferry.pdf" }, { name: "second.pdf" }]);
    data.append("bookingId", "bk_108");
    expect((await send()).ok).toBe(false);
    expect(brevo()).toHaveLength(1);
  });

  it("emails the ticket to the person who booked, taken from the record", async () => {
    const { brevo } = shared();
    const res = await POST(form({}));
    expect(await res.json()).toEqual({ sent: true, results: [{ bookingId: "bk_107", sent: true }] });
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
    const s = singlePassengerSeed();
    s.users = s.users.map((u) => (u.id === "u_ben" ? { ...u, email: "ben@gmail.com" } : u));
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (String(url).includes("lakbay_state") ? Response.json([{ data: s }]) : new Response("secret detail", { status: 400 }))));
    const res = await POST(form({}));
    expect(res.status).toBe(502);
    const { error } = await res.json();
    expect(error).toBe("The email could not be sent. Try again.");
  });

  describe("several bookings in one request", () => {
    const many = (ids: string[]) => {
      const req = form({});
      return req.formData().then((f) => {
        f.delete("bookingId");
        for (const id of ids) f.append("bookingId", id);
        return new Request(req.url, { method: "POST", headers: { "x-forwarded-for": req.headers.get("x-forwarded-for")! }, body: f });
      });
    };

    const SAMPLE = "This joiner has a sample email address, so no email was sent.";
    const traveler = (id: string) => createSeed().bookings.find((b) => b.id === id)!.travelerId;
    const real = (...ids: string[]) => (s: DbState) => {
      s.users = s.users.map((u) => (ids.includes(u.id) ? { ...u, email: `${u.id}@gmail.com` } : u));
    };
    const to = (brevo: () => [string, RequestInit?][]) => brevo().map(([, init]) => JSON.parse(String(init?.body)).to[0].email);

    it("emails every booking and sends the file once per booker", async () => {
      const [a, b] = [traveler("bk_107"), traveler("bk_109")];
      const { brevo } = shared(real(a, b));
      const json = await (await POST(await many(["bk_107", "bk_109"]))).json();
      expect(json.sent).toBe(true);
      expect(json.results).toEqual([
        { bookingId: "bk_107", sent: true },
        { bookingId: "bk_109", sent: true },
      ]);
      expect(to(brevo)).toEqual([`${a}@gmail.com`, `${b}@gmail.com`]);
    });

    it("skips a booking that is not confirmed and still sends the other", async () => {
      const { brevo } = shared((s) => {
        s.bookings.find((b) => b.id === "bk_103")!.status = "cancelled";
      });
      const res = await POST(await many(["bk_103", "bk_107"]));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.sent).toBe(false);
      expect(json.reason).toBe("Only a confirmed booking can get a ticket.");
      expect(json.results).toEqual([
        { bookingId: "bk_103", sent: false, reason: "Only a confirmed booking can get a ticket." },
        { bookingId: "bk_107", sent: true },
      ]);
      expect(brevo()).toHaveLength(1);
    });

    it("removes duplicate booking ids", async () => {
      const { brevo } = shared();
      const json = await (await POST(await many(["bk_107", "bk_107"]))).json();
      expect(json.results).toEqual([{ bookingId: "bk_107", sent: true }]);
      expect(to(brevo)).toEqual(["ben@gmail.com"]);
    });

    it("rejects more than 25 bookings before anything is read", async () => {
      const { fetchMock } = shared();
      const ids = Array.from({ length: 26 }, (_, i) => `bk_${200 + i}`);
      const res = await POST(await many(ids));
      expect(res.status).toBe(400);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("reports a sample email as skipped while sending the rest", async () => {
      const second = traveler("bk_109");
      const { brevo } = shared((s) => {
        s.users = s.users.map((u) => (u.id === "u_ben" ? { ...u, email: "ben@example.test" } : u));
        real(second)(s);
      });
      const json = await (await POST(await many(["bk_107", "bk_109"]))).json();
      expect(json.sent).toBe(false);
      expect(json.reason).toBe(SAMPLE);
      expect(json.results).toEqual([
        { bookingId: "bk_107", sent: false, reason: SAMPLE },
        { bookingId: "bk_109", sent: true },
      ]);
      expect(to(brevo)).toEqual([`${second}@gmail.com`]);
    });

    it("keeps going when one email fails and leaks no details", async () => {
      const [a, b] = [traveler("bk_107"), traveler("bk_109")];
      const s = singlePassengerSeed();
      real(a, b)(s);
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string, init?: RequestInit) => {
          if (String(url).includes("lakbay_state")) return Response.json([{ data: s }]);
          return String(init?.body).includes(`${a}@gmail.com`) ? new Response("secret detail", { status: 400 }) : new Response("{}", { status: 201 });
        }),
      );
      const json = await (await POST(await many(["bk_107", "bk_109"]))).json();
      expect(json.sent).toBe(false);
      expect(json.results).toEqual([
        { bookingId: "bk_107", sent: false, reason: "The email could not be sent. Try again." },
        { bookingId: "bk_109", sent: true },
      ]);
      expect(JSON.stringify(json)).not.toMatch(/secret|gmail/);
    });

    it("refuses a booking of another organizer and mails only the organizer's own", async () => {
      const seed = createSeed();
      const own = seed.packages.find((p) => p.id === seed.bookings.find((b) => b.id === "bk_107")!.packageId)!.organizerId;
      const other = seed.bookings.find((b) => seed.packages.find((p) => p.id === b.packageId)!.organizerId !== own)!;
      const { brevo } = shared(real(other.travelerId));
      const json = await (await POST(await many([other.id, "bk_107"]))).json();
      expect(json.results).toEqual([
        { bookingId: other.id, sent: false, reason: "Only this trip's organizer can send its tickets." },
        { bookingId: "bk_107", sent: true },
      ]);
      expect(to(brevo)).toEqual(["ben@gmail.com"]);
    });

    it("lists every requested booking as not sent when email is not set up", async () => {
      vi.stubEnv("BREVO_API_KEY", "");
      shared();
      const json = await (await POST(await many(["bk_107", "bk_109"]))).json();
      const reason = "Email is not set up on this server, so the ticket was not sent.";
      expect(json).toEqual({
        sent: false,
        reason,
        results: [
          { bookingId: "bk_107", sent: false, reason },
          { bookingId: "bk_109", sent: false, reason },
        ],
      });
    });
  });
});
