import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkCode, isSampleEmail, mailReady, makeCode, sendMail } from "./mail";

beforeEach(() => {
  vi.stubEnv("BREVO_API_KEY", "xkeysib-test");
  vi.stubEnv("MAIL_FROM_ADDRESS", "from@lakbay.ph");
});
afterEach(() => vi.unstubAllEnvs());

describe("email code", () => {
  it("accepts only the code that was sent, to the address it was sent to", () => {
    const { code, token } = makeCode("Ana@Gmail.com");
    const other = code === "000000" ? "000001" : "000000";
    expect(code).toMatch(/^\d{6}$/);
    expect(checkCode("ana@gmail.com", code, token)).toBe("ok");
    expect(checkCode("ana@gmail.com", other, token)).toBe("wrong");
    expect(checkCode("ben@gmail.com", code, token)).toBe("wrong");
  });

  it("expires after ten minutes", () => {
    const { code, token } = makeCode("ana@gmail.com", 0);
    expect(checkCode("ana@gmail.com", code, token, 9 * 60_000)).toBe("ok");
    expect(checkCode("ana@gmail.com", code, token, 11 * 60_000)).toBe("expired");
  });

  it("stops a code after five wrong tries", () => {
    const { code, token } = makeCode("cara@gmail.com");
    const other = code === "000000" ? "000001" : "000000";
    for (let i = 0; i < 5; i += 1) expect(checkCode("cara@gmail.com", other, token)).toBe("wrong");
    expect(checkCode("cara@gmail.com", code, token)).toBe("expired");
  });

  it("is off without the settings, and never mails a sample account", () => {
    expect(isSampleEmail("ana@example.test")).toBe(true);
    expect(isSampleEmail("ana@gmail.com")).toBe(false);
    vi.stubEnv("BREVO_API_KEY", " ");
    expect(mailReady()).toBe(false);
  });
});

describe("sendMail", () => {
  it("sends text and html together to Brevo", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    await sendMail({ to: "ana@gmail.com", subject: "s", text: "plain", html: "<p>rich</p>" });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toMatchObject({ to: [{ email: "ana@gmail.com" }], subject: "s", textContent: "plain", htmlContent: "<p>rich</p>" });
    expect(body).not.toHaveProperty("attachment");
    vi.unstubAllGlobals();
  });

  it("sends a file as a Brevo attachment, with a safe name", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    await sendMail({ to: "ana@gmail.com", subject: "s", text: "t", html: "<p>h</p>", attachment: { name: "../folder\\ferry.pdf", base64: "JVBERi0=" } });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.attachment).toEqual([{ name: "ferry.pdf", content: "JVBERi0=" }]);
    vi.unstubAllGlobals();
  });
});
