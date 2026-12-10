/**
 * The screen's one orange button: a waiting late payment comes first (its card has it), so no Open card
 * is orange meanwhile; otherwise only the first Open card's action is.
 */
export function openActionPrimary(index: number, lateWaiting: number): boolean {
  return lateWaiting === 0 && index === 0;
}
