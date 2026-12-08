"use client";

import { usersForAdmin, type Role } from "@/lib/db/repo";
import { Chip } from "@/components/ui/chip";
import { type IconName } from "@/components/ui/icon";
import { PageHead, VerificationChip } from "@/components/organizer/kit";
import { AdminScreen, type AdminCtx } from "./admin-screen";

/**
 * Everyone on Lakbay. One semantic table (Chrome responsive-table guide):
 * from a 36rem container (768px screens with the rail) it is a table with a
 * sticky header; narrower, each row becomes a card whose cells carry their
 * column name, so the header relationship survives on phones. A card leaves out
 * the cells that cannot apply to that role (data-na).
 */
export function AdminUsers() {
  return <AdminScreen title="Users">{(ctx) => <Users ctx={ctx} />}</AdminScreen>;
}

const ROLE: Record<Role, { label: string; icon: IconName; order: number }> = {
  traveler: { label: "Traveler", icon: "user", order: 0 },
  organizer: { label: "Organizer", icon: "package", order: 1 },
  admin: { label: "Admin", icon: "shield", order: 2 },
};

function Users({ ctx }: { ctx: AdminCtx }) {
  const rows = [...usersForAdmin(ctx.db)].sort((a, b) => ROLE[a.user.role].order - ROLE[b.user.role].order || a.user.name.localeCompare(b.user.name));
  const counts = { traveler: 0, organizer: 0, admin: 0 } as Record<Role, number>;
  for (const r of rows) counts[r.user.role] += 1;

  return (
    <>
      <PageHead title="Users">
        <span className="font-mono tabular">{rows.length}</span> accounts: <span className="font-mono tabular">{counts.traveler}</span> travelers,{" "}
        <span className="font-mono tabular">{counts.organizer}</span> organizers, <span className="font-mono tabular">{counts.admin}</span>{" "}
        {counts.admin === 1 ? "admin" : "admins"}.
      </PageHead>

      <div className="utable-wrap" role="region" aria-labelledby="users-cap" tabIndex={0}>
        <table className="utable">
          <caption id="users-cap" className="sr-only">
            All users with email, role, organizer verification and counts
          </caption>
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Role</th>
              <th scope="col">Verification</th>
              <th scope="col" className="num">
                Bookings
              </th>
              <th scope="col" className="num">
                Packages
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const role = ROLE[r.user.role];
              return (
                <tr key={r.user.id}>
                  <th scope="row">
                    <span className="block">{r.user.name}</span>
                    {r.organizer ? <span className="block text-sm font-normal text-ink-2">{r.organizer.brand}</span> : null}
                    <span className="block text-sm font-normal text-ink-2 [overflow-wrap:anywhere]">{r.user.email || "No email"}</span>
                  </th>
                  <td data-label="Role" className="chip-cell">
                    <Chip tone={r.user.role === "admin" ? "info" : "neutral"} icon={role.icon}>
                      {role.label}
                    </Chip>
                  </td>
                  <td data-label="Verification" data-na={r.organizer ? undefined : true}>
                    {r.organizer ? (
                      <span className="flex flex-wrap gap-1.5">
                        <VerificationChip status={r.organizer.verification} />
                        {r.organizer.suspended ? (
                          <Chip tone="danger" icon="ban">
                            Suspended
                          </Chip>
                        ) : null}
                      </span>
                    ) : (
                      <span className="text-ink-3">
                        —<span className="sr-only">not an organizer</span>
                      </span>
                    )}
                  </td>
                  <td data-label="Bookings" className="num font-mono tabular" data-na={r.user.role !== "traveler" && r.bookings === 0 ? true : undefined}>
                    {r.bookings}
                  </td>
                  <td data-label="Packages" className="num font-mono tabular" data-na={r.organizer ? undefined : true}>
                    {r.packages}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
