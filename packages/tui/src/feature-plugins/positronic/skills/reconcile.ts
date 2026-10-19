/**
 * Reconcile a cursor against a freshly fetched list of skills or
 * proposals. Pure function so it can be pinned by unit tests without
 * spinning up the Solid runtime.
 *
 *   - When the visible list is empty the cursor lands on 0.
 *   - When there is no prior visible list we fall back to clamping the
 *     existing index into `[0, length-1]`.
 *   - When the previous selection slot still exists in the new list, we
 *     keep its identity (the cursor follows the same item even if it
 *     moved to a different slot). This is the behaviour a refresh
 *     expects: the operator's selection survives a round trip.
 *   - When the previous selection is gone we fall back to clamping the
 *     old index into the new range, which preserves the visual position
 *     when the list shrank.
 */
export function reconcileIndex<T>(
  visible: readonly T[],
  previousVisible: readonly T[] | undefined,
  currentIndex: number,
): number {
  if (visible.length === 0) return 0
  if (!previousVisible || previousVisible.length === 0) {
    return Math.min(Math.max(currentIndex, 0), visible.length - 1)
  }
  const pinned = previousVisible[Math.min(currentIndex, previousVisible.length - 1)]
  if (pinned === undefined) {
    return Math.min(Math.max(currentIndex, 0), visible.length - 1)
  }
  const surviving = visible.findIndex((item) => item === pinned)
  if (surviving >= 0) return surviving
  return Math.min(Math.max(currentIndex, 0), visible.length - 1)
}
