import { mkdir, readdir, rename, rm, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { Effect, Schema } from "effect"
import type { MemoryGraph } from "./adapter"
import { contextFor, MemoryEdge, MemoryGraphError, MemoryNode, publicEdge, publicID, storageEdge, storageID, type RetrievalQuery, type TraversalOptions, validateNode, validateQuery, validateTraversal } from "./schema"

const GraphDocument = Schema.Struct({
  directed: Schema.Literal(true),
  multigraph: Schema.Literal(false),
  graph: Schema.Struct({ format: Schema.Literal("positronic-memory-v1") }),
  nodes: Schema.Array(MemoryNode),
  links: Schema.Array(MemoryEdge),
})
type GraphDocument = Schema.Schema.Type<typeof GraphDocument>

const emptyGraph = (): GraphDocument => ({ directed: true, multigraph: false, graph: { format: "positronic-memory-v1" }, nodes: [], links: [] })

export class GraphifyAdapter implements MemoryGraph {
  constructor(private readonly root: string, private readonly maxContexts: number) {}

  retrieve(query: RetrievalQuery): Effect.Effect<readonly MemoryNode[], MemoryGraphError> {
    const invalid = validateQuery(query)
    if (invalid) return Effect.fail(invalid)
    const context = contextFor(query)
    if (context instanceof MemoryGraphError) return Effect.fail(context)
    return this.read(context).pipe(
      Effect.map((graph) =>
        graph.nodes
          .filter((node) => matches(node, query))
          .slice(0, query.limit ?? 50)
          .map((node) => ({ ...node, id: publicID(node.id), edges: graph.links.filter((edge) => edge.sourceID === node.id).map(publicEdge) })),
      ),
    )
  }

  upsert(node: MemoryNode): Effect.Effect<MemoryNode, MemoryGraphError> {
    const invalid = validateNode(node)
    if (invalid) return Effect.fail(invalid)
    const context = contextFor(node)
    if (context instanceof MemoryGraphError) return Effect.fail(context)
    const self = this
    return this.withWriteLock(Effect.gen(function* () {
      yield* self.ensureContext(context)
      const graph = yield* self.read(context)
      const stored = { ...node, id: storageID(node), edges: undefined }
      const next: GraphDocument = {
        ...graph,
        nodes: [...graph.nodes.filter((item) => item.id !== stored.id), stored],
        links: [...graph.links.filter((edge) => edge.sourceID !== stored.id), ...(node.edges ?? []).map((edge) => storageEdge(node, edge))],
      }
      yield* self.write(context, next)
      return node
    }))
  }

  delete(id: string): Effect.Effect<void, MemoryGraphError> {
    if (!id.trim()) return Effect.fail(new MemoryGraphError({ reason: "invalid-input", message: "memory id must not be empty" }))
    const self = this
    return this.withWriteLock(Effect.gen(function* () {
      const contexts = yield* self.contexts()
      const graph = yield* Effect.forEach(contexts, (context) => self.read(context).pipe(Effect.map((value) => [context, value] as const)))
      const match = graph.find(([, value]) => value.nodes.some((node) => publicID(node.id) === id))
      if (!match) return yield* new MemoryGraphError({ reason: "not-found", message: `memory node not found: ${id}` })
      const stored = match[1].nodes.find((node) => publicID(node.id) === id)!
      yield* self.write(match[0], {
        ...match[1],
        nodes: match[1].nodes.filter((node) => node.id !== stored.id),
        links: match[1].links.filter((edge) => edge.sourceID !== stored.id && edge.targetID !== stored.id),
      })
    }))
  }

  traverse(start: string, options: TraversalOptions): Effect.Effect<readonly MemoryEdge[], MemoryGraphError> {
    const invalid = validateTraversal(options)
    if (invalid) return Effect.fail(invalid)
    const self = this
    return Effect.gen(function* () {
      const contexts = yield* self.contexts()
      const graphs = yield* Effect.forEach(contexts, (context) => self.read(context))
      const graph = graphs.find((value) => value.nodes.some((node) => publicID(node.id) === start))
      if (!graph) return yield* new MemoryGraphError({ reason: "not-found", message: `memory node not found: ${start}` })
      const stored = graph.nodes.find((node) => publicID(node.id) === start)!
      return traverse(graph.links, stored.id, options).map(publicEdge)
    })
  }

  private path(context: string): string {
    return join(this.root, context, "graph.json")
  }

  private read(context: string): Effect.Effect<GraphDocument, MemoryGraphError> {
    const path = this.path(context)
    return Effect.tryPromise({
      try: async () => (await Bun.file(path).exists()) ? Bun.file(path).json() : emptyGraph(),
      catch: (cause) => new MemoryGraphError({ reason: "io", path, message: message(cause) }),
    }).pipe(
      Effect.flatMap((value) =>
        Schema.decodeUnknownEffect(GraphDocument)(value).pipe(
          Effect.mapError(() => new MemoryGraphError({ reason: "io", path, message: "invalid Graphify memory graph" })),
        ),
      ),
    )
  }

  private write(context: string, graph: GraphDocument): Effect.Effect<void, MemoryGraphError> {
    const path = this.path(context)
    return Effect.tryPromise({
      try: async () => {
        await mkdir(dirname(path), { recursive: true, mode: 0o700 })
        const temporary = join(dirname(path), `.${crypto.randomUUID()}.tmp`)
        await writeFile(temporary, JSON.stringify(graph, null, 2) + "\n", { mode: 0o600 })
        await rename(temporary, path)
      },
      catch: (cause) => new MemoryGraphError({ reason: "io", path, message: message(cause) }),
    })
  }

  private contexts(): Effect.Effect<readonly string[], MemoryGraphError> {
    return Effect.tryPromise({
      try: async () => {
        const entries = await readdir(this.root, { withFileTypes: true }).catch(() => [])
        return entries.filter((entry) => entry.isDirectory() && entry.name !== ".write.lock").map((entry) => entry.name).toSorted()
      },
      catch: (cause) => new MemoryGraphError({ reason: "io", path: this.root, message: message(cause) }),
    })
  }

  private ensureContext(context: string): Effect.Effect<void, MemoryGraphError> {
    if (context === "global") return Effect.void
    return this.contexts().pipe(
      Effect.flatMap((contexts) => contexts.includes(context) || contexts.filter((item) => item !== "global").length < this.maxContexts
        ? Effect.void
        : Effect.fail(new MemoryGraphError({ reason: "context-limit", message: `Graphify context limit reached (${this.maxContexts})` }))),
    )
  }

  private withWriteLock<A>(effect: Effect.Effect<A, MemoryGraphError>): Effect.Effect<A, MemoryGraphError> {
    const self = this
    const path = join(self.root, ".write.lock")
    return Effect.gen(function* () {
      yield* Effect.tryPromise({
        try: async () => {
          await mkdir(self.root, { recursive: true, mode: 0o700 })
          for (let attempt = 0; attempt < 100; attempt++) {
            try {
              await mkdir(path, { mode: 0o700 })
              return
            } catch (cause) {
              if (!isAlreadyExists(cause)) throw cause
              await Bun.sleep(10)
            }
          }
          throw new Error("Graphify memory is busy")
        },
        catch: (cause) => new MemoryGraphError({ reason: "io", path, message: message(cause) }),
      })
      return yield* Effect.ensuring(
        effect,
        Effect.tryPromise({
          try: () => rm(path, { recursive: true, force: true }),
          catch: (cause) => new MemoryGraphError({ reason: "io", path, message: message(cause) }),
        }).pipe(Effect.catch(() => Effect.void)),
      )
    })
  }
}

function matches(node: MemoryNode, query: RetrievalQuery): boolean {
  if (node.scope !== query.scope) return false
  if (node.projectKey !== query.projectKey || node.sessionID !== query.sessionID) return false
  if (query.kinds && !query.kinds.includes(node.kind)) return false
  return !query.text || `${node.content} ${Object.values(node.metadata ?? {}).join(" ")}`.toLowerCase().includes(query.text.toLowerCase())
}

function traverse(edges: readonly MemoryEdge[], start: string, options: TraversalOptions): readonly MemoryEdge[] {
  const direction = options.direction ?? "both"
  const limit = options.limit ?? 100
  const seen = new Set<string>()
  const result: MemoryEdge[] = []
  let frontier = new Set([start])
  for (let depth = 0; depth < (options.depth ?? 1) && frontier.size > 0 && result.length < limit; depth++) {
    const next = new Set<string>()
    for (const edge of edges) {
      const outbound = direction !== "inbound" && frontier.has(edge.sourceID)
      const inbound = direction !== "outbound" && frontier.has(edge.targetID)
      if (!outbound && !inbound) continue
      const key = `${edge.sourceID}\u0000${edge.relation}\u0000${edge.targetID}`
      if (!seen.has(key)) {
        seen.add(key)
        result.push(edge)
      }
      if (outbound) next.add(edge.targetID)
      if (inbound) next.add(edge.sourceID)
      if (result.length === limit) break
    }
    frontier = next
  }
  return result
}

function message(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

function isAlreadyExists(cause: unknown): boolean {
  return typeof cause === "object" && cause !== null && "code" in cause && cause.code === "EEXIST"
}

export * as Graphify from "./graphify-adapter"
