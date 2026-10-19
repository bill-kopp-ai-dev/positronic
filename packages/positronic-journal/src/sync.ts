import { Note } from "./note"
import { Outbox, type Entry } from "./outbox"

export interface Adapter {
  /** Must re-read the canonical note and current ACL, returning undefined if no longer eligible. */
  readonly current: (entry: Entry) => Promise<{ readonly source: Entry["source"]; readonly authorizationRevision: string } | undefined>
  /** Must be idempotent for the stable logical source and source revision. */
  readonly commit: (source: Entry["source"], authorizationRevision: string) => Promise<string>
}

export interface DrainResult {
  readonly committed: number
  readonly skipped: number
  readonly deferred: number
  readonly failed: number
}

/** Claims a bounded batch, revalidates every source before commit, and durably records its result. */
export async function drain(input: {
  readonly outbox: Outbox
  readonly adapter: Adapter
  readonly now?: () => number
  readonly limit?: number
  /** Scope an immediate drain to its own intention; recovery may drain the shared backlog. */
  readonly id?: string
  readonly leaseMs?: number
  readonly retryBaseMs?: number
  readonly retryMaxMs?: number
}): Promise<DrainResult> {
  const now = input.now ?? Date.now
  const entries = input.outbox.claimDue({ now: now(), limit: input.limit, leaseMs: input.leaseMs, id: input.id })
  const result = { committed: 0, skipped: 0, deferred: 0, failed: 0 }
  for (const entry of entries) {
    try {
      const current = await input.adapter.current(entry)
      if (
        !current ||
        current.source.sourceId !== entry.source.sourceId ||
        current.source.sourceRevision !== entry.source.sourceRevision ||
        current.authorizationRevision !== entry.authorizationRevision
      ) {
        input.outbox.markDead(entry.id, "source-or-authorization-changed")
        result.skipped++
        continue
      }
      const evidenceID = await input.adapter.commit(current.source, current.authorizationRevision)
      input.outbox.markSent(entry.id, evidenceID, now())
      input.outbox.markPublished(entry.id)
      result.committed++
    } catch (cause) {
      const code = cause instanceof Note.Error
        ? `${cause.reason}:${cause.code}`
        : cause instanceof Error
          ? cause.message.slice(0, 256)
        : cause && typeof cause === "object" && "reason" in cause
          ? String(cause.reason).slice(0, 256)
          : "bridge-unavailable"
      const reason = cause && typeof cause === "object" && "reason" in cause ? String(cause.reason) : undefined
      const permanent =
        (cause instanceof Note.Error && ["forbidden", "invalid-input", "conflict", "not-found"].includes(cause.reason)) ||
        ["forbidden", "invalid-input", "conflict", "not-found"].includes(reason ?? "")
      if (permanent) {
        input.outbox.markDead(entry.id, code)
        result.failed++
        continue
      }
      const base = input.retryBaseMs ?? 1_000
      const maximum = input.retryMaxMs ?? 60 * 60 * 1000
      const delay = Math.min(maximum, base * 2 ** Math.min(entry.attempts - 1, 16))
      input.outbox.retry(entry.id, code, now() + delay)
      result.deferred++
    }
  }
  return result
}

export * as JournalSync from "./sync"
