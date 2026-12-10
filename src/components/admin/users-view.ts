import type { Role, UserRow } from "@/lib/db/repo";

export type RoleFilter = Role | "all";
export type UserSort = { key: "name" | "bookings" | "packages"; dir: "ascending" | "descending" } | null;

const ORDER: Record<Role, number> = { traveler: 0, organizer: 1, admin: 2 };
const byName = (a: UserRow, b: UserRow) => a.user.name.localeCompare(b.user.name);

export function filterUsers(rows: UserRow[], role: RoleFilter, query: string): UserRow[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter((r) => {
    if (role !== "all" && r.user.role !== role) return false;
    const text = `${r.user.name} ${r.user.email} ${r.organizer?.brand ?? ""}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

export function sortUsers(rows: UserRow[], sort: UserSort): UserRow[] {
  if (!sort) return [...rows].sort((a, b) => ORDER[a.user.role] - ORDER[b.user.role] || byName(a, b));
  const sign = sort.dir === "ascending" ? 1 : -1;
  const { key } = sort;
  return [...rows].sort((a, b) => (key === "name" ? sign * byName(a, b) : sign * (a[key] - b[key]) || byName(a, b)));
}

/** Whether there is anything behind "View". */
export function hasRecords(r: UserRow): boolean {
  return (r.user.role === "traveler" && r.bookings > 0) || (r.user.role === "organizer" && r.packages > 0);
}
