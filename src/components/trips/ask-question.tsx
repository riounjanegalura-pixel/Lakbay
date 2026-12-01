"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { RuleError, currentUser, dmChannel, repo, threadMessages, useDb, type TripView } from "@/lib/db/repo";
import { Button, ButtonLink } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { Notice } from "@/components/ui/surface";
import { loginHref, notTravelerText } from "@/components/account/session";
import { threadHref } from "@/components/messages/messages-view";

/**
 * "Ask the organizer" on trip detail. Secondary, so "Request to join" stays
 * the screen's one orange action. Travelers only; everyone else is told why.
 */
export function AskQuestion({ trip }: { trip: TripView }) {
  const db = useDb();
  const [open, setOpen] = useState(false);
  const [round, setRound] = useState(0);
  if (!db) return null;
  const user = currentUser(db);
  const brand = trip.organizer.brand;
  const channel = user ? dmChannel(trip.pkg.id, user.id) : null;
  const existing = channel ? threadMessages(db, channel).length : 0;

  return (
    <section aria-labelledby="ask-h" className="rounded-lg border border-line bg-paper-2/60 p-4 sm:p-5">
      <h2 id="ask-h" className="text-xl font-bold">
        Questions before you book?
      </h2>
      <p className="mt-1 max-w-[60ch] text-ink-2">
        Ask {brand} about pickup, gear, rooms or anything else. Their answer arrives in Messages.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        {!user ? (
          <ButtonLink href={loginHref(`/trips/${trip.pkg.id}`)} variant="secondary">
            <Icon name="chat" size={18} />
            Sign in to ask
          </ButtonLink>
        ) : user.role !== "traveler" ? (
          <p className="text-sm text-ink-3">{notTravelerText(user)}</p>
        ) : (
          <>
            <Button
              variant="secondary"
              aria-haspopup="dialog"
              onClick={() => {
                setRound((r) => r + 1);
                setOpen(true);
              }}
            >
              <Icon name="chat" size={18} />
              Ask the organizer
            </Button>
            {existing > 0 && channel ? (
              <Link href={threadHref(channel)} className="inline-flex min-h-11 items-center font-semibold text-harbor">
                Open your conversation ({existing})
              </Link>
            ) : null}
          </>
        )}
      </div>
      {user && user.role === "traveler" && channel ? (
        <Sheet open={open} onClose={() => setOpen(false)} title={`Ask ${brand}`} description={trip.c.name} dismiss="closerequest">
          <AskForm key={round} open={open} channel={channel} userId={user.id} brand={brand} onClose={() => setOpen(false)} />
        </Sheet>
      ) : null}
    </section>
  );
}

function AskForm({ open, channel, userId, brand, onClose }: { open: boolean; channel: string; userId: string; brand: string; onClose: () => void }) {
  const [text, setText] = useState("");
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const doneRef = useRef<HTMLDivElement>(null);
  const empty = text.trim().length === 0;

  useEffect(() => {
    if (!open) return;
    const t = requestAnimationFrame(() => (sent ? doneRef.current : ref.current)?.focus());
    return () => cancelAnimationFrame(t);
  }, [open, sent]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (empty) return ref.current?.focus();
    try {
      repo.sendMessage({ channel, authorId: userId, text: text.trim() });
      setSent(true);
    } catch (err) {
      setError(err instanceof RuleError ? err.message : "Something went wrong. Try again.");
    }
  };

  if (sent)
    return (
      <div ref={doneRef} tabIndex={-1} className="space-y-4 focus:outline-none">
        <Notice tone="ok" icon="check" title="Question sent">
          {brand} has been notified. You&apos;ll get a notification when they answer.
        </Notice>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="quiet" onClick={onClose}>
            Close
          </Button>
          <ButtonLink href={threadHref(channel)} variant="primary" onClick={onClose}>
            Open the conversation
            <Icon name="arrow-right" size={18} />
          </ButtonLink>
        </div>
      </div>
    );

  return (
    <form noValidate onSubmit={submit} className="space-y-4">
      <Field label="Your question" hint={`${brand} sees your name with it. Up to 2,000 characters.`} error={tried && empty ? "Write your question first." : undefined}>
        {(ids) => (
          <Textarea
            {...ids}
            ref={ref}
            required
            rows={4}
            maxLength={2000}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setError(null);
            }}
          />
        )}
      </Field>
      {error ? (
        <div role="alert">
          <Notice tone="danger" icon="alert" title="Not sent">
            {error}
          </Notice>
        </div>
      ) : null}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="quiet" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant="primary">
          Send question
        </Button>
      </div>
    </form>
  );
}
