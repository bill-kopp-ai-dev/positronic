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

export interface GlobalSourceIdentity {
  /** Missing only for a verified global session. Never infer this from the active instance. */
  readonly projectKey?: string
  readonly resolution: "verified" | "unresolved"
}

export interface GlobalInventory {
  readonly candidates: readonly Candidate[]
  /** Opaque group/session pair after which the next bounded run should begin. */
  readonly nextCursor?: string
  readonly inspected: number
  readonly authorized: number
  readonly pending: number
  readonly unavailable: number
  readonly empty: number
  readonly consolidated: number
  readonly unresolved: number
  readonly denied: number
  readonly recent: number
  readonly active: number
  readonly limited: boolean
}

/** Stable checkpoint namespace that cannot alias the same source in different projects. */
export function sourceKey(origin: GlobalSourceIdentity, sessionID: string) {
  return `${origin.projectKey ?? "global"}:${sessionID}`
}

/**
 * Collects the global session inventory independently of cwd. The resolver must use
 * server-owned Projects identity; unresolved historical sessions are reported but
 * never assigned to the current project. A round-robin by project keeps a large
 * project from consuming the entire per-run budget.
 */
export function collectGlobal(input: {
  readonly resolve: (directory: string) => Effect.Effect<GlobalSourceIdentity, MemoryGraph.MemoryGraphError>
  readonly authorize: (source: {
    readonly id: string
    readonly title: string
    readonly directory: string
    readonly origin: GlobalSourceIdentity
  }) => Effect.Effect<boolean, MemoryGraph.MemoryGraphError>
  readonly includeProjectKeys?: readonly string[]
  readonly excludeProjectKeys?: readonly string[]
  readonly includeGlobal: boolean
  readonly cursor?: string
  readonly maxSessions: number
  readonly maxInspected?: number
  readonly minAgeMinutes: number
  readonly now?: number
  readonly prior?: Pick<Project, "checkpoints" | "ledgers">
  readonly list: (
    offset: number,
    limit: number,
  ) => Effect.Effect<readonly SessionRecord[], MemoryGraph.MemoryGraphError>
  readonly idle: (id: string) => Effect.Effect<boolean>
  readonly transcript: (id: string) => Effect.Effect<string, MemoryGraph.MemoryGraphError>
}): Effect.Effect<GlobalInventory, MemoryGraph.MemoryGraphError> {
  return Effect.gen(function* () {
    const groups = new Map<string, Candidate[]>()
    const now = input.now ?? Date.now()
    const maxInspected = input.maxInspected ?? 10000
    let empty = 0
    let consolidated = 0
    let authorized = 0
    let unavailable = 0
    let inspected = 0
    let unresolved = 0
    let denied = 0
    let recent = 0
    let active = 0
    let offset = 0
    while (inspected < maxInspected) {
      const limit = Math.min(100, maxInspected - inspected)
      const page = yield* input.list(offset, limit)
      inspected += page.length
      for (const session of page) {
        const origin = yield* input.resolve(session.directory)
        if (origin.resolution !== "verified") {
          unresolved++
          continue
        }
        if (origin.projectKey) {
          if (input.excludeProjectKeys?.includes(origin.projectKey)) continue
          if (input.includeProjectKeys && !input.includeProjectKeys.includes(origin.projectKey)) continue
        } else if (!input.includeGlobal) continue
        if (!(yield* input.authorize({ id: session.id, title: session.title, directory: session.directory, origin }))) {
          denied++
          continue
        }
        authorized++
        if (session.time.updated > now - input.minAgeMinutes * 60000) {
          recent++
          continue
        }
        if (!(yield* input.idle(session.id))) {
          active++
          continue
        }
        const key = sourceKey(origin, session.id)
        const checkpoint = input.prior?.checkpoints[key]
        if (
          checkpoint !== undefined &&
          input.prior?.ledgers[`${key}:${checkpoint}`]?.updatedAt === session.time.updated
        ) {
          consolidated++
          continue
        }
        const transcript = yield* input.transcript(session.id).pipe(Effect.catch(() => Effect.succeed(undefined)))
        if (transcript === undefined) {
          unavailable++
          continue
        }
        if (!transcript.trim()) {
          empty++
          continue
        }
        const revision = MemoryGraph.fingerprint([session.time.updated, transcript])
        if (revision === checkpoint) {
          consolidated++
          continue
        }
        const group = origin.projectKey ?? "global"
        const values = groups.get(group) ?? []
        values.push({
          id: session.id,
          title: session.title,
          transcript,
          updatedAt: session.time.updated,
          revision,
          origin,
        })
        groups.set(group, values)
      }
      if (page.length < limit) break
      offset += page.length
    }

    const projectKeys = [...groups.keys()].toSorted()
    const queues = new Map(projectKeys.map((key) => [key, [...(groups.get(key) ?? [])]]))
    let orderedKeys = projectKeys
    if (input.cursor) {
      const separator = input.cursor.indexOf("|")
      const cursorGroup = separator < 0 ? undefined : input.cursor.slice(0, separator)
      const cursorID = separator < 0 ? input.cursor : input.cursor.slice(separator + 1)
      if (cursorGroup && queues.has(cursorGroup)) {
        const queue = queues.get(cursorGroup)!
        const index = queue.findIndex((candidate) => candidate.id === cursorID)
        if (index >= 0) queues.set(cursorGroup, [...queue.slice(index + 1), ...queue.slice(0, index + 1)])
        const groupIndex = projectKeys.indexOf(cursorGroup)
        orderedKeys = [...projectKeys.slice(groupIndex + 1), ...projectKeys.slice(0, groupIndex + 1)]
      }
    }

    const candidates: Candidate[] = []
    while (candidates.length < input.maxSessions && orderedKeys.some((key) => queues.get(key)?.length)) {
      for (const key of orderedKeys) {
        const candidate = queues.get(key)?.shift()
        if (candidate) candidates.push(candidate)
        if (candidates.length >= input.maxSessions) break
      }
    }
    const last = candidates.at(-1)
    return {
      candidates,
      nextCursor: last ? `${last.origin?.projectKey ?? "global"}|${last.id}` : input.cursor,
      inspected,
      authorized,
      pending: [...groups.values()].reduce((sum, group) => sum + group.length, 0),
      unavailable,
      empty,
      consolidated,
      unresolved,
      denied,
      recent,
      active,
      limited: inspected >= maxInspected || [...queues.values()].some((queue) => queue.length > 0),
    }
  })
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
