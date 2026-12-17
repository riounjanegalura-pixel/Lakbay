"use client";

import { useState } from "react";
import { repo, userRecordsForAdmin, usersForAdmin, type Role, type UserRow } from "@/lib/db/repo";
import { initials } from "@/components/account/session";
import { PACKAGE_STATUS, PageHead, ReasonDialog, VerificationChip, useFlash } from "@/components/organizer/kit";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/shadcn/table";
import { Chip, StatusChip } from "@/components/ui/chip";
import { cx } from "@/components/ui/cx";
import { Input } from "@/components/ui/field";
import { Icon, type IconName } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { Pager } from "@/components/ui/pager";
import { usePaged } from "@/lib/list";
import { AdminScreen, type AdminCtx } from "./admin-screen";
import { filterUsers, hasRecords, sortUsers, type RoleFilter, type UserSort } from "./users-view";

/**
 * Everyone on Lakbay. One semantic table (Chrome responsive-table guide):
 * from a 40rem container it is a table with a sticky header; narrower, each row
 * becomes a card whose cells carry their column name, so the header relationship
 * survives on phones. A card leaves out the cells that cannot apply to that role
 * (data-na).
 */
export function AdminUsers() {
  return <AdminScreen title="Users">{(ctx) => <Users ctx={ctx} />}</AdminScreen>;
}

const ROLE: Record<Role, { label: string; icon: IconName }> = {
  traveler: { label: "Traveler", icon: "user" },
  organizer: { label: "Organizer", icon: "package" },
  admin: { label: "Admin", icon: "shield" },
};

const TABS: [RoleFilter, string][] = [
  ["all", "All"],
  ["traveler", "Travelers"],
  ["organizer", "Organizers"],
  ["admin", "Admins"],
];

