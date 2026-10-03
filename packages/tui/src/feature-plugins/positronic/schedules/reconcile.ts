import type { ScheduleSummary } from "./types"

export type Selection = { id: string; name: string }

export function reconcileSelection(items: readonly ScheduleSummary[], selection: Selection | undefined, index: number) {
  return (
    items.find((item) => item.schedule.id === selection?.id) ??
    items.find((item) => item.schedule.name === selection?.name) ??
    items[Math.min(Math.max(index, 0), items.length - 1)]
  )
}
