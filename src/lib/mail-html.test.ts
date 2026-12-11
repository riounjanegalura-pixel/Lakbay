import { describe, expect, it } from "vitest";
import { codeMail, isLocalPath, noticeMail } from "./mail-html";

describe("codeMail", () => {
  const m = codeMail("Ana", "481276");
  it("groups the code 3+3 in the subject and holds it in html and text", () => {
    expect(m.subject).toBe("481 276 is your Lakbay code");
    expect(m.html).toContain("481");
    expect(m.html).toContain("276");
    expect(m.html).toContain("max-width:480px");
    expect(m.text).toContain("481276");
    expect(m.text).toContain("10 minutes");
  });
  it("is email safe", () => {
    expect(m.html).not.toMatch(/<script/i);
    expect(m.html).not.toContain("oklch(");
    expect(m.html).not.toContain("var(--");
    expect(m.html.length).toBeLessThan(100_000);
  });
  it("escapes the name", () => {
    const x = codeMail("<b>Ana</b>", "123456");
    expect(x.html).not.toContain("<b>Ana");
    expect(x.html).toContain("&lt;b&gt;Ana");
  });
  it("works without a name", () => {
    expect(codeMail(null, "123456").html).toContain("123");
  });
});

describe("noticeMail", () => {
  const input = { name: "Ana", title: "Booking confirmed", body: "You are going.", url: "https://lakbay.ph/bookings/1?a=1&b=2" };
  it("links to the url and shows the title", () => {
    const m = noticeMail(input);
    expect(m.subject).toBe("Lakbay: Booking confirmed");
    expect(m.html).toContain('href="https://lakbay.ph/bookings/1?a=1&amp;b=2"');
    expect(m.html).toContain("Booking confirmed");
    expect(m.text).toContain(input.url);
    expect(m.html.length).toBeLessThan(100_000);
    expect(m.html).not.toMatch(/<script/i);
    expect(m.html).not.toContain("oklch(");
  });
  it("escapes body and name, and renders rows", () => {
    const m = noticeMail({ ...input, name: "<b>A</b>", body: "<b>hi</b>", rows: [["Paid", "P1,000 <x>"]] });
    expect(m.html).not.toContain("<b>");
    expect(m.html).toContain("&lt;b&gt;hi");
    expect(m.html).toContain("Paid");
    expect(m.html).toContain("P1,000 &lt;x&gt;");
  });
  it("says Open Lakbay by default and uses a given button label", () => {
    expect(noticeMail(input).html).toContain(">Open Lakbay</a>");
    expect(noticeMail(input).html).not.toContain("View your booking");
    expect(noticeMail({ ...input, cta: "View your booking" }).html).toContain(">View your booking</a>");
  });
  it("escapes an injected title", () => {
    const m = noticeMail({ ...input, title: '<img src=x onerror=alert(1)>"' });
    expect(m.html).not.toContain("<img");
    expect(m.html).toContain("&lt;img src=x");
  });
});

describe("isLocalPath", () => {
  it("accepts a single-slash path only", () => {
    expect(isLocalPath("/bookings/1")).toBe(true);
    for (const bad of ["//evil.example", "/\\evil.example", "https://evil.example", "bookings/1", "", undefined, null, 5]) expect(isLocalPath(bad)).toBe(false);
  });
});
