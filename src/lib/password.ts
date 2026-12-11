/**
 * Demo-level password handling. A salted SHA-256 keeps plain passwords out of saved data, but it is
 * NOT production grade: there is no slow key stretching and everything lives in the browser.
 */

export const DEMO_PASSWORD = "lakbay-demo";
export const SEED_SALT = "lakbay-seed-salt";
/** hashPassword(DEMO_PASSWORD, SEED_SALT); a test proves it. */
export const SEED_HASH = "725a6c7a34588962dbb05a33b20812a3d541a9c2137d8c4fc02434e441b73d4b";

export const PASSWORD_RULE = "Use 8 or more characters with a letter and a number.";

export function passwordError(pw: string): string | null {
  return pw.length >= 8 && /[A-Za-z]/.test(pw) && /\d/.test(pw) ? null : PASSWORD_RULE;
}

export async function hashPassword(password: string, salt: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${salt}:${password}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function newSalt(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}
