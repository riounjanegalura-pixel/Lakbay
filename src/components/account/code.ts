/** The 6-digit email code. The server sends and checks it; sample accounts have no inbox, so any 6 digits pass. */
export const CODE_LENGTH = 6;

/** Digits only, at most CODE_LENGTH: what the field keeps from typing or pasting. */
export function cleanCode(value: string): string {
  return value.replace(/\D/g, "").slice(0, CODE_LENGTH);
}

export function codeError(value: string): string | null {
  return cleanCode(value).length === CODE_LENGTH ? null : `Enter the ${CODE_LENGTH}-digit code from the email.`;
}

export type SentCode = { demo: true } | { token: string } | { error: string };

async function post<T>(url: string, body: object): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = (await res.json()) as T & { error?: string };
  if (!res.ok) throw new Error(json.error ?? "Something went wrong.");
  return json;
}

export async function sendCode(email: string): Promise<SentCode> {
  if (/\.test$/i.test(email)) return { demo: true };
  try {
    return await post<SentCode>("/api/code", { email });
  } catch (e) {
    return { error: e instanceof Error && e.message !== "Failed to fetch" ? e.message : "We could not send the email. Check your connection and try again." };
  }
}

export async function checkCode(email: string, code: string, token: string): Promise<"ok" | "wrong" | "expired"> {
  return (await post<{ result: "ok" | "wrong" | "expired" }>("/api/code/check", { email, code, token })).result;
}
