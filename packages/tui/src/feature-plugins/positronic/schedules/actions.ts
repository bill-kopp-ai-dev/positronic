import type { Schedule } from "./types"

export function timingFor(kind: Schedule["kind"], value: string) {
  if (kind === "cron") return value ? { cron: value } : undefined
  if (kind === "interval") {
    const intervalMs = Number(value)
    return Number.isSafeInteger(intervalMs) && intervalMs >= 60_000 ? { intervalMs } : undefined
  }
  const runAt = /^\d+$/.test(value) ? Number(value) : Date.parse(value)
  return Number.isSafeInteger(runAt) && runAt >= 0 ? { runAt } : undefined
}
