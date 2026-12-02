/**
 * Which queue tiles an overview shows. A tile earns its space only when
 * something waits in it; the empty ones fold into one quiet line, so a queue
 * that needs the person is never hidden among zeros. Used by the organizer
 * and admin overviews.
 */
export function visibleQueues<T extends { count: number }>(queues: T[]): { shown: T[]; quiet: T[] } {
  const shown: T[] = [];
  const quiet: T[] = [];
  for (const q of queues) (q.count > 0 ? shown : quiet).push(q);
  return { shown, quiet };
}

/** "A", "A and B", "A, B and C". */
function joinWords(parts: string[]): string {
  if (parts.length <= 1) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/** "Refund requests and overdue balances: nothing waiting." Empty when nothing is quiet. */
export function quietQueuesLine(labels: string[]): string {
  if (labels.length === 0) return "";
  const words = labels.map((l, i) => (i === 0 ? l : l.charAt(0).toLowerCase() + l.slice(1)));
  return `${joinWords(words)}: nothing waiting.`;
}

/** "1 package in admin review, 2 drafts." A zero part is left out; both zero gives "". */
export function inProgressLine(inReview: number, drafts: number): string {
  const parts = [
    inReview > 0 ? `${inReview} ${inReview === 1 ? "package" : "packages"} in admin review` : null,
    drafts > 0 ? `${drafts} ${drafts === 1 ? "draft" : "drafts"}` : null,
  ].filter((p): p is string => p !== null);
  return parts.length ? `${parts.join(", ")}.` : "";
}
