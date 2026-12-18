"use client";

import { useRef, useState, type FormEvent } from "react";
import { repo, type PackageTicketFile } from "@/lib/db/repo";
import { TICKET_ACCEPT, TICKET_MAX_BYTES, fileFromDataUrl, safeFileName, ticketFileProblem } from "@/lib/ticket-file";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { Notice } from "@/components/ui/surface";
import { errorText } from "./kit";
import { inBatches, mergeResults, peopleText, resultsFor, type SendResult } from "./ticket-select";

/**
 * The one place a transport ticket (flight, bus, ferry booked outside Lakbay) is sent from. Lakbay emails the file to
 * the people who booked and keeps only the record. Not the Lakbay e-ticket.
 */
export function TicketSend({
  bookingIds,
  organizerId,
  organizerEmail,
  attached,
  onSent,
  onFinished,
}: {
  /** The selected bookings, in list order. */
  bookingIds: string[];
  organizerId: string;
  organizerEmail: string;
  /** The ticket attached to the package: sent unless the organizer picks another file. */
  attached?: PackageTicketFile;
  /** Some bookings were emailed and recorded: drop them from the selection now, so a retry sends only the rest. */
  onSent: (results: SendResult[]) => void;
  /** The sheet closed: every result of this round, for the status line. */
  onFinished: (results: SendResult[]) => void;
}) {
  const [open, setOpen] = useState(false);
  // Held here, not in the form, so closing the sheet cannot lose track of a send that is still running.
  const [busy, setBusy] = useState(false);
  // Results from earlier batches of a round that then failed, so the status counts them once the organizer retries or closes.
  const earlier = useRef<SendResult[]>([]);
  const count = bookingIds.length;

  const close = () => {
    if (busy) return;
    setOpen(false);
    if (earlier.current.length) {
      onFinished(earlier.current);
      earlier.current = [];
    }
  };

  return (
    <>
      <Button variant="primary" size="sm" disabled={count === 0 || busy} onClick={() => setOpen(true)} aria-haspopup="dialog">
        <Icon name="upload" size={16} />
        {count > 0 ? `Send ticket (${count})` : "Send ticket"}
      </Button>
      <Sheet open={open} onClose={close} title="Send the ticket" description={`To ${peopleText(count)} who booked`} dismiss="closerequest" locked={busy}>
        {open ? (
          <TicketForm
            bookingIds={bookingIds}
            organizerId={organizerId}
            organizerEmail={organizerEmail}
            attached={attached}
            busy={busy}
            setBusy={setBusy}
            onProgress={(results) => {
              earlier.current = mergeResults(earlier.current, results);
              onSent(results);
            }}
            onDone={(results) => {
              const all = mergeResults(earlier.current, results);
              earlier.current = [];
              setOpen(false);
              onSent(results);
              onFinished(all);
            }}
            onCancel={close}
          />
        ) : null}
      </Sheet>
    </>
  );
}

/** Records the ticket on every booking that was emailed. A booking that cannot be recorded counts as not sent. */
function record(results: SendResult[], organizerId: string, fileName: string): SendResult[] {
  return results.map((r) => {
    if (!r.sent) return r;
    try {
      repo.markTicketSent({ bookingId: r.bookingId, organizerId, fileName });
      return r;
    } catch (err) {
      return { bookingId: r.bookingId, sent: false, reason: `Emailed, but not recorded: ${errorText(err)}` };
    }
  });
}

function selectionProblem(files: File[]) {
  if (!files.length) return "Choose the ticket file.";
  const invalid = files.map(ticketFileProblem).find(Boolean);
  if (invalid) return invalid;
  const total = files.reduce((sum, file) => sum + file.size, 0);
  return total > TICKET_MAX_BYTES ? "Choose up to 4 MB in total." : null;
}

