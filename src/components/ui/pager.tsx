import { Button } from "./button";

/** Page controls, only when there is more than one page. */
export function Pager({ page, pages, total, pageSize, noun, onPage }: { page: number; pages: number; total: number; pageSize: number; noun: string; onPage: (n: number) => void }) {
  if (pages <= 1) return null;
  return (
    <nav aria-label={`${noun} pages`} className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-ink-3" aria-live="polite">
        {(page - 1) * pageSize + 1} to {Math.min(page * pageSize, total)} of {total.toLocaleString("en-PH")} {noun}
      </p>
      <div className="flex items-center gap-2">
        <Button variant="secondary" disabled={page === 1} onClick={() => onPage(page - 1)}>
          Previous
        </Button>
        <span className="font-mono text-sm tabular text-ink-2">
          {page} / {pages}
        </span>
        <Button variant="secondary" disabled={page === pages} onClick={() => onPage(page + 1)}>
          Next
        </Button>
      </div>
    </nav>
  );
}
