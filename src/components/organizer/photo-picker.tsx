"use client";

import { useRef, useState } from "react";
import { MAX_PHOTOS, makeCover, savePhoto } from "@/lib/photos";
import { Button } from "@/components/ui/button";
import { cx } from "@/components/ui/cx";

/** The trip's photos: add several at once, the first is the cover, pick another with "Make cover". */
export function PhotoPicker({ photos, onChange, readOnly }: { photos: string[]; onChange: (next: string[]) => void; readOnly?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const room = MAX_PHOTOS - photos.length;

  async function add(files: FileList | null) {
    if (!files || files.length === 0) return;
    setError(null);
    setBusy(true);
    const added: string[] = [];
    const problems: string[] = [];
    for (const f of Array.from(files).slice(0, room)) {
      try {
        added.push(await savePhoto(f));
      } catch (e) {
        problems.push(e instanceof Error ? e.message : "A photo could not be added.");
      }
    }
    if (files.length > room) problems.push(`Only ${MAX_PHOTOS} photos fit. The extra ones were skipped.`);
    if (added.length) onChange([...photos, ...added]);
    setError(problems.length ? problems.join(" ") : null);
    setBusy(false);
    if (input.current) input.current.value = "";
  }

  return (
    <div className="space-y-3">
      {photos.length ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {photos.map((src, i) => (
            <li key={src.slice(-40) + i} className="min-w-0 space-y-2">
              <div className="relative aspect-[3/2] overflow-hidden rounded-md border border-line bg-paper-2">
                {/* eslint-disable-next-line @next/next/no-img-element -- a data URL the organizer just chose */}
                <img src={src} alt={`Trip photo ${i + 1}`} width={300} height={200} className="size-full object-cover" />
                {i === 0 ? <span className="absolute left-1.5 top-1.5 rounded-sm bg-ink px-1.5 py-0.5 text-xs font-semibold text-card">Cover</span> : null}
              </div>
              {readOnly ? null : (
                <div className="flex flex-wrap gap-2">
                  {i > 0 ? (
                    <Button size="sm" variant="secondary" onClick={() => onChange(makeCover(photos, i))}>
                      Make cover
                    </Button>
                  ) : null}
                  <Button size="sm" variant="quiet" onClick={() => onChange(photos.filter((_, j) => j !== i))}>
                    Remove
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-3">No photos yet. The trip card shows the place name until you add a cover.</p>
      )}
      {readOnly ? null : (
        <div>
          <input ref={input} id="f-photos" type="file" accept="image/*" multiple className="sr-only" onChange={(e) => void add(e.target.files)} disabled={busy || room <= 0} />
          <Button
            variant="secondary"
            className={cx(room <= 0 && "opacity-60")}
            disabled={busy || room <= 0}
            onClick={() => input.current?.click()}
          >
            {busy ? "Preparing photos" : room <= 0 ? "5 photos added" : photos.length ? "Add more photos" : "Add photos"}
          </Button>
          <p className="mt-1.5 text-sm text-ink-3">Up to {MAX_PHOTOS} photos. The first one is the cover. Each is shrunk to fit.</p>
        </div>
      )}
      <p role="status" className={cx("text-sm", error ? "text-danger" : "sr-only")}>
        {error ?? ""}
      </p>
    </div>
  );
}
