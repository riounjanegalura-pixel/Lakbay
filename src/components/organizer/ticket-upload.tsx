"use client";

import { useState, type FormEvent } from "react";
import { repo, ticketRefusal, SELF_SENT_TICKET, type Booking, type DbState } from "@/lib/db/repo";
import { formatDate } from "@/lib/format";
import { TICKET_ACCEPT, safeFileName, ticketFileProblem } from "@/lib/ticket-file";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Field, Input } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { Notice } from "@/components/ui/surface";
import { errorText } from "./kit";

const day = (iso: string) => formatDate(iso, { month: "short", day: "numeric", year: "numeric" });

/**
 * The transport ticket (flight, bus, ferry) the organizer booked outside Lakbay. Lakbay emails the file to the
 * person who booked and keeps only the record. Not the Lakbay e-ticket.
 */
export function TicketUpload({ db, booking, organizerId, organizerEmail }: { db: DbState; booking: Booking; organizerId: string; organizerEmail: string }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const refusal = ticketRefusal(db, booking.id, organizerId);
  const t = booking.ticket;
  // Cancelled or never confirmed: nothing to say about a ticket.
  if (!t && booking.status !== "confirmed" && booking.status !== "completed") return null;

  const run = (fn: () => void, message: string) => {
    setError(null);
    try {
      fn();
      setDone(message);
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <div className="mt-3 border-t border-line pt-3">
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <Icon name="ticket" size={16} className="text-ink-3" />
        <span className="font-semibold text-ink">Transport ticket</span>
        {t ? (
          <>
            <span className="text-ink-2">
              {t.fileName === SELF_SENT_TICKET ? "Sent by you" : "Sent"} {day(t.sentAt)}
            </span>
            {t.claimedAt ? (
              <Chip tone="ok" icon="check">
                Claimed
              </Chip>
            ) : null}
          </>
        ) : refusal ? (
          <span className="text-ink-3">{refusal}</span>
        ) : (
          <span className="text-ink-3">Not sent yet</span>
        )}
      </p>
      {t && t.fileName !== SELF_SENT_TICKET ? <p className="mt-0.5 text-sm text-ink-3 [overflow-wrap:anywhere]">{t.fileName}</p> : null}
      {error ? (
        <div role="alert" className="mt-2">
          <Notice tone="danger" icon="alert" title="Not saved">
            {error}
          </Notice>
        </div>
      ) : null}
      {done ? (
        <p role="status" className="mt-2 text-sm text-ok">
          {done}
        </p>
      ) : null}
      {!refusal ? (
        <div className="mt-2 flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => setOpen(true)} aria-haspopup="dialog">
            <Icon name="upload" size={16} />
            {t ? "Send again" : "Upload ticket"}
          </Button>
          {t && !t.claimedAt ? (
            <Button variant="quiet" size="sm" onClick={() => run(() => repo.markTicketClaimed({ bookingId: booking.id, organizerId }), "Marked claimed.")}>
              <Icon name="check" size={16} />
              Mark claimed
            </Button>
          ) : null}
          {!t ? (
            <Button
              variant="quiet"
              size="sm"
              onClick={() => run(() => repo.markTicketSent({ bookingId: booking.id, organizerId, fileName: SELF_SENT_TICKET }), "Recorded as sent by you.")}
            >
              I sent it myself
            </Button>
          ) : null}
        </div>
      ) : null}
      <Sheet open={open} onClose={() => setOpen(false)} title={t ? "Send the ticket again" : "Upload ticket"} description={`${booking.travelerNames[0]} · ${booking.id}`} dismiss="closerequest">
        {open ? (
          <TicketForm
            bookingId={booking.id}
            organizerEmail={organizerEmail}
            onSent={(fileName) => {
              setOpen(false);
              run(() => repo.markTicketSent({ bookingId: booking.id, organizerId, fileName }), "Ticket emailed to the person who booked.");
            }}
            onCancel={() => setOpen(false)}
          />
        ) : null}
      </Sheet>
    </div>
  );
}

function TicketForm({ bookingId, organizerEmail, onSent, onCancel }: { bookingId: string; organizerEmail: string; onSent: (fileName: string) => void; onCancel: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [fileError, setFileError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const problem = file ? ticketFileProblem(file) : "Choose the ticket file.";
    if (problem || !file) {
      setFileError(problem);
      return;
    }
    if (!password) {
      setError("Enter your password.");
      return;
    }
    setBusy(true);
    try {
      const body = new FormData();
      body.set("bookingId", bookingId);
      body.set("email", organizerEmail);
      body.set("password", password);
      body.set("file", file);
      const res = await fetch("/api/ticket", { method: "POST", body });
      const json = (await res.json().catch(() => null)) as { sent?: boolean; reason?: string; error?: string } | null;
      if (json?.sent === true) onSent(safeFileName(file.name));
      else setError(json?.reason ?? json?.error ?? "The ticket could not be sent. Try again.");
    } catch {
      setError("The ticket could not be sent. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form noValidate onSubmit={submit} className="space-y-4">
      <p className="text-ink-2">Lakbay emails the file to the person who booked. The file is not kept in Lakbay.</p>
      <Field label="Ticket file" hint="PDF, JPG or PNG, up to 4 MB." error={fileError ?? undefined}>
        {(ids) => (
          <Input
            {...ids}
            type="file"
            accept={TICKET_ACCEPT}
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              setFile(f);
              setFileError(f ? ticketFileProblem(f) : null);
            }}
          />
        )}
      </Field>
      <Field label="Your password" hint={`For ${organizerEmail}. Asked each time a ticket is emailed.`}>
        {(ids) => <Input {...ids} type="password" autoComplete="current-password" value={password} disabled={busy} onChange={(e) => setPassword(e.target.value)} />}
      </Field>
      {error ? (
        <div role="alert">
          <Notice tone="danger" icon="alert" title="Not sent">
            {error}
          </Notice>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2 max-sm:flex-col">
        <Button type="submit" variant="primary" loading={busy}>
          {busy ? null : <Icon name="upload" size={18} />}
          Email the ticket
        </Button>
        <Button type="button" variant="quiet" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