function TicketForm({
  bookingIds,
  organizerId,
  organizerEmail,
  attached,
  busy,
  setBusy,
  onProgress,
  onDone,
  onCancel,
}: {
  bookingIds: string[];
  organizerId: string;
  organizerEmail: string;
  attached?: PackageTicketFile;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onProgress: (results: SendResult[]) => void;
  onDone: (results: SendResult[]) => void;
  onCancel: () => void;
}) {
  const [files, setFiles] = useState<File[]>([]);
  // The file attached to the package is used unless the organizer picks another one here.
  const [useAttached, setUseAttached] = useState(!!attached);
  const [password, setPassword] = useState("");
  const [fileError, setFileError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const n = bookingIds.length;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    let send = files;
    if (useAttached && attached) {
      try {
        send = [await fileFromDataUrl(attached.name, attached.type, attached.data)];
      } catch {
        setError("The attached ticket could not be read. Choose the file again.");
        setUseAttached(false);
        return;
      }
    }
    const problem = selectionProblem(send);
    if (problem) {
      setFileError(problem);
      return;
    }
    if (!password) {
      setError("Enter your password.");
      return;
    }
    if (n === 0) {
      setError("Choose who gets the ticket first.");
      return;
    }
    setBusy(true);
    const fileName = send.map((f) => safeFileName(f.name)).join(", ");
    const done: SendResult[] = [];
    try {
      // The server takes up to 25 bookings per request, so a long list goes in several, one after another.
      const batches = inBatches(bookingIds);
      for (const [i, batch] of batches.entries()) {
        let results: SendResult[];
        try {
          const body = new FormData();
          for (const id of batch) body.append("bookingId", id);
          body.set("email", organizerEmail);
          body.set("password", password);
          for (const file of send) body.append("file", file);
          const res = await fetch("/api/ticket", { method: "POST", body });
          const json = (await res.json().catch(() => null)) as { sent?: boolean; reason?: string; error?: string; results?: SendResult[] } | null;
          if (!res.ok || !Array.isArray(json?.results)) {
            throw new BatchError(json?.error ?? json?.reason ?? "The ticket could not be sent. Try again.");
          }
          results = resultsFor(batch, json.results);
        } catch (err) {
          throw err instanceof BatchError ? err : new BatchError("The ticket could not be sent. Check your connection and try again.");
        }
        const recorded = record(results, organizerId, fileName);
        done.push(...recorded);
        // A later batch may still fail: take these off the selection now so a retry sends only the rest.
        if (i < batches.length - 1) onProgress(recorded);
        else onDone(recorded);
      }
    } catch (err) {
      const msg = err instanceof BatchError ? err.message : "The ticket could not be sent. Try again.";
      const got = done.filter((r) => r.sent).length;
      setError(got ? `${msg} ${peopleText(got)} already got the ticket. Try again to send the rest.` : msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form noValidate aria-busy={busy} onSubmit={submit} className="space-y-4">
      <p className="text-ink-2">
        {n === 1 ? "All selected tickets will go to the person who booked in one email." : `All ${n} bookers will receive the same file. For individual tickets, select one booking at a time.`}
      </p>
      {useAttached && attached ? (
        <p className="flex flex-wrap items-center gap-2 rounded-md bg-harbor-wash px-3 py-2.5 text-harbor-ink">
          <Icon name="ticket" size={18} />
          <span className="font-semibold [overflow-wrap:anywhere]">{attached.name}</span>
          <span className="text-sm">from the package</span>
          <Button type="button" variant="quiet" size="sm" onClick={() => setUseAttached(false)} disabled={busy}>
            Choose a different file
          </Button>
        </p>
      ) : (
      files.length ? (
        <div className="space-y-2">
          {files.map((f, i) => <p key={i} className="font-semibold [overflow-wrap:anywhere]">{f.name}</p>)}
          {fileError && <p role="alert">{fileError}</p>}
          <button type="button" disabled={busy} className="text-harbor underline" onClick={() => { setFiles([]); setFileError(null); }}>Change selection</button>
        </div>
      ) : (
      <Field label={n === 1 ? "Ticket files" : "Ticket file"} hint="PDF, JPG or PNG, up to 4 MB total." error={fileError ?? undefined}>
        {(ids) => (
          <Input
            {...ids}
            type="file"
            multiple={n === 1}
            accept={TICKET_ACCEPT}
            disabled={busy}
            onChange={(e) => {
              const selected = Array.from(e.target.files ?? []);
              setFiles(selected);
              setFileError(selected.length ? selectionProblem(selected) : null);
            }}
          />
        )}
      </Field>
      ))}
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
          {files.length > 1 ? "Email the tickets" : "Email the ticket"}
        </Button>
        <Button type="button" variant="quiet" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

class BatchError extends Error {}
