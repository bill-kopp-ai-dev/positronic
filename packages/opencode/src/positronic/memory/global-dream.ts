import { Effect, Schema } from "effect"
import { join } from "node:path"
import { MemoryEvidence, MemoryGraph } from "@positronic/memory-graphify"
import { MemoryDurability } from "@positronic/memory-graphify/durability"
import { DreamCandidates } from "./candidates"
import type { Candidate } from "./dream-pipeline"
import type { Analysis } from "./dream-store"
import type { GlobalLease, GlobalStorage } from "./global-storage"

const EXTRACTOR_VERSION = "dream-session-v1"
const State = Schema.Struct({
  version: Schema.Literal(1),
  checkpoints: Schema.Record(Schema.String, Schema.String),
  cursor: Schema.optional(Schema.String),
  signals: Schema.Record(
    Schema.String,
    Schema.Struct({
      sources: Schema.Array(Schema.String),
      projectKeys: Schema.Array(Schema.String),
    }),
  ),
  proposals: Schema.Record(Schema.String, Schema.String),
})
export type State = Schema.Schema.Type<typeof State>
const emptyState = (): State => ({ version: 1, checkpoints: {}, signals: {}, proposals: {} })
const statePath = (lease: GlobalLease) => join(lease.dreamRoot, "global-state-v1.json")

export function readState(storage: GlobalStorage, lease: GlobalLease) {
  const path = statePath(lease)
  return storage.guard(path).pipe(
    Effect.andThen(
      Effect.tryPromise({
        try: () =>
          Bun.file(path)
            .json()
            .catch((cause: unknown) => {
              if (cause && typeof cause === "object" && "code" in cause && cause.code === "ENOENT") return emptyState()
              throw cause
            }),
        catch: () => new MemoryGraph.MemoryGraphError({ reason: "io", message: "global Dream checkpoint unavailable" }),
      }),
    ),
    Effect.flatMap((value) =>
      Schema.decodeUnknownEffect(State)(value).pipe(
        Effect.mapError(
          () => new MemoryGraph.MemoryGraphError({ reason: "io", message: "global Dream checkpoint is corrupt" }),
        ),
      ),
    ),
  )
}

export function recordState(storage: GlobalStorage, lease: GlobalLease, candidate: Candidate, cursor?: string) {
  return readState(storage, lease).pipe(
    Effect.flatMap((state) => {
      if (!candidate.origin || candidate.origin.resolution !== "verified")
        return Effect.fail(
          new MemoryGraph.MemoryGraphError({ reason: "forbidden", message: "unresolved Dream source" }),
        )
      const key = DreamCandidates.sourceKey(candidate.origin, candidate.id)
      return storage.guard(statePath(lease)).pipe(
        Effect.andThen(
          MemoryDurability.writeJSON(statePath(lease), {
            ...state,
            checkpoints: { ...state.checkpoints, [key]: candidate.revision },
            cursor: cursor ?? `${candidate.origin.projectKey ?? "global"}|${candidate.id}`,
          }),
        ),
      )
    }),
  )
}

export function recordAnalysis(input: {
  readonly storage: GlobalStorage
  readonly lease: GlobalLease
  readonly candidate: Candidate
  readonly analysis: Analysis
}) {
  return readState(input.storage, input.lease).pipe(
    Effect.flatMap((state) => {
      if (!input.candidate.origin || input.candidate.origin.resolution !== "verified")
        return Effect.fail(
          new MemoryGraph.MemoryGraphError({ reason: "forbidden", message: "unresolved Dream source" }),
        )
      const source = DreamCandidates.sourceKey(input.candidate.origin, input.candidate.id)
      const projectKey = input.candidate.origin.projectKey ?? "global"
      const nextSignals: Record<string, { sources: string[]; projectKeys: string[] }> = Object.fromEntries(
        Object.entries(state.signals)
          .map(
            ([key, value]) =>
              [
                key,
                {
                  sources: value.sources.filter((item) => item !== source),
                  projectKeys: [...value.projectKeys],
                },
              ] as [string, { sources: string[]; projectKeys: string[] }],
          )
          .filter(([, value]) => value.sources.length),
      )
      const proposals: { friction: string; key: string; sources: string[] }[] = []
      for (const value of input.analysis.frictions) {
        const friction = value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim().replace(/\s+/g, " ")
        if (
          friction.length < 8 ||
          ["error", "failed", "issue", "problem", "erro", "falha", "problema", "retry", "timeout"].includes(friction)
        )
          continue
        const prior = nextSignals[friction] ?? { sources: [], projectKeys: [] }
        const sources = [...new Set([...prior.sources, source])].toSorted()
        const projectKeys = [...new Set([...prior.projectKeys, projectKey])].toSorted()
        nextSignals[friction] = { sources, projectKeys }
        if (sources.length >= 2) {
          const key = MemoryGraph.fingerprint(["global-workshop-v1", friction, sources])
          if (state.proposals[friction] !== key) proposals.push({ friction, key, sources })
        }
      }
      const path = statePath(input.lease)
      return input.storage.guard(path).pipe(
        Effect.andThen(
          MemoryDurability.writeJSON(path, {
            ...state,
            signals: nextSignals,
            proposals: {
              ...state.proposals,
              ...Object.fromEntries(proposals.map((item) => [item.friction, item.key])),
            },
          }),
        ),
        Effect.as(proposals),
      )
    }),
  )
}

function principal(candidate: Candidate): MemoryEvidence.Principal {
  const projectKeys = candidate.origin?.projectKey ? [candidate.origin.projectKey] : []
  const sessionIDs = [candidate.id]
  const global = !candidate.origin?.projectKey
  const grant = { projectKeys, sessionIDs, global }
  return {
    id: "positronic-dream",
    authorizationRevision: "server-dream-v1",
    administrative: false,
    read: grant,
    write: grant,
    traverse: grant,
    provenance: grant,
  }
}