function Users({ ctx }: { ctx: AdminCtx }) {
  const [role, setRole] = useState<RoleFilter>("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<UserSort>(null);
  const [view, setView] = useState<{ row: UserRow; open: boolean } | null>(null);
  const [suspending, setSuspending] = useState<UserRow | null>(null);
  const flash = useFlash();
  const all = usersForAdmin(ctx.db);
  const rows = sortUsers(filterUsers(all, role, query), sort);
  const paged = usePaged(rows, 10);

  const sortable = (key: NonNullable<UserSort>["key"], label: string, className?: string) => {
    const dir = sort?.key === key ? sort.dir : undefined;
    return (
      <TableHead scope="col" className={className} aria-sort={dir}>
        <button type="button" onClick={() => setSort({ key, dir: dir === "ascending" ? "descending" : "ascending" })}>
          {label}
          <span aria-hidden="true">{dir === "ascending" ? "↑" : dir === "descending" ? "↓" : "↕"}</span>
        </button>
      </TableHead>
    );
  };

  return (
    <>
      <PageHead title="Users">Everyone with a Lakbay account.</PageHead>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Filter by role" className="grid w-full grid-cols-2 gap-1 rounded-lg bg-paper-2 p-1 sm:flex sm:w-auto">
          {TABS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={role === id}
              onClick={() => setRole(id)}
              className="min-h-(--target-size) cursor-pointer rounded-sm px-3 py-1.5 text-sm font-semibold text-ink-2 aria-pressed:bg-card aria-pressed:text-harbor-ink aria-pressed:shadow-paper"
            >
              {label} <span className="font-mono tabular">{id === "all" ? all.length : all.filter((r) => r.user.role === id).length}</span>
            </button>
          ))}
        </div>
        <Input
          type="search"
          aria-label="Search accounts"
          placeholder="Name, email or business"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="w-full sm:w-72"
        />
      </div>

      <div className="utable-wrap" role="region" aria-labelledby="users-cap">
        <Table className="utable">
          <TableCaption id="users-cap" className="sr-only">
            Users with email, role, organizer verification and counts
          </TableCaption>
          <TableHeader>
            <TableRow>
              {sortable("name", "Name")}
              <TableHead scope="col">Role</TableHead>
              <TableHead scope="col">Verification</TableHead>
              {sortable("bookings", "Bookings", "num")}
              {sortable("packages", "Packages", "num")}
              <TableHead scope="col" className="num">
                Action
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {paged.shown.map((r) => (
              <TableRow key={r.user.id}>
                <TableHead scope="row">
                  <span className="flex items-center gap-3">
                    <Initials name={r.user.name} />
                    <span className="min-w-0">
                      <span className="block">{r.user.name}</span>
                      {r.organizer ? <span className="block text-sm font-normal text-ink-2">{r.organizer.brand}</span> : null}
                      <span className="block text-sm font-normal text-ink-2 [overflow-wrap:anywhere]">{r.user.email || "No email"}</span>
                    </span>
                  </span>
                </TableHead>
                <TableCell data-label="Role" className="chip-cell">
                  <Chip tone={r.user.role === "admin" ? "info" : "neutral"} icon={ROLE[r.user.role].icon}>
                    {ROLE[r.user.role].label}
                  </Chip>
                </TableCell>
                <TableCell data-label="Verification" data-na={r.organizer || r.user.role === "traveler" ? undefined : true}>
                  {r.organizer ? (
                    <span className="flex flex-wrap gap-1.5">
                      <VerificationChip status={r.organizer.verification} />
                      {r.organizer.suspended ? (
                        <Chip tone="danger" icon="ban">
                          Suspended
                        </Chip>
                      ) : null}
                    </span>
                  ) : r.user.role === "traveler" ? (
                    r.user.suspended ? (
                      <Chip tone="danger" icon="ban">
                        Suspended
                      </Chip>
                    ) : (
                      <span className="text-ink-3">
                        —<span className="sr-only">not suspended</span>
                      </span>
                    )
                  ) : (
                    <span className="text-ink-3">
                      —<span className="sr-only">not an organizer</span>
                    </span>
                  )}
                </TableCell>
                <TableCell data-label="Bookings" className="num font-mono tabular" data-na={r.user.role !== "traveler" && r.bookings === 0 ? true : undefined}>
                  {r.bookings}
                </TableCell>
                <TableCell data-label="Packages" className="num font-mono tabular" data-na={r.organizer ? undefined : true}>
                  {r.packages}
                </TableCell>
                <TableCell className="num act" data-na={hasRecords(r) || r.user.role === "traveler" ? undefined : true}>
                  {r.user.role === "traveler" ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm mr-2 size-11 p-0"
                      aria-haspopup="dialog"
                      aria-label={`${r.user.suspended ? "Lift suspension" : "Suspend"} ${r.user.name}`}
                      title={`${r.user.suspended ? "Lift suspension" : "Suspend"} ${r.user.name}`}
                      onClick={() => setSuspending(r)}
                    >
                      <Icon name={r.user.suspended ? "rotate" : "ban"} size={20} />
                    </button>
                  ) : null}
                  {hasRecords(r) ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm size-11 p-0"
                      aria-haspopup="dialog"
                      aria-label={`View ${r.user.name}`}
                      title={`View ${r.user.name}`}
                      onClick={() => setView({ row: r, open: true })}
                    >
                      <Icon name="eye" size={20} />
                    </button>
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
            {rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} data-empty="">
                  No accounts match your search.
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
        <Pager page={paged.page} pages={paged.pages} total={paged.total} pageSize={10} noun="accounts" onPage={paged.setPage} />
      </div>
      <p role="status" className="mt-3 text-sm text-ink-3">
        Showing <span className="font-mono tabular">{rows.length}</span> of <span className="font-mono tabular">{all.length}</span> accounts
      </p>

      <ReasonDialog
        open={suspending !== null}
        onClose={() => setSuspending(null)}
        title={suspending?.user.suspended ? "Lift the suspension" : "Suspend this traveler"}
        description={suspending ? `${suspending.user.name} · ${suspending.user.email}` : undefined}
        label="Reason"
        hint="Required. The traveler receives it."
        missingMessage="Write the reason."
        confirmLabel={suspending?.user.suspended ? "Lift suspension" : "Suspend"}
        confirmIcon={suspending?.user.suspended ? "rotate" : "ban"}
        onConfirm={(reason) => {
          if (!suspending) return;
          const r = suspending;
          const suspended = !r.user.suspended;
          repo.setTravelerSuspended({ adminId: ctx.user.id, travelerId: r.user.id, suspended, reason });
          setSuspending(null);
          flash.show(<>{r.user.name} {suspended ? "is suspended" : "can book again"}. They were notified.</>);
        }}
      >
        <p>{suspending?.user.suspended ? "They can make new bookings again." : "While suspended, they can't make new bookings. Their current bookings stay."}</p>
      </ReasonDialog>

      {view ? <Records ctx={ctx} row={view.row} open={view.open} onClose={() => setView({ ...view, open: false })} /> : null}
    </>
  );
}

function Initials({ name, className }: { name: string; className?: string }) {
  return (
    <span aria-hidden="true" className={cx("grid size-9 shrink-0 place-items-center rounded-lg bg-harbor-wash text-sm font-bold text-harbor-ink", className)}>
      {initials(name)}
    </span>
  );
}

/** Read-only: what sits behind one account. */
function Records({ ctx, row, open, onClose }: { ctx: AdminCtx; row: UserRow; open: boolean; onClose: () => void }) {
  const records = userRecordsForAdmin(ctx.db, row.user.id);
  if (!records) return null;
  const groups =
    records.kind === "bookings"
      ? [
          { title: "Active bookings", rows: records.active },
          { title: "Past or expired", rows: records.rest },
        ].map((g) => ({
          title: g.title,
          rows: g.rows.map((x) => ({ ...x, chip: <StatusChip kind="booking" status={x.status} /> })),
        }))
      : [
          { title: "Active packages", rows: records.active },
          { title: "Not published", rows: records.rest },
        ].map((g) => ({
          title: g.title,
          rows: g.rows.map((x) => {
            const m = PACKAGE_STATUS[x.status];
            return {
              ...x,
              chip: (
                <Chip tone={m.tone} icon={m.icon}>
                  {m.label}
                </Chip>
              ),
            };
          }),
        }));

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={
        <span className="flex items-center gap-3">
          <Initials name={row.user.name} className="size-11" />
          <span className="min-w-0 [overflow-wrap:anywhere]">{row.user.name}</span>
        </span>
      }
      description={
        <span className="[overflow-wrap:anywhere]">
          <Icon name={ROLE[row.user.role].icon} size={15} className="mr-1 inline align-[-0.125em]" />
          {ROLE[row.user.role].label}, {row.user.email || "No email"}
        </span>
      }
    >
      {groups.map((g) =>
        g.rows.length === 0 ? null : (
          <section key={g.title} className="mb-4 last:mb-0">
            <h3 className="text-sm font-semibold text-ink-3">
              {g.title} (<span className="font-mono tabular">{g.rows.length}</span>)
            </h3>
            <ul className="divide-y divide-line">
              {g.rows.map((x) => (
                <li key={x.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5">
                  <span className="min-w-0 font-semibold [overflow-wrap:anywhere]">{x.name}</span>
                  {x.chip}
                </li>
              ))}
            </ul>
          </section>
        ),
      )}
    </Sheet>
  );
}
