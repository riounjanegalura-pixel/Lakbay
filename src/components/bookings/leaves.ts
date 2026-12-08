/** "Leaves in 42 days", "Leaves tomorrow", "Leaves today" or "The trip has started", from whole days to go. */
export function leavesLabel(days: number): string {
  if (days > 1) return `Leaves in ${days} days`;
  if (days === 1) return "Leaves tomorrow";
  if (days === 0) return "Leaves today";
  return "The trip has started";
}
