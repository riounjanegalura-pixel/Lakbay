"use client";

import { useSearchParams } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { organizerPackages, repo } from "@/lib/db/repo";
import { formatDateRange, formatDateTime } from "@/lib/format";
import { CountHeading } from "@/components/ui/count-heading";
import { Button, ButtonLink } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { EmptyState, Notice } from "@/components/ui/surface";
import { Pager } from "@/components/ui/pager";
import { usePaged } from "@/lib/list";
import { OrganizerScreen, PageHead, errorText, manilaToday, useFlash, type OrgCtx } from "./kit";

export function OrganizerAnnouncements() {
  return <OrganizerScreen title="Announcements">{(ctx) => <Announcements ctx={ctx} />}</OrganizerScreen>;
}

function Announcements({ ctx }: { ctx: OrgCtx }) {
  const search = useSearchParams();
  const today = manilaToday(ctx.now);
  const deps = organizerPackages(ctx.db, ctx.user.id)
    .filter((r) => r.pkg.status === "published" && r.pkg.content.endDate >= today)
    .sort((a, b) => a.pkg.content.startDate.localeCompare(b.pkg.content.startDate));
  const wanted = search.get("pkg");
  const [pkgId, setPkgId] = useState(deps.some((d) => d.pkg.id === wanted) ? (wanted as string) : (deps[0]?.pkg.id ?? ""));
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [touched, setTouched] = useState({ title: false, text: false });
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const flash = useFlash();

  const confirmedOn = (id: string) =>
    new Set(ctx.db.bookings.filter((b) => b.packageId === id && b.status === "confirmed").map((b) => b.travelerId)).size;
  // One notice per person who booked, not per joiner: say it that way.
  const recipients = pkgId ? confirmedOn(pkgId) : 0;
  const people = `${recipients} ${recipients === 1 ? "person" : "people"}`;
  const chosen = deps.find((d) => d.pkg.id === pkgId);
  const titleErr = (touched.title || tried) && !title.trim() ? "Add a short title." : undefined;
  const textErr = (touched.text || tried) && !text.trim() ? "Write the message." : undefined;
  const past = ctx.db.announcements.filter((a) => a.organizerId === ctx.user.id);
  const paged = usePaged(past, 6);
  const nameOf = (id: string) => ctx.db.packages.find((p) => p.id === id)?.content.name ?? "Removed trip";

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!title.trim()) return titleRef.current?.focus();
    if (!text.trim()) return textRef.current?.focus();
    try {
      repo.postAnnouncement({ packageId: pkgId, organizerId: ctx.user.id, title, text });
      // Focus moves to the message: on a phone the button is a screen below it.
      flash.show(
        <>
          Posted to {nameOf(pkgId)}. {recipients ? `${people} who booked ${recipients === 1 ? "was" : "were"} notified.` : "Nobody is confirmed yet, so nobody was notified."}
        </>,
      );
      setTitle("");
      setText("");
      setTouched({ title: false, text: false });
      setTried(false);
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <>
      <PageHead title="Announcements">Updates for one departure: meeting time changes, what to pack, weather. Confirmed joiners get a notification.</PageHead>
      {flash.node}

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
        <section aria-labelledby="new-h" className="rounded-lg border border-line bg-card p-4 shadow-paper sm:p-5">
          <h2 id="new-h" className="text-xl font-bold">
            New announcement
          </h2>
          {deps.length === 0 ? (
            <EmptyState
              as="h3"
              icon="megaphone"
              title="No published departures"
              className="mt-4"
              action={
                <ButtonLink href="/organizer/packages" variant="secondary">
                  Packages
                </ButtonLink>
              }
            >
              <p>Announcements go to the joiners of an upcoming published departure.</p>
            </EmptyState>
          ) : (
            <form noValidate onSubmit={submit} className="mt-4 space-y-5">
              <Field
                label="Departure"
                hint={`${chosen ? `${formatDateRange(chosen.pkg.content.startDate, chosen.pkg.content.endDate)}. ` : ""}${
                  recipients ? `Notifies ${people} with a confirmed booking.` : "Nobody has a confirmed booking yet."
                }`}
              >
                {(ids) => (
                  <Select {...ids} value={pkgId} onChange={(e) => setPkgId(e.target.value)}>
                    {deps.map((d) => (
                      <option key={d.pkg.id} value={d.pkg.id}>
                        {d.pkg.content.name} ({formatDateRange(d.pkg.content.startDate, d.pkg.content.endDate)})
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label="Title" error={titleErr}>
                {(ids) => (
                  <Input
                    {...ids}
                    ref={titleRef}
                    required
                    maxLength={80}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    onBlur={() => title && setTouched((t) => ({ ...t, title: true }))}
                  />
                )}
              </Field>
              <Field label="Message" error={textErr}>
                {(ids) => (
                  <Textarea
                    {...ids}
                    ref={textRef}
                    required
                    rows={5}
                    maxLength={1000}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    onBlur={() => text && setTouched((t) => ({ ...t, text: true }))}
                  />
                )}
              </Field>
              {error ? (
                <div role="alert">
                  <Notice tone="danger" icon="alert" title="Not posted">
                    {error}
                  </Notice>
                </div>
              ) : null}
              <Button type="submit" variant="primary" className="max-sm:w-full">
                <Icon name="megaphone" size={18} />
                {recipients ? `Post and notify ${people}` : "Post"}
              </Button>
            </form>
          )}
        </section>

        <section aria-labelledby="past-h">
          <CountHeading id="past-h" count={past.length} className="mb-3">
            Posted
          </CountHeading>
          {past.length === 0 ? (
            <p className="text-ink-3">Nothing posted yet.</p>
          ) : (
            <>
            <ol className="space-y-3">
              {paged.shown.map((a) => (
                <li key={a.id} className="rounded-lg border border-line bg-card p-4">
                  <p className="text-sm text-ink-3">
                    {nameOf(a.packageId)} · <span className="tabular">{formatDateTime(a.createdAt)}</span>
                  </p>
                  <h3 className="mt-1 text-lg font-bold [overflow-wrap:anywhere]">{a.title}</h3>
                  <p className="mt-1 whitespace-pre-line text-ink-2 [overflow-wrap:anywhere]">{a.text}</p>
                </li>
              ))}
            </ol>
            <Pager page={paged.page} pages={paged.pages} total={paged.total} pageSize={6} noun="announcements" onPage={paged.setPage} />
            </>
          )}
        </section>
      </div>
    </>
  );
}
