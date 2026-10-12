import { Effect } from "effect"
import { MemoryGraph } from "@positronic/memory-graphify"
import type { Candidate } from "./dream-pipeline"
import type { Project } from "./dream-store"

export interface SessionRecord {
  readonly id: string
  readonly directory: string
  readonly title: string
  readonly time: { readonly updated: number }
}

export interface Eligibility {
  readonly pending: number
  readonly recent: number
  readonly active: number
  readonly limited: boolean
}

/** Counts eligible changes without reading transcripts for sessions at their checkpoint revision. */
export function inspect(input: {
  readonly directory: string
  readonly owns: (directory: string) => Effect.Effect<boolean>
  readonly prior?: Pick<Project, "checkpoints" | "ledgers">
  readonly minAgeMinutes: number
  readonly list: (
    offset: number,
    limit: number,
  ) => Effect.Effect<readonly SessionRecord[], MemoryGraph.MemoryGraphError>
  readonly idle: (id: string) => Effect.Effect<boolean>
  readonly transcript: (id: string) => Effect.Effect<string, MemoryGraph.MemoryGraphError>
  readonly maxInspected?: number
  readonly now?: number
}) {
  return Effect.gen(function* () {
    const result: { pending: number; recent: number; active: number; limited: boolean } = {
      pending: 0,
      recent: 0,
      active: 0,
      limited: false,
    }
    const now = input.now ?? Date.now()
    const maxInspected = input.maxInspected ?? 10000
    let offset = 0
    let inspected = 0
    while (inspected < maxInspected) {
      const page = yield* input.list(offset, Math.min(100, maxInspected - inspected))
      inspected += page.length
      for (const session of page) {
        if (!(yield* input.owns(session.directory))) continue
        if (session.time.updated > now - input.minAgeMinutes * 60000) {
          result.recent++
          continue
        }
        if (!(yield* input.idle(session.id))) {
          result.active++
          continue
        }
        const checkpoint = input.prior?.checkpoints[session.id]
        if (
          checkpoint !== undefined &&
          input.prior?.ledgers[`${session.id}:${checkpoint}`]?.updatedAt === session.time.updated
        )
          continue
        const transcript = yield* input.transcript(session.id)
        if (transcript.trim() && MemoryGraph.fingerprint([session.time.updated, transcript]) !== checkpoint)
          result.pending++
      }
      if (page.length < Math.min(100, maxInspected - (inspected - page.length))) break
      offset += page.length
    }
    result.limited = inspected >= maxInspected
    return result
  })
}

/** Walks every metadata page until the bounded eligible batch is full. */
export function collect(input: {
  readonly directory: string
  readonly omitTranscripts?: boolean
  readonly owns?: (directory: string) => Effect.Effect<boolean>
  readonly force: boolean
  readonly minAgeMinutes: number
  readonly maxSessions: number
  readonly prior?: Pick<Project, "checkpoints" | "ledgers">
  readonly now?: number
  readonly list: (
    offset: number,
    limit: number,
  ) => Effect.Effect<readonly SessionRecord[], MemoryGraph.MemoryGraphError>
  readonly idle: (id: string) => Effect.Effect<boolean>
  readonly transcript: (id: string) => Effect.Effect<string, MemoryGraph.MemoryGraphError>
}) {
  return Effect.gen(function* () {
    const result: Candidate[] = []
    const now = input.now ?? Date.now()
    let offset = 0
    while (true) {
      const page = yield* input.list(offset, 100)
      for (const session of page) {
        if (
          !(input.owns ? yield* input.owns(session.directory) : session.directory === input.directory) ||
          (!input.force && session.time.updated > now - input.minAgeMinutes * 60000) ||
          !(yield* input.idle(session.id))
        )
          continue
        if (
          !input.force &&
          input.prior?.checkpoints[session.id] !== undefined &&
          input.prior.ledgers[`${session.id}:${input.prior.checkpoints[session.id]}`]?.updatedAt ===
            session.time.updated
        )
          continue
        const transcript = yield* input.transcript(session.id)
        if (!transcript.trim()) continue
        result.push({
          id: session.id,
          title: session.title,
          transcript: input.omitTranscripts ? "" : transcript,
          updatedAt: session.time.updated,
          revision: MemoryGraph.fingerprint([session.time.updated, transcript]),
        })
        if (result.length >= input.maxSessions) break
      }
      if (page.length < 100 || result.length >= input.maxSessions) break
      offset += page.length
    }
    return result
  })
}
export * as DreamCandidates from "./candidates"
