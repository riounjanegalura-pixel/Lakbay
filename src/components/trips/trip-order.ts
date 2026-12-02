/**
 * Split sorted trips into the ones a joiner can still request and the full ones, keeping the
 * chosen sort inside each group. Discovery lists the joinable trips first so a full trip never
 * takes the top of the list, then the full ones under their own heading.
 */
export function splitByOpen<T extends { isFull: boolean }>(sorted: T[]): { open: T[]; full: T[] } {
  return { open: sorted.filter((t) => !t.isFull), full: sorted.filter((t) => t.isFull) };
}
