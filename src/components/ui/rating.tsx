import type { Review } from "@/lib/db/repo";
import { formatDate } from "@/lib/format";
import { cx } from "./cx";
import { Icon } from "./icon";

export const RATING_WORDS = ["Poor", "Fair", "Good", "Very good", "Excellent"] as const;

/** Five stars as a picture only. The words beside it carry the rating. */
export function Stars({ value, size = 16, className }: { value: number; size?: number; className?: string }) {
  return (
    <span aria-hidden="true" className={cx("inline-flex gap-0.5 text-harbor", className)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Icon key={n} name="star" size={size} fill={n <= Math.round(value) ? "currentColor" : "none"} />
      ))}
    </span>
  );
}

/** "4 of 5 · Very good" with stars. */
export function RatingText({ rating, className }: { rating: number; className?: string }) {
  return (
    <span className={cx("inline-flex flex-wrap items-center gap-x-2 gap-y-0.5", className)}>
      <Stars value={rating} />
      <span className="text-sm">
        <span className="font-mono font-semibold tabular">{rating} of 5</span>
        <span className="text-ink-2"> · {RATING_WORDS[rating - 1]}</span>
      </span>
    </span>
  );
}

/**
 * Rating 1 to 5 as a native radio group (Chrome rating guide, without the
 * stars-only trap): each value is a labelled choice with its number and its
 * word, arrow keys move between them, and the chosen one is marked by a
 * thicker harbor border, a check and bold text, not color alone.
 */
export function RatingInput({
  value,
  onChange,
  name,
  legend,
  error,
  errorId,
  firstRef,
}: {
  value: number | null;
  onChange: (n: number) => void;
  name: string;
  legend: string;
  error?: string;
  errorId?: string;
  firstRef?: (el: HTMLInputElement | null) => void;
}) {
  return (
    <fieldset aria-describedby={error ? errorId : undefined}>
      <legend className="field-label">{legend}</legend>
      <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
        {[1, 2, 3, 4, 5].map((n) => {
          const on = value === n;
          return (
            <label
              key={n}
              className={cx(
                "choice relative flex min-h-14 cursor-pointer sm:min-h-[4.75rem] select-none flex-col items-center justify-center gap-1 rounded-lg border bg-card px-0.5 py-2 text-center transition-colors",
                on ? "border-2 border-harbor bg-harbor-wash font-bold text-harbor-ink shadow-paper" : "border-line-3 text-ink",
              )}
            >
              <input
                ref={n === 1 ? firstRef : undefined}
                type="radio"
                name={name}
                value={n}
                checked={on}
                onChange={() => onChange(n)}
                className="sr-only"
              />
              {on ? <Icon name="check" size={14} className="absolute right-1 top-1" /> : null}
              <span className="flex items-center gap-0.5 font-mono text-xl font-semibold leading-none tabular">
                {n}
                <Icon name="star" size={14} fill={on || (value !== null && n <= value) ? "currentColor" : "none"} className="text-harbor" />
              </span>
              {/* Phones: the word would break mid-letter in a fifth of 360px, so it stays in the
                  accessible name and the chosen one is spelled out under the group. */}
              <span className="text-xs leading-tight max-sm:sr-only">
                <span className="sr-only">{n === 1 ? "star" : "stars"}, </span>
                {RATING_WORDS[n - 1]}
              </span>
            </label>
          );
        })}
      </div>
      {error ? (
        <p id={errorId} className="mt-1.5 flex items-start gap-1.5 text-sm font-medium text-danger">
          <Icon name="alert" size={16} className="mt-0.5" />
          {error}
        </p>
      ) : (
        <p className="mt-1.5 text-sm" aria-hidden="true">
          {value ? (
            <>
              <span className="font-mono font-semibold tabular text-ink">{value} of 5</span>
              <span className="text-ink-2">: {RATING_WORDS[value - 1]}</span>
            </>
          ) : (
            <span className="text-ink-3">1 is poor, 5 is excellent.</span>
          )}
        </p>
      )}
    </fieldset>
  );
}

/** A posted review: who (first name and initial only), rating in words, text, date. */
export function ReviewQuote({
  review,
  label,
  author,
  trip,
  className,
}: {
  review: Pick<Review, "rating" | "text" | "createdAt">;
  label?: string;
  author?: string;
  trip?: string;
  className?: string;
}) {
  return (
    <figure className={cx("rounded-md border border-line bg-paper px-3.5 py-3", className)}>
      {label ? <p className="mb-1 text-sm font-semibold text-ink-3">{label}</p> : null}
      <RatingText rating={review.rating} />
      {review.text ? <blockquote className="mt-1.5 whitespace-pre-wrap text-ink [overflow-wrap:anywhere]">{review.text}</blockquote> : null}
      <figcaption className="mt-1.5 text-sm text-ink-3">
        {author ? <span className="font-semibold text-ink-2">{author}</span> : null}
        {author ? " · " : ""}
        {trip ? `${trip} · ` : ""}
        <time dateTime={review.createdAt} className="font-mono tabular">
          {formatDate(review.createdAt)}
        </time>
      </figcaption>
    </figure>
  );
}
