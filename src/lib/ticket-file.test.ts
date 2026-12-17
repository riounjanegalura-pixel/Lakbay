import { describe, expect, it } from "vitest";
import { TICKET_MAX_BYTES, safeFileName, ticketFileProblem, ticketBytesMatch } from "./ticket-file";

const file = (name: string, type: string, size = 1000) => ({ name, type, size });

describe("ticketFileProblem", () => {
  it("accepts a PDF, JPG or PNG up to 4 MB", () => {
    expect(ticketFileProblem(file("ferry.pdf", "application/pdf"))).toBeNull();
    expect(ticketFileProblem(file("Bus Ticket.JPG", "image/jpeg"))).toBeNull();
    expect(ticketFileProblem(file("boarding.jpeg", "image/jpeg"))).toBeNull();
    expect(ticketFileProblem(file("flight.png", "image/png", TICKET_MAX_BYTES))).toBeNull();
    expect(TICKET_MAX_BYTES).toBe(4 * 1024 * 1024);
  });

  it("refuses a file over 4 MB", () => {
    expect(ticketFileProblem(file("ferry.pdf", "application/pdf", TICKET_MAX_BYTES + 1))).toMatch(/4 MB/);
  });

  it("refuses an empty file", () => {
    expect(ticketFileProblem(file("ferry.pdf", "application/pdf", 0))).toMatch(/empty/);
  });

  it("refuses other kinds of file, checking both the type and the name", () => {
    expect(ticketFileProblem(file("ticket.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"))).toMatch(/PDF, JPG or PNG/);
    expect(ticketFileProblem(file("ticket.pdf", "text/html"))).toMatch(/PDF, JPG or PNG/);
    expect(ticketFileProblem(file("ticket.html", "application/pdf"))).toMatch(/PDF, JPG or PNG/);
    expect(ticketFileProblem(file("ticket.png", "image/jpeg"))).toMatch(/PDF, JPG or PNG/);
    expect(ticketFileProblem(file("ticket", "application/pdf"))).toMatch(/PDF, JPG or PNG/);
  });
});

describe("ticketBytesMatch", () => {
  const bytes = (...b: number[]) => new Uint8Array([...b, 0, 0, 0, 0]);
  it("checks that the content starts like the kind of file its name says", () => {
    expect(ticketBytesMatch("a.pdf", bytes(0x25, 0x50, 0x44, 0x46, 0x2d))).toBe(true);
    expect(ticketBytesMatch("a.jpg", bytes(0xff, 0xd8, 0xff, 0xe0))).toBe(true);
    expect(ticketBytesMatch("a.png", bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe(true);
    expect(ticketBytesMatch("a.pdf", bytes(0x3c, 0x68, 0x74, 0x6d))).toBe(false);
    expect(ticketBytesMatch("a.png", bytes(0x25, 0x50, 0x44, 0x46))).toBe(false);
  });
});

describe("safeFileName", () => {
  it("drops folders and odd characters but keeps the extension", () => {
    expect(safeFileName("C:\\Users\\me\\ferry ticket.pdf")).toBe("ferry ticket.pdf");
    expect(safeFileName("../../etc/passwd.png")).toBe("passwd.png");
    expect(safeFileName("bad\u0000<name>\r\n.jpg")).toBe("badname.jpg");
  });

  it("falls back to a plain name and keeps long names short", () => {
    expect(safeFileName("../.pdf")).toBe("ticket.pdf");
    expect(safeFileName("....")).toBe("ticket");
    const long = safeFileName(`${"a".repeat(300)}.pdf`);
    expect(long.length).toBeLessThanOrEqual(100);
    expect(long.endsWith(".pdf")).toBe(true);
  });
});
