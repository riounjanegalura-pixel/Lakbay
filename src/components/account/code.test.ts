import { describe, expect, it } from "vitest";
import { cleanCode, codeError, verifyCode } from "./code";

describe("sign-in code", () => {
  it("keeps only digits, at most six", () => {
    expect(cleanCode("12 34-56")).toBe("123456");
    expect(cleanCode("1234567890")).toBe("123456");
    expect(cleanCode("abc")).toBe("");
  });

  it("asks for six digits", () => {
    expect(codeError("")).toMatch(/6-digit/);
    expect(codeError("12345")).toMatch(/6-digit/);
    expect(codeError("123456")).toBeNull();
    expect(codeError("123 456")).toBeNull();
  });

  it("demo: any six digits pass", () => {
    expect(verifyCode("ana@example.test", "000000")).toBe(true);
    expect(verifyCode("ana@example.test", "1234")).toBe(false);
  });
});
