import { withLock } from "@positronic/memory-graphify/lock"
import { GlobalGraphOperations } from "./global-graph-operations"
import { Context, Effect, Layer, Option, Schema } from "effect"
import { makeGlobalNode } from "@positronic/runtime/app-node"
import { FSUtil } from "@positronic/opencode-core/fs-util"
import { SessionStore } from "@positronic/opencode-core/session/store"
import { SessionV2 } from "@positronic/opencode-core/session"
import { SessionSchema } from "@positronic/opencode-core/session/schema"
import { MemoryEvidence, MemoryGraph } from "@positronic/memory-graphify"
import { JournalSource } from "@positronic/journal"
import { Projects } from "@positronic/projects"
import { Policy } from "@positronic/policy-hierarchy"
import { Session } from "@/session/session"
import { SessionID } from "@/session/schema"
import { InstanceRef } from "@/effect/instance-ref"
import { MemoryRuntime } from "./runtime"
import { MemoryProjectStorage } from "./project-storage"
import { MemoryContracts } from "./contracts"

export type Invoker = "agent" | "operator" | "runtime"
export interface Actor {
  readonly invoker: Invoker
  readonly directory?: string
  readonly acknowledgedPermissions?: readonly string[]
  readonly sessionID?: string
  readonly dream?: { readonly runID: string; readonly sessionID: string; readonly evidence: string }
  readonly promotion?: { readonly suggestionID: string; readonly sourceProjects: string }
  readonly inheritedRules?: readonly Policy.Rule[]
}
export type SaveInput = MemoryContracts.Save
export type Confirmation = MemoryContracts.Confirmation
const forbidden = (message: string) => new MemoryGraph.MemoryGraphError({ reason: "forbidden", message })
const invalid = (message: string) => new MemoryGraph.MemoryGraphError({ reason: "invalid-input", message })
const globalContext = { scope: "global" as const }
export interface Interface {
  readonly context: (
    actor: Actor,
    scope: MemoryGraph.MemoryScope,
  ) => Effect.Effect<Schema.Schema.Type<typeof MemoryEvidence.GraphContext>, MemoryGraph.MemoryGraphError>
  readonly activeProject: (actor: Actor) => Effect.Effect<string | undefined, MemoryGraph.MemoryGraphError>
  readonly principal: (actor: Actor) => Effect.Effect<MemoryEvidence.Principal, MemoryGraph.MemoryGraphError>
  /**
   * Server-only projection path. Journal authority is checked before this receives a source description.
   * @capability experimental.positronic.project.journal.source.commit
   * @invoker runtime
   * @input Authorized bounded JournalSource description
   * @output Memory evidence and stable observation ID
   * @example yield* access.journalCommit(source, runtimeActor, authorizedLinks)
   * @adr 0024
   */
  readonly journalCommit: (
    source: JournalSource.SourceDescription,
    actor: Actor,
    authorizedLinks?: readonly string[],
  ) => Effect.Effect<{ readonly evidenceID: string; readonly memoryNodeID: string }, MemoryGraph.MemoryGraphError>
  /**
   * Retracts only valid evidence owned by the server-described Journal file source.
   * @capability experimental.positronic.project.journal.source.retract
   * @invoker runtime
   * @input Authorized JournalSource description and bounded archive reason
   * @output Number of Journal evidence records retracted
   * @example yield* access.journalRetract(source, runtimeActor, "journal note archived")
   * @adr 0024
   */
  readonly journalRetract: (
    source: JournalSource.SourceDescription,
    actor: Actor,
    reason: string,
  ) => Effect.Effect<{ readonly retracted: number }, MemoryGraph.MemoryGraphError>
  /** Counts a bounded, currently authorized neighborhood for an eligible Journal source. */
  readonly journalConnections: (
    source: JournalSource.Identity,
    actor: Actor,
  ) => Effect.Effect<number | undefined, MemoryGraph.MemoryGraphError>
  readonly authorize: (
    context: MemoryGraph.MemoryContext,
    permission: string,
    actor: Actor,
  ) => Effect.Effect<void, MemoryGraph.MemoryGraphError>
  /**
   * Returns a bounded global projection after server-owned grants filter each evidence origin.
   * @capability experimental.positronic.memory.query
   * @invoker agent, operator, runtime
   * @input Global Query, Actor
   * @output Authorized page, totals, revision and continuation cursor
   * @example yield* access.query({ scope: "global", filter: { text: "release", limit: 8 } }, actor)
   * @adr 0022
   */
  readonly query: (
    query: MemoryContracts.Query,
    actor: Actor,
  ) => Effect.Effect<MemoryContracts.Page, MemoryGraph.MemoryGraphError>
  /**
   * Answers several authorized lexical queries from one read of the global graph.
   * The whole batch shares one principal and one revision of the graph.
   * @capability experimental.positronic.memory.match
   * @invoker agent, operator, runtime
   * @input Global ViewFilters, Actor
   * @output One authorized node list per filter, in the requested order
   * @example yield* access.match([{ text: "release", limit: 8 }], actor)
   * @adr 0022
   */
  readonly match: (
    filters: readonly MemoryEvidence.ViewFilter[],
    actor: Actor,
  ) => Effect.Effect<readonly MemoryContracts.Node[][], MemoryGraph.MemoryGraphError>
  /**
   * Reads an exact global node and evidence after revalidating current grants.
   * @capability experimental.positronic.memory.get
   * @invoker agent, operator, runtime
   * @input Global Ref, Actor
   * @output Node with authorized evidence and revision
   * @example yield* access.get({ context: { scope: "global" }, id: "decision-id" }, actor)
   * @adr 0022
   */
  readonly get: (
    ref: Schema.Schema.Type<typeof MemoryContracts.Ref>,
    actor: Actor,
  ) => Effect.Effect<{ node: MemoryContracts.Node; revision: string }, MemoryGraph.MemoryGraphError>
  /**
   * Saves one manual evidence support with server-resolved provenance and evidence CAS.
   * @capability experimental.positronic.memory.upsert
   * @invoker agent, operator, runtime
   * @input Version 3 global Save, Actor
   * @output Global node, evidence revision and audit status
   * @example yield* access.upsert(saveInput, actor)
   * @adr 0022
   */
  readonly upsert: (
    input: SaveInput,
    actor: Actor,
  ) => Effect.Effect<
    { node: MemoryContracts.Node; revision: string; evidenceRevision: string; auditFailed: boolean },
    MemoryGraph.MemoryGraphError
  >
  /**
   * Retracts one global evidence support after permission, exact revision and confirmation checks.
   * @capability experimental.positronic.memory.delete
   * @invoker operator, runtime
   * @input Evidence ID, evidence revision, version 3 global Confirmation, Actor
   * @output { deleted, auditFailed }
   * @example yield* access.delete(evidenceID, revision, confirmation, actor)
   * @adr 0022
   */
  readonly delete: (
    evidenceID: string,
    revision: string,
    confirmation: Confirmation,
    actor: Actor,
  ) => Effect.Effect<{ deleted: boolean; auditFailed: boolean }, MemoryGraph.MemoryGraphError>
  /**
   * Restores one authorized evidence suppression with an exact revision confirmation.
   * @capability experimental.positronic.memory.restore
   * @invoker operator
   * @input version 3 global Confirmation, Actor
   * @output { restored, auditFailed }
   * @example yield* access.restore(confirmation, actor)
   * @adr 0022
   */
  readonly restore: (
    confirmation: Confirmation,
    actor: Actor,
  ) => Effect.Effect<{ restored: boolean; auditFailed: boolean }, MemoryGraph.MemoryGraphError>
  /**
   * Pages authorized suppressed evidence; cursors bind grants and generation.
   * @capability experimental.positronic.memory.suppressions
   * @invoker operator
   * @input global context, Actor, { limit?, cursor? }
   * @output authorized evidence page, revision, nextCursor?
   * @example yield* access.suppressions({ scope: "global" }, actor)
   * @adr 0022
   */
  readonly suppressions: (
    context: MemoryGraph.MemoryContext,
    actor: Actor,
    options?: { limit?: number; cursor?: string },
  ) => Effect.Effect<
    { items: readonly MemoryEvidence.Evidence[]; truncated: boolean; nextCursor?: string; revision: string },
    MemoryGraph.MemoryGraphError
  >
  /**
   * Traverses the authorized global projection; denied evidence cannot reveal edges or destinations.
   * @capability experimental.positronic.memory.traverse
   * @invoker agent, operator, runtime
   * @input Global Ref, bounded TraversalOptions, Actor
   * @output Authorized edges
   * @example yield* access.traverse({ context: { scope: "global" }, id: "decision-id" }, { depth: 1 }, actor)
   * @adr 0022
   */
  readonly traverse: (
    ref: Schema.Schema.Type<typeof MemoryContracts.Ref>,
    options: MemoryGraph.TraversalOptions,
    actor: Actor,
  ) => Effect.Effect<readonly MemoryGraph.MemoryEdge[], MemoryGraph.MemoryGraphError>
  readonly traverseWithNodes: (
    ref: Schema.Schema.Type<typeof MemoryContracts.Ref>,
    options: MemoryGraph.TraversalOptions,
    actor: Actor,
  ) => Effect.Effect<
    {
      edges: readonly MemoryGraph.MemoryEdge[]
      nodes: readonly { node: MemoryContracts.Node; revision: string }[]
      missingIDs: readonly string[]
      truncated: boolean
    },
    MemoryGraph.MemoryGraphError
  >
  /**
   * Projects authorized contributions before filtering, traversal and visible counts.
   * @capability experimental.positronic.memory.explorer
   * @invoker operator, agent
   * @input global context, ViewFilter, limits, Actor
   * @output authorized subgraph, totals, truncation, cursor
   * @example yield* access.explorer({ context: { scope: "global" }, view: "graph" }, actor)
   * @adr 0022
   */
  readonly explorer: (
    input: MemoryContracts.Explorer,
    actor: Actor,
  ) => Effect.Effect<MemoryContracts.Subgraph, MemoryGraph.MemoryGraphError>
}
export class Service extends Context.Service<Service, Interface>()("@positronic/MemoryAccess") {}
export const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const authority = yield* MemoryRuntime.Storage
    const projects = yield* Projects.Service
    const sessions = yield* Session.Service
    const v2 = yield* SessionStore.Service
    const policy = yield* Policy.Service
    const fs = yield* FSUtil.Service
    const owner = (key: string) =>
      MemoryProjectStorage.resolveOwner(projects, key).pipe(
        Effect.provideService(FSUtil.Service, fs),
        Effect.mapError(() => forbidden("memory project unavailable")),
      )
    const directory = (actor: Actor) =>
      Effect.gen(function* () {
        // Actor is created by server/tool/session code; request bodies never supply it.
        if (actor.directory) return actor.directory
        if (actor.sessionID) {
          const session = yield* v2
            .get(SessionSchema.ID.make(actor.sessionID))
            .pipe(Effect.catch(() => Effect.succeed(undefined)))
          if (session) return session.location.directory
          return yield* sessions.get(SessionID.make(actor.sessionID)).pipe(
            Effect.map((session) => session.directory),
            Effect.mapError(() => forbidden("memory session unavailable")),
          )
        }
        const instance = yield* InstanceRef
        return instance?.directory
      })
    const activeProject = (actor: Actor) =>
      Effect.gen(function* () {
        const sessionV2 = Option.getOrUndefined(yield* Effect.serviceOption(SessionV2.Service))
        const placement = actor.sessionID && sessionV2
          ? yield* sessionV2.placement(SessionSchema.ID.make(actor.sessionID)).pipe(Effect.catch(() => Effect.succeed(undefined)))
          : undefined
        if (placement?.selection === "global") return undefined
        if (placement?.selection === "project") {
          if (!placement.projectKey) return undefined
          return yield* owner(placement.projectKey).pipe(
            Effect.map((value) => value.projectKey),
            Effect.catch(() => Effect.succeed(undefined)),
          )
        }
        const path = yield* directory(actor)
        if (!path) return undefined
        return yield* owner(path).pipe(
          Effect.map((value) => value.projectKey),
          Effect.catch(() => Effect.succeed(undefined)),
        )
      })
    const allowed = (actor: Actor, permission: string, projectPath?: string, projectKey?: string) =>
      policy
        .authorize({
          permission,
          pattern: projectKey ? `project:${projectKey}` : "global",
          projectPath,
          sessionID: actor.sessionID,
          inheritedRules: actor.inheritedRules,
        })
        .pipe(
          Effect.map(
            (decision) =>
              decision.action === "allow" ||
              (decision.action === "ask" &&
                (actor.invoker === "operator" || !!actor.acknowledgedPermissions?.includes(permission))),
          ),
          Effect.mapError(() => forbidden("memory policy unavailable")),
        )
    const principal = Effect.fn("Memory.principal")(function* (actor: Actor) {
      if (actor.invoker === "agent" && !actor.sessionID) return yield* forbidden("memory requires an existing session")
      const owners = yield* projects.owners().pipe(
        Effect.provideService(FSUtil.Service, fs),
        Effect.mapError(() => forbidden("memory project inventory unavailable")),
      )
      const grant = (permission: string) =>
        Effect.gen(function* () {
          const keys = yield* Effect.forEach(owners, (item) =>
            allowed(actor, permission, item.projectRoot, item.projectKey).pipe(
              Effect.map((ok) => (ok ? item.projectKey : undefined)),
            ),
          )
          return {
            projectKeys: keys.filter((key) => key !== undefined).toSorted(),
            sessionIDs: actor.sessionID ? [actor.sessionID] : [],
            global: yield* allowed(actor, permission),
          }
        })
      const read = yield* grant("memory_retrieve")
      const write = yield* grant("memory_upsert")
      const traverse = yield* grant("memory_traverse")
      const provenance = yield* grant("memory_provenance")
      const deleteProjects =
        actor.invoker === "operator"
          ? yield* Effect.forEach(owners, (item) => allowed(actor, "memory_delete", item.projectRoot, item.projectKey))
          : []
      return {
        id: actor.sessionID ? `session:${actor.sessionID}` : actor.invoker,
        authorizationRevision: MemoryGraph.fingerprint([read, write, traverse, provenance, actor.inheritedRules]),
        administrative:
          actor.invoker === "operator" && deleteProjects.every(Boolean) && (yield* allowed(actor, "memory_delete")),
        read,
        write,
        traverse,
        provenance,
      }
    })
    const journalPrincipal = (source: JournalSource.SourceDescription): MemoryEvidence.Principal => {
      const grant = {
        projectKeys: source.projectKey ? [source.projectKey] : [],
        sessionIDs: source.sessionID ? [source.sessionID] : [],
        global: !source.projectKey,
      }
      return {
        id: `journal:${source.sourceId}`,
        authorizationRevision: MemoryGraph.fingerprint([source.sourceId, source.sourceRevision]),
        administrative: false,
        read: grant,
        write: grant,
        traverse: grant,
        provenance: grant,
      }
    }
    const journalOrigin = (source: JournalSource.Identity): MemoryEvidence.Origin => ({
      version: 1,
      kind: "file",
      id: source.sourceId,
      ...(source.projectKey ? { projectKey: source.projectKey } : {}),
      ...(source.sessionID ? { sessionID: source.sessionID } : {}),
      resolution: "verified",
    })
    const journalAccess = (source: JournalSource.SourceDescription): MemoryEvidence.Access => ({
      visibility: source.sessionID ? "session" : source.projectKey ? "project" : "global",
    })
    const journalCommit: Interface["journalCommit"] = (raw, actor, authorizedLinks = []) =>
      Schema.decodeUnknownEffect(JournalSource.Description)(raw, { onExcessProperty: "error" }).pipe(
        Effect.mapError(() => invalid("server journal source contract required")),
        Effect.flatMap((source) =>
          Effect.gen(function* () {
            if (
              source.sourceId !== JournalSource.stableSourceID(source.bundleId, source.noteId) ||
              source.access !== (source.sessionID ? "session" : source.projectKey ? "project" : "global")
            )
              return yield* invalid("journal source identity or access differs")
            const project = source.projectKey ? yield* owner(source.projectKey) : undefined
            if (!(yield* allowed(actor, "journal_source_commit", project?.projectRoot, project?.projectKey)))
              return yield* forbidden("journal source projection requires authorization")
            const storage = yield* authority.global()
            return yield* mutate(storage, (lease) =>
              Effect.gen(function* () {
                const origin = journalOrigin(source)
                const access = journalAccess(source)
                const grants = journalPrincipal(source)
                const domain = `journal/${MemoryGraph.fingerprint(source.bundleId)}`
                const semanticKey = source.noteId
                const memoryNodeID = MemoryEvidence.observationID(origin, domain, semanticKey)
                const evidenceID = MemoryEvidence.evidenceID(origin, source.sourceRevision, "journal-okf-v1")
                const previous = yield* lease.memory.evidence(evidenceID, grants).pipe(
                  Effect.catch((cause) => (cause.reason === "not-found" ? Effect.succeed(undefined) : Effect.fail(cause))),
                )
                const existingOrigin = yield* lease.memory.evidenceForOrigin(origin, grants)
                for (const prior of existingOrigin)
                  if (prior.validity === "valid" && prior.id !== evidenceID)
                    yield* lease.memory.retract(prior.id, prior.revision, grants)
                const now = source.observedAt
                const node: MemoryEvidence.GlobalNode = {
                  id: memoryNodeID,
                  domain,
                  semanticKey,
                  origin,
                  kind: "observation",
                  revision: crypto.randomUUID(),
                  createdAt: now,
                  updatedAt: now,
                }
                const evidence: MemoryEvidence.Evidence = {
                  version: 1,
                  id: evidenceID,
                  revision: crypto.randomUUID(),
                  origin,
                  sourceRevision: source.sourceRevision,
                  fingerprint: MemoryGraph.fingerprint([source.sourceId, source.sourceRevision]),
                  extractorVersion: "journal-okf-v1",
                  observedAt: source.observedAt,
                  validity: "valid",
                  access,
                }
                const metadata = {
                  source: "journal",
                  bundleId: source.bundleId,
                  noteId: source.noteId,
                  sourceRevision: source.sourceRevision,
                  projectKey: source.projectKey ?? "global",
                  title: source.title.slice(0, 256),
                  type: source.metadata["journal.type"] ?? "JournalEntry",
                  labels: source.metadata["journal.labels"] ?? "",
                }
                const supports: MemoryEvidence.Support[] = [
                  {
                    version: 1,
                    id: MemoryEvidence.supportID(evidenceID, { type: "node", nodeID: memoryNodeID }),
                    evidenceID,
                    target: { type: "node", nodeID: memoryNodeID },
                    access,
                    label: source.title.slice(0, 1000),
                    content: source.content,
                    metadata,
                  },
                ]
                for (const link of [...new Set(authorizedLinks)].filter((noteId) => source.links.includes(noteId))) {
                  const targetOrigin = journalOrigin({ ...source, noteId: link, sourceId: JournalSource.stableSourceID(source.bundleId, link) })
                  const targetID = MemoryEvidence.observationID(targetOrigin, domain, link)
                  const target = yield* lease.memory.get(targetID, grants).pipe(
                    Effect.map(() => targetID),
                    Effect.catch(() => Effect.succeed(undefined)),
                  )
                  if (!target) continue
                  const edge = { type: "edge" as const, sourceID: memoryNodeID, targetID, relation: "links-to" }
                  supports.push({
                    version: 1,
                    id: MemoryEvidence.supportID(evidenceID, edge),
                    evidenceID,
                    target: edge,
                    access,
                  })
                }
                const committed = yield* lease.memory.commit({
                  evidence,
                  nodes: previous ? [] : [node],
                  supports,
                  ...(previous ? { expectedRevision: previous.revision } : { ifAbsent: true }),
                }, grants)
                return { evidenceID, memoryNodeID, evidenceRevision: committed.evidenceRevision }
              }),
            )
          }),
        ),
      )
    const journalRetract: Interface["journalRetract"] = (source, actor, reason) =>
      Effect.gen(function* () {
        const parsed = yield* Schema.decodeUnknownEffect(JournalSource.Description)(source, { onExcessProperty: "error" })
          .pipe(Effect.mapError(() => invalid("server journal source contract required")))
        if (!reason.trim() || parsed.sourceId !== JournalSource.stableSourceID(parsed.bundleId, parsed.noteId))
          return yield* invalid("journal source retraction contract required")
        const project = parsed.projectKey ? yield* owner(parsed.projectKey) : undefined
        if (!(yield* allowed(actor, "journal_source_retract", project?.projectRoot, project?.projectKey)))
          return yield* forbidden("journal source retraction requires authorization")
        const origin = journalOrigin(parsed)
        const grants = journalPrincipal(parsed)
        const storage = yield* authority.global()
        return yield* mutate(storage, (lease) =>
          lease.memory.evidenceForOrigin(origin, grants).pipe(
            Effect.flatMap((items) =>
              Effect.forEach(items.filter((item) => item.validity === "valid"), (item) =>
                lease.memory.retract(item.id, item.revision, grants).pipe(Effect.asVoid),
              ).pipe(Effect.as({ retracted: items.filter((item) => item.validity === "valid").length })),
            ),
          ),
        ).pipe(Effect.tap(() => storage.audit({ capability: "experimental.positronic.project.journal.source.retract", sourceId: parsed.sourceId, reason, projectKey: parsed.projectKey, invoker: actor.invoker })))
      })
    const journalConnections: Interface["journalConnections"] = (source, actor) =>
      read(actor, (lease, grants) => {
        const origin = journalOrigin(source)
        const domain = `journal/${MemoryGraph.fingerprint(source.bundleId)}`
        const memoryNodeID = MemoryEvidence.observationID(origin, domain, source.noteId)
        return lease.memory.connections(memoryNodeID, grants)
      })
    const requireGlobal = (ctx: MemoryGraph.MemoryContext) =>
      ctx.scope === "global" && !("projectKey" in ctx) && !("sessionID" in ctx)
        ? Effect.void
        : Effect.fail(invalid("global context required; project/session are provenance, not storage"))
    const authorize: Interface["authorize"] = (ctx, permission, actor) =>
      requireGlobal(ctx).pipe(
        Effect.andThen(
          Effect.gen(function* () {
            if (permission === "memory_retrieve") {
              const grants = yield* principal(actor)
              if (grants.read.global || grants.read.projectKeys.length) return
            }
            if (!(yield* allowed(actor, permission)))
              return yield* forbidden("global memory operation requires authorization")
          }),
        ),
      )
    const read = <A>(
      actor: Actor,
      work: (
        lease: import("./global-storage").GlobalLease,
        grants: MemoryEvidence.Principal,
      ) => Effect.Effect<A, MemoryGraph.MemoryGraphError>,
    ) =>
      Effect.gen(function* () {
        const grants = yield* principal(actor)
        const storage = yield* authority.global()
        return yield* storage.read((lease) =>
          lease
            ? work(lease, grants)
            : Effect.fail(
                new MemoryGraph.MemoryGraphError({ reason: "not-found", message: "global memory is not published" }),
              ),
        )
      })
    const query: Interface["query"] = (input, actor) =>
      requireGlobal(input).pipe(
        Effect.andThen(
          read(actor, (lease, grants) =>
            lease.memory.query(grants, input.filter).pipe(
              Effect.map((page) => ({
                ...page,
                items: page.nodes.map((node) => ({ node, revision: node.revision })),
              })),
            ),
          ),
        ),
      )
    const get: Interface["get"] = (ref, actor) =>
      requireGlobal(ref.context).pipe(
        Effect.andThen(
          read(actor, (lease, grants) =>
            lease.memory.get(ref.id, grants).pipe(Effect.map((node) => ({ node, revision: node.revision }))),
          ),
        ),
      )
    const match: Interface["match"] = (filters, actor) =>
      read(actor, (lease, grants) => lease.memory.match(grants, filters))
    const traverse: Interface["traverse"] = (ref, options, actor) =>
      requireGlobal(ref.context).pipe(
        Effect.andThen(read(actor, (lease, grants) => lease.memory.traverse(ref.id, grants, options))),
      )
    const traverseWithNodes: Interface["traverseWithNodes"] = (ref, options, actor) =>
      requireGlobal(ref.context).pipe(
        Effect.andThen(
          read(actor, (lease, grants) =>
            Effect.gen(function* () {
              const edges = yield* lease.memory.traverse(ref.id, grants, options)
              const ids = [...new Set([ref.id, ...edges.flatMap((edge) => [edge.sourceID, edge.targetID])])]
              const selected = ids.slice(0, 20)
              const nodes = yield* Effect.forEach(selected, (id) =>
                lease.memory.get(id, grants).pipe(Effect.map((node) => ({ node, revision: node.revision }))),
              )
              const visible = new Set(selected)
              return {
                edges: edges.filter((edge) => visible.has(edge.sourceID) && visible.has(edge.targetID)),
                nodes,
                missingIDs: [],
                truncated: ids.length > selected.length || edges.length >= (options.limit ?? 100),
              }
            }),
          ),
        ),
      )
    const validateTarget = (
      lease: import("./global-storage").GlobalLease,
      grants: MemoryEvidence.Principal,
      input: SaveInput,
      id: string,
    ) =>
      Effect.gen(function* () {
        if (input.nodeID) {
          const existing = yield* lease.memory.get(input.nodeID, grants)
          if (existing.kind !== input.kind) return yield* invalid("manual support kind differs from the existing node")
        }
        for (const edge of input.edges ?? []) {
          if (edge.sourceID !== id && edge.targetID !== id)
            return yield* invalid("manual relations must include the saved node")
          const other = edge.sourceID === id ? edge.targetID : edge.sourceID
          yield* lease.memory.get(other, grants)
          yield* lease.memory.traverse(other, grants, { depth: 1, limit: 1 })
        }
      })
    const mutate = <A>(
      storage: import("./global-storage").GlobalStorage,
      work: (lease: import("./global-storage").GlobalLease) => Effect.Effect<A, MemoryGraph.MemoryGraphError>,
    ) =>
      storage.guard(storage.path(".operations.lock")).pipe(
        Effect.andThen(
          withLock(
            storage.root,
            ".operations.lock",
            Effect.gen(function* () {
              const operations = yield* new GlobalGraphOperations(storage).list()
              if (operations.some((op) => op.state === "queued" || op.state === "running"))
                return yield* new MemoryGraph.MemoryGraphError({
                  reason: "busy",
                  message: "global Memory already has an operation",
                })
              yield* storage.guard(storage.path(".global-operation.lock"))
              return yield* withLock(storage.root, ".global-operation.lock", storage.mutate(work), 1)
            }),
            1,
          ),
        ),
      )
    const changeEvidence = (confirmation: Confirmation, actor: Actor) =>
      Effect.gen(function* () {
        if (actor.invoker !== "operator")
          return yield* forbidden("evidence retraction/restore requires operator confirmation")
        yield* Schema.decodeUnknownEffect(MemoryContracts.Confirmation)(confirmation, {
          onExcessProperty: "error",
        }).pipe(Effect.mapError(() => invalid("global evidence confirmation required")))
        const grants = yield* principal(actor)
        const storage = yield* authority.global()
        const evidence = yield* storage.read((lease) =>
          lease
            ? lease.memory.evidence(confirmation.evidenceID, grants)
            : Effect.fail(
                new MemoryGraph.MemoryGraphError({ reason: "not-found", message: "global memory is not published" }),
              ),
        )
        const originOwner = evidence.origin.projectKey ? yield* owner(evidence.origin.projectKey) : undefined
        if (!(yield* allowed(actor, "memory_delete", originOwner?.projectRoot, originOwner?.projectKey)))
          return yield* forbidden("memory evidence retraction requires authorization")
        if (evidence.revision !== confirmation.revision)
          return yield* new MemoryGraph.MemoryGraphError({
            reason: "conflict",
            message: "memory evidence revision changed",
          })
        return yield* mutate(storage, (lease) =>
          Effect.gen(function* () {
            const value = yield* confirmation.action === "delete"
              ? lease.memory.retract(evidence.id, confirmation.revision, grants, true)
              : lease.memory.restore(evidence.id, confirmation.revision, grants)
            return {
              ...value,
              auditFailed: yield* storage.audit({
                capability: `experimental.positronic.memory.${confirmation.action}`,
                evidenceID: evidence.id,
                invoker: actor.invoker,
                result: "committed",
              }),
            }
          }),
        )
      })
    return Service.of({
      context: (_, scope) =>
        scope === "global" ? Effect.succeed(globalContext) : Effect.fail(invalid("global memory context required")),
      activeProject,
      principal,
      journalCommit,
      journalRetract,
      journalConnections,
      authorize,
      query,
      match,
      get,
      traverse,
      traverseWithNodes,
      upsert: (input, actor) =>
        Effect.gen(function* () {
          yield* Schema.decodeUnknownEffect(MemoryContracts.Save)(input, { onExcessProperty: "error" }).pipe(
            Effect.mapError(() => invalid("global manual memory contract required")),
          )
          if ((!input.ifAbsent && !input.expectedRevision) || (input.ifAbsent && input.expectedRevision))
            return yield* invalid("creation requires ifAbsent; update requires evidence expectedRevision")
          if (input.originScope === "global" && !input.acknowledgeGlobal)
            return yield* forbidden("global evidence requires explicit acknowledgement")
          const current = input.originScope === "global" ? undefined : yield* activeProject(actor)
          if (input.originScope !== "global" && !current)
            return yield* forbidden("manual project evidence requires verified active project")
          if (input.originScope === "session" && !actor.sessionID)
            return yield* invalid("session evidence requires current session")
          const origin: MemoryEvidence.Origin = {
            version: 1,
            kind: "manual",
            id: `${actor.sessionID ? `session:${actor.sessionID}` : actor.invoker}:${MemoryGraph.fingerprint(input.key)}`,
            projectKey: current,
            sessionID: actor.sessionID,
            resolution: "verified",
          }
          const access: MemoryEvidence.Access = { visibility: input.originScope }
          const grants = yield* principal(actor)
          const storage = yield* authority.global()
          const domain = `manual/${MemoryEvidence.originID(origin)}`
          const id =
            input.nodeID ??
            (input.kind === "observation"
              ? MemoryEvidence.observationID(origin, domain, input.key)
              : MemoryEvidence.entityID(domain, input.kind, input.key))
          const evidenceID = MemoryEvidence.evidenceID(origin, "manual", "manual-v1")
          const permissionEvidence: MemoryEvidence.Evidence = {
            version: 1,
            id: evidenceID,
            revision: "preflight",
            origin,
            sourceRevision: "manual",
            fingerprint: "preflight",
            extractorVersion: "manual-v1",
            observedAt: new Date().toISOString(),
            validity: "valid",
            access,
          }
          if (
            !MemoryEvidence.permits(permissionEvidence, access, grants, "write") ||
            !MemoryEvidence.permits(permissionEvidence, access, grants, "read")
          )
            return yield* forbidden("manual evidence requires authorized read and write")
          yield* storage.read((lease) =>
            lease
              ? lease.memory.evidence(evidenceID, grants).pipe(
                  Effect.catch((error) =>
                    error.reason === "not-found" ? Effect.succeed(undefined) : Effect.fail(error),
                  ),
                  Effect.flatMap((existing) =>
                    (existing ? input.ifAbsent || existing.revision !== input.expectedRevision : !input.ifAbsent)
                      ? Effect.fail(
                          new MemoryGraph.MemoryGraphError({
                            reason: "conflict",
                            message: "memory evidence revision changed",
                          }),
                        )
                      : Effect.void,
                  ),
                )
              : Effect.fail(
                  new MemoryGraph.MemoryGraphError({ reason: "not-found", message: "global memory is not published" }),
                ),
          )
          yield* storage.read((lease) =>
            lease
              ? validateTarget(lease, grants, input, id)
              : Effect.fail(
                  new MemoryGraph.MemoryGraphError({ reason: "not-found", message: "global memory is not published" }),
                ),
          )
          return yield* mutate(storage, (lease) =>
            Effect.gen(function* () {
              yield* validateTarget(lease, grants, input, id)
              const now = new Date().toISOString()
              const metadata = Object.fromEntries(
                Object.entries(input.metadata ?? {}).filter(
                  ([key]) => !["source", "sessionID", "runID", "evidence", "trusted", "projectKey"].includes(key),
                ),
              )
              const node: MemoryEvidence.GlobalNode = {
                id,
                domain,
                semanticKey: input.key,
                kind: input.kind,
                origin: input.kind === "observation" ? origin : undefined,
                revision: crypto.randomUUID(),
                createdAt: now,
                updatedAt: now,
              }
              const supports: MemoryEvidence.Support[] = [
                {
                  version: 1,
                  id: MemoryEvidence.supportID(evidenceID, { type: "node", nodeID: id }),
                  evidenceID,
                  target: { type: "node", nodeID: id },
                  access,
                  content: input.content,
                  metadata: { ...metadata, source: "manual", key: input.key },
                },
                ...(input.edges ?? []).map((edge): MemoryEvidence.Support => {
                  const target = {
                    type: "edge" as const,
                    sourceID: edge.sourceID,
                    targetID: edge.targetID,
                    relation: edge.relation,
                  }
                  return { version: 1, id: MemoryEvidence.supportID(evidenceID, target), evidenceID, target, access }
                }),
              ]
              const committed = yield* lease.memory.commit(
                {
                  evidence: {
                    version: 1,
                    id: evidenceID,
                    revision: crypto.randomUUID(),
                    origin,
                    sourceRevision: "manual",
                    fingerprint: MemoryGraph.fingerprint([input.content, metadata, input.edges]),
                    extractorVersion: "manual-v1",
                    observedAt: now,
                    validity: "valid",
                    access,
                  },
                  nodes: input.nodeID ? [] : [node],
                  supports,
                  ifAbsent: input.ifAbsent,
                  expectedRevision: input.expectedRevision,
                },
                grants,
              )
              const projected = yield* lease.memory.get(id, grants)
              return {
                node: projected,
                revision: projected.revision,
                evidenceRevision: committed.evidenceRevision,
                auditFailed: yield* storage.audit({
                  capability: "experimental.positronic.memory.upsert",
                  nodeID: id,
                  evidenceID,
                  invoker: actor.invoker,
                  result: "committed",
                }),
              }
            }),
          )
        }),
      delete: (id, revision, confirmation, actor) =>
        confirmation.action !== "delete" || confirmation.evidenceID !== id || confirmation.revision !== revision
          ? Effect.fail(invalid("evidence confirmation differs from request"))
          : changeEvidence(confirmation, actor).pipe(
              Effect.map((value) => ({ deleted: true, auditFailed: value.auditFailed })),
            ),
      restore: (confirmation, actor) =>
        confirmation.action !== "restore"
          ? Effect.fail(invalid("restore confirmation required"))
          : changeEvidence(confirmation, actor).pipe(
              Effect.map((value) => ({ restored: true, auditFailed: value.auditFailed })),
            ),
      suppressions: (ctx, actor, options = {}) =>
        requireGlobal(ctx).pipe(
          Effect.andThen(
            read(actor, (lease, grants) =>
              Effect.gen(function* () {
                if (actor.invoker !== "operator") return yield* forbidden("suppression review requires operator")
                const items = (yield* lease.memory.evidenceInventory(grants))
                  .filter((item) => item.validity === "retracted" && item.suppressed)
                  .toSorted((a, b) => a.id.localeCompare(b.id))
                const revision = MemoryGraph.fingerprint([lease.manifest.generation, grants, items])
                const limit = options.limit ?? 50
                if (!Number.isInteger(limit) || limit < 1 || limit > 100)
                  return yield* invalid("suppression page limit must be 1..100")
                const offset = options.cursor
                  ? yield* Effect.try({
                      try: () => {
                        const decoded = Schema.decodeUnknownSync(
                          Schema.Struct({ revision: Schema.String, offset: Schema.Int }),
                        )(JSON.parse(Buffer.from(options.cursor!, "base64url").toString()))
                        if (decoded.revision !== revision || decoded.offset < 0 || decoded.offset > items.length)
                          throw new MemoryGraph.MemoryGraphError({
                            reason: "conflict",
                            message: "suppression cursor changed",
                          })
                        return decoded.offset
                      },
                      catch: MemoryGraph.failure,
                    })
                  : 0
                const truncated = offset + limit < items.length
                return {
                  items: items.slice(offset, offset + limit),
                  revision,
                  truncated,
                  nextCursor: truncated
                    ? Buffer.from(JSON.stringify({ revision, offset: offset + limit })).toString("base64url")
                    : undefined,
                }
              }),
            ),
          ),
        ),
      explorer: (input, actor) =>
        requireGlobal(input.context).pipe(
          Effect.andThen(
            read(actor, (lease, grants) =>
              Effect.gen(function* () {
                const nodeLimit = Math.min(input.nodeLimit ?? 15, 100)
                const edgeLimit = Math.min(input.edgeLimit ?? 20, 200)
                if (!Number.isInteger(nodeLimit) || !Number.isInteger(edgeLimit) || nodeLimit < 1 || edgeLimit < 1)
                  return yield* invalid("invalid explorer limits")
                const page = yield* lease.memory.query(grants, {
                  ...input.filter,
                  limit: input.center ? 1000 : nodeLimit,
                  cursor: input.cursor ?? input.filter?.cursor,
                })
                const relation = input.center
                  ? yield* lease.memory.traverse(input.center, grants, {
                      direction: input.direction,
                      depth: 1,
                      limit: edgeLimit,
                    })
                  : page.edges
                const ids = input.center
                  ? new Set([input.center, ...relation.flatMap((edge) => [edge.sourceID, edge.targetID])])
                  : undefined
                const nodes = page.nodes.filter((node) => !ids || ids.has(node.id)).slice(0, nodeLimit)
                const visible = new Set(nodes.map((node) => node.id))
                const edges = relation
                  .filter((edge) => visible.has(edge.sourceID) && visible.has(edge.targetID))
                  .slice(0, edgeLimit)
                return {
                  nodes,
                  edges,
                  authorizedTotal: page.authorizedTotal,
                  filteredTotal: page.filteredTotal,
                  visibleNodes: nodes.length,
                  visibleEdges: edges.length,
                  revision: page.revision,
                  truncated: page.truncated || relation.length > edges.length || (!!ids && ids.size > nodes.length),
                  nextCursor: page.nextCursor,
                }
              }),
            ),
          ),
        ),
    })
  }),
)
export const node = makeGlobalNode({
  service: Service,
  layer,
  deps: [MemoryRuntime.node, Projects.node, Session.node, SessionStore.node, Policy.node, FSUtil.node],
})
export * as MemoryAccess from "./access"
