import type { DbState, User } from "./db/types";
import { passwordMatches } from "./password";

/**
 * The organizer account behind a ticket upload, or null. Unknown email and wrong password look the same to the caller.
 * This stops casual misuse only: the shared record and its password hashes are readable with the public key,
 * so real protection needs server-side sign-in.
 */
export async function ticketOrganizer(users: User[], email: string, password: string): Promise<User | null> {
  const wanted = email.trim().toLowerCase();
  const user = users.find((u) => u.role === "organizer" && u.email.trim().toLowerCase() === wanted);
  const ok = await passwordMatches(password, user?.salt, user?.passwordHash);
  return user && ok ? user : null;
}

/** The person who made the booking, read from the record. The ticket only ever goes to this address. */
export function ticketRecipient(s: Pick<DbState, "bookings" | "users">, bookingId: string): User | null {
  const b = s.bookings.find((x) => x.id === bookingId);
  return (b && s.users.find((u) => u.id === b.travelerId)) || null;
}
