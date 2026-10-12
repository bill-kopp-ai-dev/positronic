import { appendFile, mkdir } from "node:fs/promises"
import { join } from "node:path"
import { Context, Effect, Layer } from "effect"
import { makeGlobalNode } from "@opencode-ai/core/effect/app-node"
import { FSUtil } from "@opencode-ai/core/fs-util"
import { MemoryGraph } from "@positronic/memory-graphify"
import { Projects } from "@positronic/projects"
import { Policy } from "@positronic/policy-hierarchy"
import { Session } from "@/session/session"
import { SessionID } from "@/session/schema"
import { MemoryRuntime } from "./runtime"
import { MemoryProjectStorage } from "./project-storage"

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
export interface SaveInput {
  readonly ref: MemoryGraph.MemoryRef
  readonly kind: MemoryGraph.MemoryNodeKind
  readonly content: string
  readonly metadata?: MemoryGraph.MemoryMetadata
  readonly edges?: readonly MemoryGraph.MemoryEdge[]
  readonly expectedRevision?: string
  readonly ifAbsent?: boolean
  readonly acknowledgeGlobal?: boolean
}
export interface Confirmation {
  readonly action: "delete" | "restore"
  readonly ref: MemoryGraph.MemoryRef
  readonly revision: string
  readonly acknowledgeGlobal?: boolean
}
const forbidden = (message: string) => new MemoryGraph.MemoryGraphError({ reason: "forbidden", message })
export interface Suppression {
  readonly ref: MemoryGraph.MemoryRef
  readonly revision: string
  readonly createdAt: string
}
export interface Interface {
  /** Reads bounded traversal destinations and revisions from one project generation. */
  readonly traverseWithNodes: (
    ref: MemoryGraph.MemoryRef,
    options: MemoryGraph.TraversalOptions,
    actor: Actor,
  ) => Effect.Effect<
    {
      edges: readonly MemoryGraph.MemoryEdge[]
      nodes: readonly { node: MemoryGraph.MemoryNode; revision: string }[]
      missingIDs: readonly string[]
      truncated: boolean
    },
    MemoryGraph.MemoryGraphError
  >
  readonly context: (
    actor: Actor,
    scope: MemoryGraph.MemoryScope,
  ) => Effect.Effect<MemoryGraph.MemoryContext, MemoryGraph.MemoryGraphError>
  readonly authorize: (
    context: MemoryGraph.MemoryContext,
    permission: string,
    actor: Actor,
  ) => Effect.Effect<void, MemoryGraph.MemoryGraphError>
  readonly query: (
    query: MemoryGraph.PageQuery,
    actor: Actor,
  ) => Effect.Effect<MemoryGraph.MemoryPage, MemoryGraph.MemoryGraphError>
  readonly get: (
    ref: MemoryGraph.MemoryRef,
    actor: Actor,
  ) => Effect.Effect<{ node: MemoryGraph.MemoryNode; revision: string }, MemoryGraph.MemoryGraphError>
  readonly upsert: (
    input: SaveInput,
    actor: Actor,
  ) => Effect.Effect<
    { node: MemoryGraph.MemoryNode; revision: string; auditFailed: boolean },
    MemoryGraph.MemoryGraphError
  >
  readonly delete: (
    ref: MemoryGraph.MemoryRef,
    revision: string,
    confirmation: Confirmation,
    actor: Actor,
  ) => Effect.Effect<{ deleted: boolean; auditFailed: boolean }, MemoryGraph.MemoryGraphError>
  /**
   * Restores a single authorized suppression after explicit contextual confirmation.
   * @capability experimental.positronic.memory.restore
   * @invoker operator
   * @input Confirmation + Actor
   * @output { restored }
   * @example yield* access.restore(confirmation, operator)
   * @adr 0021
   */
  readonly restore: (
    confirmation: Confirmation,
    actor: Actor,
  ) => Effect.Effect<{ restored: boolean; auditFailed: boolean }, MemoryGraph.MemoryGraphError>
  /**
   * Pages authorized operator suppressions; no automatic recreation is promised.
   * @capability experimental.positronic.memory.suppressions
   * @invoker operator
   * @input MemoryContext, Actor, {limit?, cursor?}
   * @output { items, revision, truncated, nextCursor? }
   * @example yield* access.suppressions(context, operator)
   * @adr 0021
   */
  readonly suppressions: (
    context: MemoryGraph.MemoryContext,
    actor: Actor,
    options?: { limit?: number; cursor?: string },
  ) => Effect.Effect<
    { items: readonly Suppression[]; truncated: boolean; nextCursor?: string; revision: string },
    MemoryGraph.MemoryGraphError
  >
  readonly traverse: (
    ref: MemoryGraph.MemoryRef,
    options: MemoryGraph.TraversalOptions,
    actor: Actor,
  ) => Effect.Effect<readonly MemoryGraph.MemoryEdge[], MemoryGraph.MemoryGraphError>
  /**
   * Returns a contextual subgraph bounded to 15 nodes and 20 edges, independent of terminal layout.
   * @capability experimental.positronic.memory.explorer
   * @invoker operator
   * @input { context, center?, view, nodeLimit?, edgeLimit?, cursor? }, Actor
   * @output { nodes, edges, revision, truncated, nextCursor? }
   * @example yield* access.explorer({ context, center: "fact", view: "graph" }, operator)
   * @adr 0021
   */
  readonly explorer: (
    input: {
      context: MemoryGraph.MemoryContext
      center?: string
      view: string
      nodeLimit?: number
      edgeLimit?: number
      cursor?: string
      direction?: "both" | "inbound" | "outbound"
    },
    actor: Actor,
  ) => Effect.Effect<
    {
      nodes: readonly MemoryGraph.MemoryNode[]
      edges: readonly MemoryGraph.MemoryEdge[]
      truncated: boolean
      nextCursor?: string
      revision: string
    },
    MemoryGraph.MemoryGraphError
  >
}
export class Service extends Context.Service<Service, Interface>()("@positronic/MemoryAccess") {}
const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const storage = yield* MemoryRuntime.Storage
    const projects = yield* Projects.Service
    const sessions = yield* Session.Service
    const policy = yield* Policy.Service
    const fs = yield* FSUtil.Service
    const project = (key: string) =>
      MemoryProjectStorage.resolveOwner(projects, key).pipe(
        Effect.provideService(FSUtil.Service, fs),
        Effect.mapError(() => forbidden("memory project is unavailable")),
      )
    const context = Effect.fn("Memory.context")(function* (actor: Actor, scope: MemoryGraph.MemoryScope) {
      if (scope === "global") return yield* forbidden("Global Memory is unavailable; select a registered project")
      if (!actor.sessionID) return yield* forbidden("project memory requires session context")
      const directory =
        actor.directory ??
        (yield* sessions.get(SessionID.make(actor.sessionID)).pipe(
          Effect.map((session) => session.directory),
          Effect.mapError(() => forbidden("session unavailable")),
        ))
      const current = yield* project(directory)
      return scope === "project"
        ? { scope, projectKey: current.projectKey }
        : { scope, projectKey: current.projectKey, sessionID: actor.sessionID }
    })
    const authorize = Effect.fn("Memory.authorize")(function* (
      ctx: MemoryGraph.MemoryContext,
      permission: string,
      actor: Actor,
    ) {
      if (ctx.scope === "global") return yield* forbidden("Global Memory is unavailable; select a registered project")
      const invalid = MemoryGraph.contextFor(ctx)
      if (invalid instanceof MemoryGraph.MemoryGraphError) return yield* invalid
      if (actor.invoker === "agent") {
        const actual = yield* context(actor, ctx.scope)
        if (
          MemoryGraph.identity({ context: actual, id: "context" }) !==
          MemoryGraph.identity({ context: ctx, id: "context" })
        )
          return yield* forbidden("memory context differs from the current session")
      }
      const owner = yield* project(ctx.projectKey)
      const decision = yield* policy
        .authorize({
          permission,
          pattern: `${ctx.scope}:${ctx.projectKey}`,
          projectPath: owner?.projectRoot,
          sessionID: actor.sessionID,
          inheritedRules: actor.inheritedRules,
        })
        .pipe(Effect.mapError(() => forbidden("memory policy unavailable")))
      if (
        decision.action === "deny" ||
        (decision.action === "ask" &&
          actor.invoker !== "operator" &&
          !actor.acknowledgedPermissions?.includes(permission))
      )
        return yield* forbidden("memory operation requires authorization")
    })
    const audit = (capability: string, ref: MemoryGraph.MemoryRef, actor: Actor, started: number) =>
      storage
        .context(ref.context)
        .pipe(
          Effect.flatMap((local) =>
            local.guard(local.path("audit.jsonl")).pipe(
              Effect.andThen(
                Effect.tryPromise({
                  try: async () => {
                    const path = local.path("audit.jsonl")
                    await mkdir(local.root, { recursive: true, mode: 0o700 })
                    await appendFile(
                      path,
                      JSON.stringify({
                        ts: new Date().toISOString(),
                        capability,
                        ref,
                        invoker: actor.invoker,
                        sessionID: actor.sessionID ?? actor.dream?.sessionID,
                        runID: actor.dream?.runID,
                        result: "committed",
                        correlationID: crypto.randomUUID(),
                        durationMs: Date.now() - started,
                      }) + "\n",
                      { mode: 0o600 },
                    )
                    return false
                  },
                  catch: () => true,
                }),
              ),
            ),
          ),
        )
        .pipe(Effect.catch(() => Effect.succeed(true)))
    const confirm = (
      ref: MemoryGraph.MemoryRef,
      revision: string,
      value: Confirmation,
      action: Confirmation["action"],
      actor: Actor,
    ) => {
      if (
        actor.invoker !== "operator" ||
        value.action !== action ||
        MemoryGraph.identity(value.ref) !== MemoryGraph.identity(ref) ||
        value.revision !== revision ||
        (ref.context.scope === "global" && !value.acknowledgeGlobal)
      )
        return Effect.fail(forbidden("contextual confirmation required"))
      return Effect.void
    }
    const build = (
      memory: MemoryGraph.Interface,
      store: import("./dream-store").DreamStore,
      generation: string,
    ): Interface => {
      const query: Interface["query"] = (input) => memory.query(input)
      const get: Interface["get"] = (ref) => memory.get(ref)
      const traverse: Interface["traverse"] = (ref, options) => memory.traverse(ref, options)
      return Service.of({
        context,
        authorize,
        query,
        get,
        traverse,
        traverseWithNodes: (ref, options) =>
          Effect.gen(function* () {
            const edges = yield* memory.traverse(ref, options)
            const ids = [...new Set([ref.id, ...edges.flatMap((edge) => [edge.sourceID, edge.targetID])])]
            const selected = ids.slice(0, 20)
            const results = yield* Effect.forEach(selected, (id) =>
              memory
                .get({ context: ref.context, id })
                .pipe(
                  Effect.catch((cause) =>
                    cause.reason === "not-found" ? Effect.succeed(undefined) : Effect.fail(cause),
                  ),
                ),
            )
            return {
              edges,
              nodes: results.filter((node): node is NonNullable<typeof node> => !!node),
              missingIDs: selected.filter((_, index) => !results[index]),
              truncated: ids.length > selected.length || edges.length >= (options.limit ?? 100),
            }
          }),
        upsert: Effect.fn("Memory.publicUpsert")(function* (input, actor) {
          const started = Date.now()
          yield* authorize(input.ref.context, "memory_upsert", actor)
          if ((!input.ifAbsent && !input.expectedRevision) || (input.ifAbsent && input.expectedRevision))
            return yield* new MemoryGraph.MemoryGraphError({
              reason: "invalid-input",
              message: "creation requires ifAbsent; update requires expectedRevision",
            })
          if (input.ref.context.scope === "global" && !input.acknowledgeGlobal)
            return yield* forbidden("global memory requires explicit acknowledgement")
          const metadata = Object.fromEntries(
            Object.entries(input.metadata ?? {}).filter(
              ([key]) =>
                ![
                  "source",
                  "sessionID",
                  "runID",
                  "evidence",
                  "trusted",
                  "derivedSource",
                  "suggestionID",
                  "sourceProjects",
                ].includes(key),
            ),
          )
          const previous = input.expectedRevision ? yield* memory.get(input.ref) : undefined
          const derived =
            previous?.node.metadata?.source === "dream" || previous?.node.metadata?.derivedSource === "dream"
          const now = new Date().toISOString()
          const node = yield* memory.upsert(
            {
              ...input.ref.context,
              id: input.ref.id,
              kind: input.kind,
              content: input.content,
              metadata: {
                ...metadata,
                ...(actor.promotion ?? {}),
                ...(derived ? { derivedSource: "dream" } : {}),
                source: actor.invoker === "runtime" && actor.dream ? "dream" : actor.invoker,
                ...(actor.invoker === "runtime" ? actor.dream : {}),
                ...(actor.sessionID ? { sessionID: actor.sessionID } : {}),
              },
              edges: input.edges,
              createdAt: now,
              updatedAt: now,
            },
            { ifAbsent: input.ifAbsent, expectedRevision: input.expectedRevision },
          )
          return {
            node,
            revision: MemoryGraph.revision(node),
            auditFailed: yield* audit("experimental.positronic.memory.upsert", input.ref, actor, started),
          }
        }),
        delete: Effect.fn("Memory.publicDelete")(function* (ref, revision, confirmation, actor) {
          const started = Date.now()
          yield* confirm(ref, revision, confirmation, "delete", actor)
          yield* authorize(ref.context, "memory_delete", actor)
          const raw = yield* Effect.try({
            try: () => MemoryProjectStorage.rawRevision(revision, generation),
            catch: MemoryGraph.failure,
          })
          const existing = yield* memory.get(ref)
          if (existing.revision !== revision)
            return yield* new MemoryGraph.MemoryGraphError({ reason: "conflict", message: "memory revision changed" })
          if (existing.node.metadata?.source === "dream" || existing.node.metadata?.derivedSource === "dream")
            yield* store.change((state) => ({
              state: {
                ...state,
                suppressions: [
                  ...state.suppressions.filter((item) => MemoryGraph.identity(item.ref) !== MemoryGraph.identity(ref)),
                  { ref, revision: raw, createdAt: new Date().toISOString(), pending: true },
                ],
              },
              value: undefined,
            }))
          yield* memory.delete(ref, revision).pipe(
            Effect.tapError((error) =>
              error.reason === "conflict"
                ? store.change((state) => ({
                    state: {
                      ...state,
                      suppressions: state.suppressions.filter(
                        (item) => MemoryGraph.identity(item.ref) !== MemoryGraph.identity(ref) || item.revision !== raw,
                      ),
                    },
                    value: undefined,
                  }))
                : Effect.void,
            ),
          )
          if (existing.node.metadata?.source === "dream" || existing.node.metadata?.derivedSource === "dream")
            yield* store.change((state) => ({
              state: {
                ...state,
                suppressions: state.suppressions.map((item) =>
                  MemoryGraph.identity(item.ref) === MemoryGraph.identity(ref) && item.revision === raw
                    ? { ...item, pending: false }
                    : item,
                ),
              },
              value: undefined,
            }))
          return {
            deleted: true,
            auditFailed: yield* audit("experimental.positronic.memory.delete", ref, actor, started),
          }
        }),
        restore: Effect.fn("Memory.restore")(function* (confirmation, actor) {
          yield* confirm(confirmation.ref, confirmation.revision, confirmation, "restore", actor)
          yield* authorize(confirmation.ref.context, "memory_delete", actor)
          const raw = yield* Effect.try({
            try: () => MemoryProjectStorage.rawRevision(confirmation.revision, generation),
            catch: MemoryGraph.failure,
          })
          const result = yield* store.change((state) => {
            const found = state.suppressions.find(
              (item) => MemoryGraph.identity(item.ref) === MemoryGraph.identity(confirmation.ref),
            )
            if (!found || found.revision !== raw)
              throw new MemoryGraph.MemoryGraphError({ reason: "conflict", message: "suppression changed" })
            return {
              state: { ...state, suppressions: state.suppressions.filter((item) => item !== found) },
              value: { restored: true },
            }
          })
          return {
            ...result,
            auditFailed: yield* audit("experimental.positronic.memory.restore", confirmation.ref, actor, Date.now()),
          }
        }),
        suppressions: (context, actor, options = {}) =>
          Effect.gen(function* () {
            const query = { ...context, limit: options.limit ?? 50, cursor: options.cursor }
            const invalid = MemoryGraph.validateQuery(query)
            if (invalid) return yield* invalid
            if (query.limit > 100)
              return yield* new MemoryGraph.MemoryGraphError({
                reason: "invalid-input",
                message: "suppression page limit is 100",
              })
            const items = (yield* store.read()).suppressions
              .filter(
                (item) =>
                  MemoryGraph.identity({ context: item.ref.context, id: "context" }) ===
                  MemoryGraph.identity({ context, id: "context" }),
              )
              .map((item) => ({ ...item, revision: MemoryProjectStorage.bindRevision(item.revision, generation) }))
            const page = yield* Effect.try({
              try: () =>
                MemoryGraph.page(
                  items.map((item) => ({
                    ...context,
                    id: item.ref.id,
                    content: "suppressed",
                    kind: "observation" as const,
                    revision: item.revision,
                    createdAt: item.createdAt,
                    updatedAt: item.createdAt,
                  })),
                  query,
                ),
              catch: MemoryGraph.failure,
            })
            return {
              ...page,
              items: page.items.map((item) => items.find((suppression) => suppression.ref.id === item.node.id)!),
            }
          }),
        explorer: Effect.fn("Memory.explorer")(function* (input, actor) {
          const nodeLimit = Math.min(input.nodeLimit ?? 15, 15)
          const edgeLimit = Math.min(input.edgeLimit ?? 20, 20)
          if (!Number.isInteger(nodeLimit) || !Number.isInteger(edgeLimit) || nodeLimit < 2 || edgeLimit < 1)
            return yield* new MemoryGraph.MemoryGraphError({
              reason: "invalid-input",
              message: "invalid subgraph limits",
            })
          if (!input.center) {
            const page = yield* memory.query({ ...input.context, limit: nodeLimit, cursor: input.cursor })
            const nodes = page.items.map((item) => item.node)
            const local = nodes
              .flatMap((node) => node.edges ?? [])
              .filter((edge) => nodes.some((node) => node.id === edge.targetID))
            const edges = local.slice(0, edgeLimit)
            return {
              nodes: nodes.map((node) => ({ ...node, edges: edges.filter((edge) => edge.sourceID === node.id) })),
              edges,
              truncated: page.truncated || local.length > edgeLimit,
              nextCursor: page.nextCursor,
              revision: page.revision,
            }
          }
          const center = { context: input.context, id: input.center }
          const node = yield* memory.get(center)
          const edges = yield* memory.traverse(center, { depth: 1, limit: 1000, direction: input.direction })
          const contextPage = yield* memory.query({ ...input.context, limit: 1 })
          const snapshot = MemoryGraph.fingerprint([center, node.revision, edges, contextPage.revision])
          const filters = MemoryGraph.fingerprint({ ...input, cursor: undefined })
          const offset = input.cursor
            ? yield* Effect.try({
                try: () => {
                  const value = JSON.parse(Buffer.from(input.cursor!, "base64url").toString()) as {
                    snapshot: string
                    filters: string
                    offset: number
                  }
                  if (
                    value.snapshot !== snapshot ||
                    value.filters !== filters ||
                    !Number.isInteger(value.offset) ||
                    value.offset < 0
                  )
                    throw new MemoryGraph.MemoryGraphError({ reason: "conflict", message: "subgraph cursor changed" })
                  return value.offset
                },
                catch: MemoryGraph.failure,
              })
            : 0
          const ids = [...new Set(edges.flatMap((edge) => [edge.sourceID, edge.targetID]))]
            .filter((id) => id !== input.center)
            .toSorted()
          const selected = ids.slice(offset, offset + nodeLimit - 1)
          const neighbors = yield* Effect.forEach(selected, (id) =>
            memory.get({ context: input.context, id }).pipe(
              Effect.map((item) => item.node),
              Effect.catch((error) => (error.reason === "not-found" ? Effect.succeed(undefined) : Effect.fail(error))),
            ),
          )
          const nodes = [node.node, ...neighbors.filter((node): node is MemoryGraph.MemoryNode => !!node)]
          const allEdges = [
            ...new Map(
              [...edges, ...nodes.flatMap((node) => node.edges ?? [])].map((edge) => [
                MemoryGraph.fingerprint(edge),
                edge,
              ]),
            ).values(),
          ]
          const local = allEdges.filter(
            (edge) =>
              nodes.some((node) => node.id === edge.sourceID) && nodes.some((node) => node.id === edge.targetID),
          )
          const more = offset + selected.length < ids.length
          const boundedEdges = local.slice(0, edgeLimit)
          return {
            nodes: nodes.map((node) => ({ ...node, edges: boundedEdges.filter((edge) => edge.sourceID === node.id) })),
            edges: boundedEdges,
            truncated: more || edges.length === 1000 || local.length > edgeLimit,
            revision: snapshot,
            ...(more && selected.length
              ? {
                  nextCursor: Buffer.from(
                    JSON.stringify({ snapshot, filters, offset: offset + selected.length }),
                  ).toString("base64url"),
                }
              : {}),
          }
        }),
      })
    }
    const use = <A>(
      ctx: MemoryGraph.MemoryContext,
      permission: string,
      actor: Actor,
      write: boolean,
      initialize: boolean,
      work: (api: Interface) => Effect.Effect<A, MemoryGraph.MemoryGraphError>,
    ) =>
      authorize(ctx, permission, actor).pipe(
        Effect.andThen(storage.context(ctx)),
        Effect.flatMap((local) => {
          const action = (lease: import("./project-storage").Lease) =>
            work(build(lease.memory, lease.store, lease.manifest.generation ?? "absent-v1"))
          return write ? local.mutate(action, initialize) : local.read(action)
        }),
      )
    return Service.of({
      context,
      authorize,
      query: (input, actor) =>
        use(input as MemoryGraph.MemoryContext, "memory_retrieve", actor, false, false, (api) =>
          api.query(input, actor),
        ),
      get: (ref, actor) => use(ref.context, "memory_retrieve", actor, false, false, (api) => api.get(ref, actor)),
      traverse: (ref, options, actor) =>
        use(ref.context, "memory_traverse", actor, false, false, (api) => api.traverse(ref, options, actor)),
      traverseWithNodes: (ref, options, actor) =>
        authorize(ref.context, "memory_retrieve", actor).pipe(
          Effect.andThen(
            use(ref.context, "memory_traverse", actor, false, false, (api) =>
              api.traverseWithNodes(ref, options, actor),
            ),
          ),
        ),
      upsert: (input, actor) =>
        use(input.ref.context, "memory_upsert", actor, true, true, (api) => api.upsert(input, actor)),
      delete: (ref, revision, confirmation, actor) =>
        use(ref.context, "memory_delete", actor, true, false, (api) => api.delete(ref, revision, confirmation, actor)),
      restore: (confirmation, actor) =>
        use(confirmation.ref.context, "memory_delete", actor, true, false, (api) => api.restore(confirmation, actor)),
      suppressions: (ctx, actor, options) =>
        use(ctx, "memory_retrieve", actor, false, false, (api) => api.suppressions(ctx, actor, options)),
      explorer: (input, actor) =>
        use(input.context, "memory_retrieve", actor, false, false, (api) => api.explorer(input, actor)),
    })
  }),
)
export const node = makeGlobalNode({
  service: Service,
  layer,
  deps: [MemoryRuntime.node, Projects.node, Session.node, Policy.node, FSUtil.node],
})
export * as MemoryAccess from "./access"
