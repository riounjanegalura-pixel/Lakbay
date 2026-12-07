/**
 * The 6-digit sign-in code. FRONT-END DEMO: there is no email and no stored code, so any 6 digits pass.
 * When Brevo is wired in, `verifyCode` becomes a call to the server that checks the code it sent.
 */
export const CODE_LENGTH = 6;

/** Digits only, at most CODE_LENGTH: what the field keeps from typing or pasting. */
export function cleanCode(value: string): string {
  return value.replace(/\D/g, "").slice(0, CODE_LENGTH);
}

export function codeError(value: string): string | null {
  return cleanCode(value).length === CODE_LENGTH ? null : `Enter the ${CODE_LENGTH}-digit code from the email.`;
}

/** DEMO: any 6 digits are accepted. Replace with the real check later. */
export function verifyCode(_email: string, code: string): boolean {
  return codeError(code) === null;
}
