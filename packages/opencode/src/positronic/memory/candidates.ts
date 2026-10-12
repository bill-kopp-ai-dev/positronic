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