function sourceOrigin(candidate: Candidate): MemoryEvidence.Origin {
  return {
    version: 1,
    kind: "session",
    id: candidate.id,
    ...(candidate.origin?.projectKey ? { projectKey: candidate.origin.projectKey } : {}),
    sessionID: candidate.id,
    resolution: candidate.origin?.resolution ?? "unresolved",
  }
}
function sourceAccess(candidate: Candidate): MemoryEvidence.Access {
  return { visibility: candidate.origin?.projectKey ? "project" : "global" }
}

export function suppressed(lease: GlobalLease, candidate: Candidate) {
  return lease.memory
    .evidenceForOrigin(sourceOrigin(candidate), principal(candidate))
    .pipe(Effect.map((items) => items.some((item) => item.suppressed)))
}

/** Commits only this session's evidence and supports; manual and independent supports survive rebuilds. */
export function commit(input: {
  readonly storage: GlobalStorage
  readonly lease: GlobalLease
  readonly candidate: Candidate
  readonly analysis: Analysis
  readonly runID: string
}) {
  return Effect.gen(function* () {
    const { candidate, analysis } = input
    if (!candidate.origin || candidate.origin.resolution !== "verified")
      return yield* new MemoryGraph.MemoryGraphError({
        reason: "forbidden",
        message: "unresolved session provenance cannot be written automatically",
      })
    const origin = sourceOrigin(candidate)
    const access = sourceAccess(candidate)
    const evidenceID = MemoryEvidence.evidenceID(origin, candidate.revision, EXTRACTOR_VERSION)
    const grants = principal(candidate)
    const evidence: MemoryEvidence.Evidence = {
      version: 1,
      id: evidenceID,
      revision: crypto.randomUUID(),
      origin,
      sourceRevision: candidate.revision,
      fingerprint: MemoryGraph.fingerprint([candidate.updatedAt, candidate.revision]),
      extractorVersion: EXTRACTOR_VERSION,
      observedAt: new Date().toISOString(),
      validity: "valid",
      access,
    }
    for (const previous of yield* input.lease.memory.evidenceForOrigin(origin, grants))
      if (previous.validity === "valid" && previous.sourceRevision !== candidate.revision)
        yield* input.lease.memory.retract(previous.id, previous.revision, grants)
    const now = new Date().toISOString()
    const domain = `dream/session/${MemoryEvidence.originID(origin)}`
    const observationKey = MemoryGraph.fingerprint([candidate.id, candidate.revision])
    const observationID = MemoryEvidence.observationID(origin, domain, observationKey)
    const entities = [...new Set(analysis.entities.map((value) => value.trim()).filter(Boolean))].slice(0, 12)
    const entityNodes = entities.map((value) => {
      // Entity labels extracted from one source are not sufficient evidence to merge concepts across sources.
      const semanticKey = MemoryGraph.fingerprint([
        origin.id,
        origin.projectKey ?? null,
        value.normalize("NFKC").toLowerCase(),
      ])
      return {
        id: MemoryEvidence.entityID(domain, "entity", semanticKey),
        domain,
        semanticKey,
        kind: "entity" as const,
        revision: crypto.randomUUID(),
        createdAt: now,
        updatedAt: now,
      }
    })
    const nodes: MemoryEvidence.GlobalNode[] = [
      {
        id: observationID,
        domain,
        semanticKey: observationKey,
        origin,
        kind: "observation",
        revision: crypto.randomUUID(),
        createdAt: now,
        updatedAt: now,
      },
      ...entityNodes,
    ]
    const metadata = {
      source: "dream",
      sessionID: candidate.id,
      runID: input.runID,
      evidence: `${candidate.id}:${candidate.revision}`,
      title: candidate.title.slice(0, 256),
    }
    const supports: MemoryEvidence.Support[] = [
      {
        version: 1,
        id: MemoryEvidence.supportID(evidenceID, { type: "node", nodeID: observationID }),
        evidenceID,
        target: { type: "node", nodeID: observationID },
        access,
        label: candidate.title.slice(0, 1000),
        content: analysis.summary.slice(0, 12000),
        metadata,
      },
      ...entityNodes.map(
        (node, index): MemoryEvidence.Support => ({
          version: 1,
          id: MemoryEvidence.supportID(evidenceID, { type: "node", nodeID: node.id }),
          evidenceID,
          target: { type: "node", nodeID: node.id },
          access,
          label: entities[index].slice(0, 1000),
          content: entities[index].slice(0, 32000),
          metadata,
        }),
      ),
      ...entityNodes.map(
        (node): MemoryEvidence.Support => ({
          version: 1,
          id: MemoryEvidence.supportID(evidenceID, {
            type: "edge",
            sourceID: observationID,
            targetID: node.id,
            relation: "mentions",
          }),
          evidenceID,
          target: { type: "edge", sourceID: observationID, targetID: node.id, relation: "mentions" },
          access,
        }),
      ),
    ]
    const existing = yield* input.lease.memory
      .evidence(evidenceID, grants)
      .pipe(Effect.catch((error) => (error.reason === "not-found" ? Effect.succeed(undefined) : Effect.fail(error))))
    yield* input.lease.memory.commit(
      {
        evidence,
        nodes,
        supports,
        ...(existing ? { expectedRevision: existing.revision } : { ifAbsent: true }),
      },
      grants,
    )
    yield* recordState(input.storage, input.lease, candidate)
  })
}

export * as GlobalDream from "./global-dream"
