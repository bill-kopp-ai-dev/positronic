import { Effect } from "effect"
import { MemoryGraph } from "@positronic/memory-graphify"
import { withLock } from "@positronic/memory-graphify/lock"
import { DreamStore, emptyProject, type Analysis, type Run, type Ledger } from "./dream-store"
import type { Settings } from "./runtime"

export interface Candidate {
  readonly id: string
  readonly title: string
  readonly revision: string
  readonly transcript: string
  readonly updatedAt?: number
  /** Server-resolved provenance; absent on legacy callers until they adopt global collection. */
  readonly origin?: {
    readonly projectKey?: string
    readonly resolution: "verified" | "unresolved"
  }
}
export interface Dependencies {
  readonly store: DreamStore
  readonly memory: MemoryGraph.Interface
  readonly settings: Settings["dream"]
  readonly candidates: () => Effect.Effect<readonly Candidate[], MemoryGraph.MemoryGraphError>
  readonly current: (session: Candidate) => Effect.Effect<boolean>
  readonly analyze: (session: Candidate) => Effect.Effect<Analysis>
  readonly propose: (
    friction: string,
    evidence: readonly string[],
    key: string,
  ) => Effect.Effect<string, MemoryGraph.MemoryGraphError>
}
export const normalizeFriction = (value: string) =>
  value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim().replace(/\s+/g, " ")
