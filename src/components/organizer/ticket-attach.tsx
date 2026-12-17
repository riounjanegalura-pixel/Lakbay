"use client";

import { useRef, useState } from "react";
import type { PackageTicketFile } from "@/lib/db/repo";
import { PACKAGE_TICKET_MAX_BYTES, TICKET_ACCEPT, packageTicketProblem, readAsDataUrl, safeFileName } from "@/lib/ticket-file";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";

const kb = (n: number) => `${Math.max(1, Math.round(n / 1024))} KB`;

/** The ticket file attached to a package. Kept with the package, never sent until the organizer emails it. */
export function TicketAttach({ file, onChange, readOnly }: { file: PackageTicketFile | undefined; onChange: (next: PackageTicketFile | undefined) => void; readOnly?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  async function pick(f: File | undefined) {
    if (!f) return;
    setError(null);
    const problem = packageTicketProblem(f);
    if (problem) {
      setError(problem);
      if (input.current) input.current.value = "";
      return;
    }
    try {
      onChange({ name: safeFileName(f.name), type: f.type, size: f.size, data: await readAsDataUrl(f) });
    } catch (e) {
      setError(e instanceof Error ? e.message : "The file could not be read.");
    }
    if (input.current) input.current.value = "";
  }

  return (
    <div className="space-y-3">
      {file ? (
        <p className="flex flex-wrap items-center gap-2">
          <Icon name="ticket" size={18} className="text-ink-3" />
          <span className="font-semibold [overflow-wrap:anywhere]">{file.name}</span>
          <span className="text-sm text-ink-3">{kb(file.size)}</span>
          {readOnly ? null : (
            <Button type="button" variant="quiet" size="sm" onClick={() => onChange(undefined)}>
              Remove
            </Button>
          )}
        </p>
      ) : (
        <p className="text-ink-3">No ticket attached yet.</p>
      )}
      {readOnly ? null : (
        <input
          ref={input}
          type="file"
          aria-label={file ? "Replace the ticket file" : "Attach a ticket file"}
          accept={TICKET_ACCEPT}
          onChange={(e) => void pick(e.target.files?.[0])}
          className="block w-full text-sm file:mr-3 file:min-h-11 file:cursor-pointer file:rounded-md file:border file:border-line file:bg-card file:px-4 file:font-semibold"
        />
      )}
      <p className="text-sm text-ink-3">
        PDF, JPG or PNG, up to {kb(PACKAGE_TICKET_MAX_BYTES)}. The file is kept with the package in Lakbay&apos;s shared record, so attach a group ticket or voucher without personal details or a boarding code.
      </p>
      {error ? (
        <p role="alert" className="text-sm font-semibold text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