export function entityID(value: string) {
  let hash = 2166136261
  for (const character of value) {
    hash ^= character.codePointAt(0) ?? 0
    hash = Math.imul(hash, 16777619)
  }
  const slug =
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 57) || "pattern"
  return `dream-entity-${slug}-${(hash >>> 0).toString(16).padStart(8, "0")}`
}
export function execute(input: Run, deps: Dependencies): Effect.Effect<Run, MemoryGraph.MemoryGraphError> {
  const { store, memory, settings } = deps
  let run: Run = { ...input, state: "running" }
  const save = () => store.updateRun(run, settings.historyLimit)
  const deadline = Date.now() + settings.maxDuration
  const work = Effect.gen(function* () {
    const prior = (yield* store.read()).runs.find((item) => item.id === run.id)
    if (prior && !["queued", "running"].includes(prior.state)) return prior
    yield* save()
    yield* store.migrate(run.projectKey)
    for (const intent of (yield* store.read()).suppressions.filter(
      (item) => item.pending && item.ref.context.scope !== "global" && item.ref.context.projectKey === run.projectKey,
    )) {
      const existing = yield* memory
        .get(intent.ref)
        .pipe(Effect.catch((error) => (error.reason === "not-found" ? Effect.succeed(undefined) : Effect.fail(error))))
      if (existing?.revision === intent.revision) yield* memory.delete(intent.ref, intent.revision)
      yield* store.change((state) => ({
        state: {
          ...state,
          suppressions:
            existing && existing.revision !== intent.revision
              ? state.suppressions.filter(
                  (item) =>
                    item !== intent &&
                    !(
                      MemoryGraph.identity(item.ref) === MemoryGraph.identity(intent.ref) &&
                      item.revision === intent.revision
                    ),
                )
              : state.suppressions.map((item) =>
                  MemoryGraph.identity(item.ref) === MemoryGraph.identity(intent.ref) &&
                  item.revision === intent.revision
                    ? { ...item, pending: false }
                    : item,
                ),
        },
        value: undefined,
      }))
    }
    const candidates = yield* deps.candidates()
    run = { ...run, eligibleInspected: candidates.length }
    let processed = 0
    for (const candidate of candidates) {
      if (processed >= settings.maxSessions || Date.now() >= deadline) {
        run = { ...run, skipped: run.skipped + 1 }
        continue
      }
      const state = yield* store.read()
      const project = state.projects[run.projectKey] ?? emptyProject()
      if (!run.force && project.checkpoints[candidate.id] === candidate.revision) {
        run = { ...run, skipped: run.skipped + 1 }
        continue
      }
      if (!run.force && project.legacy.includes(candidate.id)) {
        const observation = yield* memory
          .get({ context: { scope: "project", projectKey: run.projectKey }, id: `dream-session-${candidate.id}` })
          .pipe(
            Effect.catch((error) => (error.reason === "not-found" ? Effect.succeed(undefined) : Effect.fail(error))),
          )
        if (!candidate.updatedAt || !observation || candidate.updatedAt <= Date.parse(observation.node.updatedAt)) {
          run = { ...run, skipped: run.skipped + 1 }
          continue
        }
      }
      if (!candidate.transcript || !(yield* deps.current(candidate))) {
        run = { ...run, skipped: run.skipped + 1 }
        continue
      }
      processed++
      const evidence = `${candidate.id}:${candidate.revision}`
      let ledger = project.ledgers[evidence]
      if (!ledger) {
        run = {
          ...run,
          analysisCalls: (run.analysisCalls ?? 0) + 1,
          unmeteredAnalyses: (run.unmeteredAnalyses ?? 0) + 1,
        }
        yield* save()
        const analysis = yield* deps.analyze(candidate)
        run = {
          ...run,
          unmeteredAnalyses:
            (run.unmeteredAnalyses ?? 0) - Number(analysis.tokens !== undefined && analysis.cost !== undefined),
          tokens: (run.tokens ?? 0) + (analysis.tokens ?? 0),
          cost: (run.cost ?? 0) + (analysis.cost ?? 0),
          inputTruncated: (run.inputTruncated ?? 0) + Number(!!analysis.truncated),
        }
        const now = new Date().toISOString()
        const metadata = {
          source: "dream",
          sessionID: candidate.id,
          runID: run.id,
          evidence,
          title: candidate.title.slice(0, 256),
        }
        const nodes: MemoryGraph.MemoryNode[] = [
          ...analysis.entities.slice(0, 12).map((entity) => ({
            id: entityID(entity),
            scope: "project" as const,
            projectKey: run.projectKey,
            kind: "entity" as const,
            content: entity.slice(0, 256),
            metadata,
            createdAt: now,
            updatedAt: now,
          })),
          {
            id: `dream-session-${candidate.id}`,
            scope: "project",
            projectKey: run.projectKey,
            kind: "observation",
            content: analysis.summary.slice(0, 12000),
            metadata,
            createdAt: now,
            updatedAt: now,
            edges: analysis.entities.slice(0, 12).map((entity) => ({
              sourceID: `dream-session-${candidate.id}`,
              targetID: entityID(entity),
              relation: "mentions",
            })),
          },
        ]
        const writes = yield* Effect.forEach(nodes, (node) =>
          memory.get(MemoryGraph.ref(node)).pipe(
            Effect.map((existing) => {
              if (existing.node.metadata?.source !== "dream") {
                return {
                  node,
                  expectedRevision: existing.revision,
                  applied: false,
                  skipped: "human revision",
                } as const
              }
              if (existing.node.metadata?.evidence !== evidence) {
                // Same-session later revisions replace the observation only when CAS still matches.
                // Shared entities owned by another session keep their current provenance.
                const priorEvidence = existing.node.metadata?.evidence
                const priorLedger = priorEvidence ? project.ledgers[priorEvidence] : undefined
                const newer =
                  existing.node.metadata?.sessionID === candidate.id &&
                  (candidate.updatedAt !== undefined && priorLedger?.updatedAt !== undefined
                    ? candidate.updatedAt > priorLedger.updatedAt
                    : !!priorLedger && project.checkpoints[candidate.id] === priorLedger.revision)
                return {
                  node,
                  expectedRevision: existing.revision,
                  applied: false,
                  ...(newer ? {} : { skipped: "different or newer dream evidence" }),
                } as const
              }
              return {
                node: existing.node,
                expectedRevision: existing.revision,
                applied: false,
              } as const
            }),
            Effect.catch((error) =>
              error.reason === "not-found" ? Effect.succeed({ node, applied: false } as const) : Effect.fail(error),
            ),
          ),
        )
        ledger = {
          sessionID: candidate.id,
          updatedAt: candidate.updatedAt,
          revision: candidate.revision,
          analysis,
          writes,
          committed: false,
        }
        const planned = ledger
        yield* store.change((state) => ({
          state: {
            ...state,
            projects: {
              ...state.projects,
              [run.projectKey]: {
                ...state.projects[run.projectKey],
                ledgers: { ...state.projects[run.projectKey].ledgers, [evidence]: planned },
              },
            },
          },
          value: undefined,
        }))
      }
      if (!(yield* deps.current(candidate))) {
        run = { ...run, skipped: run.skipped + 1 }
        continue
      }
      let complete = true
      for (let index = 0; index < ledger.writes.length; index++) {
        const write = ledger.writes[index]
        if (write.applied || write.skipped) continue
        const suppressed = (yield* store.read()).suppressions.some(
          (item) => MemoryGraph.identity(item.ref) === MemoryGraph.identity(MemoryGraph.ref(write.node)),
        )
        let appliedNode = write.node
        let skipped = suppressed ? "operator suppression" : undefined
        if (!skipped) {
          const existing = yield* memory
            .get(MemoryGraph.ref(write.node))
            .pipe(
              Effect.catch((error) => (error.reason === "not-found" ? Effect.succeed(undefined) : Effect.fail(error))),
            )
          if (existing?.node.metadata?.evidence === evidence && existing.node.metadata?.source === "dream") {
            appliedNode = existing.node
            // A prior attempt committed this write before recording the ledger.
          } else {
            const result = yield* memory
              .upsert(
                write.node,
                write.expectedRevision ? { expectedRevision: write.expectedRevision } : { ifAbsent: true },
              )
              .pipe(Effect.result)
            if (result._tag === "Failure") {
              if (result.failure.reason === "conflict") skipped = "revision changed"
              else {
                complete = false
                run = { ...run, error: result.failure.reason }
                break
              }
            } else {
              appliedNode = result.success
              run = { ...run, writes: run.writes + 1 }
            }
          }
        }
        ledger = {
          ...ledger,
          writes: ledger.writes.map((item, i) =>
            i === index ? { ...item, node: appliedNode, applied: !skipped, skipped } : item,
          ),
        }
        const progress = ledger
        yield* store.change((state) => ({
          state: {
            ...state,
            projects: {
              ...state.projects,
              [run.projectKey]: {
                ...state.projects[run.projectKey],
                ledgers: { ...state.projects[run.projectKey].ledgers, [evidence]: progress },
              },
            },
          },
          value: undefined,
        }))
      }
      if (!(yield* deps.current(candidate))) {
        complete = false
        run = { ...run, error: "session resumed before checkpoint" }
      }
      if (!complete) {
        run = { ...run, ledgers: [...run.ledgers, ledger] }
        continue
      }
      ledger = { ...ledger, committed: true }
      const committed = ledger
      const unique = yield* store.change((state) => {
        const project = state.projects[run.projectKey]
        return {
          state: {
            ...state,
            projects: {
              ...state.projects,
              [run.projectKey]: {
                ...project,
                legacy: project.legacy.filter((id) => id !== candidate.id),
                checkpoints: { ...project.checkpoints, [candidate.id]: candidate.revision },
                ledgers: { ...project.ledgers, [evidence]: committed },
              },
            },
          },
          value: !project.ledgers[evidence].committed,
        }
      })
      run = {
        ...run,
        sessions: run.sessions + Number(unique),
        degraded: run.degraded || !!ledger.analysis.fallback,
        fallback: run.fallback + Number(!!ledger.analysis.fallback),
        ledgers: [...run.ledgers, ledger],
      }
      yield* save()
    }
    const state = yield* store.read()
    const project = state.projects[run.projectKey] ?? emptyProject()
    // Only the latest committed revision of each distinct session is evidence.
    const evidence = Object.values(project.ledgers).filter(
      (item) => item.committed && project.checkpoints[item.sessionID] === item.revision,
    )
    const frictions = new Map<string, Set<string>>()
    for (const item of evidence)
      for (const value of item.analysis.frictions) {
        const friction = normalizeFriction(value)
        if (
          friction.length < 8 ||
          ["error", "failed", "issue", "problem", "erro", "falha", "problema", "retry", "timeout"].includes(friction)
        )
          continue
        frictions.set(friction, new Set([...(frictions.get(friction) ?? []), item.sessionID]))
      }
    for (const [friction, sessions] of frictions) {
      if (sessions.size < 2 || project.signals[friction]) continue
      const plan = project.proposals[friction] ?? {
        key: MemoryGraph.fingerprint([run.projectKey, friction, [...sessions].toSorted()]),
        evidence: [...sessions].toSorted(),
      }
      yield* store.change((state) => ({
        state: {
          ...state,
          projects: {
            ...state.projects,
            [run.projectKey]: {
              ...state.projects[run.projectKey],
              proposals: { ...state.projects[run.projectKey].proposals, [friction]: plan },
            },
          },
        },
        value: undefined,
      }))
      const result = yield* deps.propose(friction, plan.evidence, plan.key).pipe(Effect.result)
      if (result._tag === "Failure") {
        run = { ...run, proposalFailures: run.proposalFailures + 1 }
        continue
      }
      yield* store.change((state) => ({
        state: {
          ...state,
          projects: {
            ...state.projects,
            [run.projectKey]: {
              ...state.projects[run.projectKey],
              signals: { ...state.projects[run.projectKey].signals, [friction]: result.success },
            },
          },
        },
        value: undefined,
      }))
    }
    // Suggestions carry observations, not just matching entity labels.
    yield* store.change((state) => {
      const entities = new Map<string, Map<string, { ref: MemoryGraph.MemoryRef; revision: string }>>()
      for (const [projectKey, project] of Object.entries(state.projects))
        for (const ledger of Object.values(project.ledgers)) {
          if (!ledger.committed || project.checkpoints[ledger.sessionID] !== ledger.revision) continue
          const observation = ledger.writes.find((item) => item.node.kind === "observation" && item.applied)
          if (!observation) continue
          for (const value of ledger.analysis.entities) {
            const entity = normalizeFriction(value)
            const sources = entities.get(entity) ?? new Map()
            sources.set(projectKey, {
              ref: MemoryGraph.ref(observation.node),
              revision: MemoryGraph.revision(observation.node),
            })
            entities.set(entity, sources)
          }
        }
      const suggestions = [...state.suggestions]
      for (const [entity, sources] of entities) {
        const id = MemoryGraph.fingerprint(entity).slice(0, 24)
        if (sources.size < 2) continue
        const index = suggestions.findIndex((item) => item.id === id)
        const sourceList = [...sources.values()]
        if (index === -1)
          suggestions.push({ id, entity, revision: crypto.randomUUID(), status: "pending", sources: sourceList })
        else if (
          suggestions[index].status === "pending" &&
          MemoryGraph.fingerprint(suggestions[index].sources) !== MemoryGraph.fingerprint(sourceList)
        )
          suggestions[index] = { ...suggestions[index], sources: sourceList, revision: crypto.randomUUID() }
      }
      return { state: { ...state, suggestions }, value: undefined }
    })
    run = {
      ...run,
      state: run.error || run.proposalFailures ? "partial" : "success",
      finishedAt: new Date().toISOString(),
    }
    yield* save()
    return run
  }).pipe(
    Effect.timeout(settings.maxDuration),
    Effect.mapError((error) =>
      error instanceof MemoryGraph.MemoryGraphError
        ? error
        : new MemoryGraph.MemoryGraphError({ reason: "io", message: "Dream run deadline exceeded" }),
    ),
    Effect.catchCause((cause) =>
      Effect.gen(function* () {
        run = {
          ...run,
          state: "failed",
          error: "pipeline failed; inspect durable ledger",
          finishedAt: new Date().toISOString(),
        }
        yield* save()
        return yield* Effect.failCause(cause)
      }),
    ),
    Effect.onInterrupt(() => {
      run = { ...run, state: "cancelled", finishedAt: new Date().toISOString() }
      return save().pipe(Effect.orDie)
    }),
  )
  return withLock(store.root, ".run.lock", work, 1)
}

export * as DreamPipeline from "./dream-pipeline"
