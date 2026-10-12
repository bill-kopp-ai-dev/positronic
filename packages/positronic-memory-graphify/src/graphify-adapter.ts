import { mkdir, readdir, rename, writeFile, copyFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { Effect, Schema } from "effect"
import type { MemoryGraph } from "./adapter"
import {
  contextFor,
  MemoryEdge,
  MemoryGraphError,
  MemoryNode,
  publicEdge,
  publicID,
  storageEdge,
  storageID,
  type MemoryRef,
  type MutationOptions,
  type RetrievalQuery,
  type TraversalOptions,
  validateNode,
  validateQuery,
  validateTraversal,
} from "./schema"
import {
  checkRevision,
  failure,
  identity,
  mutate,
  page,
  ref,
  revision,
  select,
  walk,
  type PageQuery,
} from "./operations"
import { withLock } from "./lock"

const GraphDocument = Schema.Struct({
  directed: Schema.Literal(true),
  multigraph: Schema.Literal(false),
  graph: Schema.Struct({ format: Schema.Literals(["positronic-memory-v1", "positronic-memory-v2"]) }),
  nodes: Schema.Array(MemoryNode),
  links: Schema.Array(MemoryEdge),
})
type GraphDocument = Schema.Schema.Type<typeof GraphDocument>
const emptyGraph = (): GraphDocument => ({
  directed: true,
  multigraph: false,
  graph: { format: "positronic-memory-v2" },
  nodes: [],
  links: [],
})

export class GraphifyAdapter implements MemoryGraph {
  constructor(
    private readonly root: string,
    private readonly maxContexts: number,
  ) {}
  close = () => Effect.void
  retrieve(query: RetrievalQuery) {
    return this.query(query).pipe(Effect.map((value) => value.items.map((item) => item.node)))
  }
  query(query: PageQuery) {
    const invalid = validateQuery(query)
    if (invalid) return Effect.fail(invalid)
    const context = contextFor(query)
    if (context instanceof MemoryGraphError) return Effect.fail(context)
    return this.read(context).pipe(
      Effect.flatMap((graph) => Effect.try({ try: () => page(this.nodes(graph), query), catch: failure })),
    )
  }
  get(value: MemoryRef) {
    return this.locate(value).pipe(Effect.map(({ node }) => ({ node, revision: revision(node) })))
  }
  upsert(input: MemoryNode, options: MutationOptions = {}): Effect.Effect<MemoryNode, MemoryGraphError> {
    const invalid = validateNode(input)
    if (invalid) return Effect.fail(invalid)
    const context = contextFor(input)
    if (context instanceof MemoryGraphError) return Effect.fail(context)
    const self = this
    return withLock(
      this.root,
      ".write.lock",
      Effect.gen(function* () {
        const contexts = yield* self.contexts()
        if (
          context !== "global" &&
          !contexts.includes(context) &&
          contexts.filter((value) => value !== "global").length >= self.maxContexts
        )
          return yield* new MemoryGraphError({ reason: "context-limit", message: "Graphify context limit reached" })
        const graph = yield* self.read(context)
        const previous = self.nodes(graph).find((node) => identity(ref(node)) === identity(ref(input)))
        const node = yield* Effect.try({ try: () => mutate(input, previous, options), catch: failure })
        const stored = { ...node, id: storageID(node), edges: undefined }
        const next: GraphDocument = {
          ...graph,
          graph: { format: "positronic-memory-v2" },
          nodes: [
            ...graph.nodes.filter((item) => identity(ref({ ...item, id: publicID(item.id) })) !== stored.id),
            stored,
          ],
          links: [
            ...graph.links.filter((edge) => edge.sourceID !== stored.id),
            ...(node.edges ?? []).map((edge) => storageEdge(node, edge)),
          ],
        }
        yield* self.write(context, next, graph.graph.format === "positronic-memory-v1")
        return node
      }),
    )
  }
  delete(value: MemoryRef | string, expectedRevision?: string): Effect.Effect<void, MemoryGraphError> {
    const self = this
    return withLock(
      this.root,
      ".write.lock",
      Effect.gen(function* () {
        const { context, graph, node } = yield* self.locate(value)
        yield* Effect.try({ try: () => checkRevision(node, expectedRevision), catch: failure })
        const id = storageID(node)
        yield* self.write(
          context,
          {
            ...graph,
            graph: { format: "positronic-memory-v2" },
            nodes: graph.nodes
              .filter((item) => identity(ref({ ...item, id: publicID(item.id) })) !== id)
              .map((item) =>
                graph.links.some((edge) => edge.sourceID === item.id && edge.targetID === id)
                  ? { ...item, revision: crypto.randomUUID(), updatedAt: new Date().toISOString() }
                  : item,
              ),
            links: graph.links.filter((edge) => edge.sourceID !== id && edge.targetID !== id),
          },
          graph.graph.format === "positronic-memory-v1",
        )
      }),
    )
  }
  traverse(value: MemoryRef | string, options: TraversalOptions) {
    const invalid = validateTraversal(options)
    if (invalid) return Effect.fail(invalid)
    return this.locate(value).pipe(
      Effect.map(({ graph, node }) => walk(graph.links, storageID(node), options).map(publicEdge)),
    )
  }
  private nodes(graph: GraphDocument): readonly MemoryNode[] {
    return graph.nodes.map((node) => ({
      ...node,
      id: publicID(node.id),
      edges: graph.links.filter((edge) => edge.sourceID === node.id).map(publicEdge),
    }))
  }
  private locate(value: MemoryRef | string) {
    const self = this
    return Effect.gen(function* () {
      const context = typeof value === "string" ? undefined : contextFor(value.context)
      if (context instanceof MemoryGraphError) return yield* context
      const contexts = context ? [context] : yield* self.contexts()
      const graphs = yield* Effect.forEach(contexts, (context) =>
        self.read(context).pipe(Effect.map((graph) => ({ context, graph }))),
      )
      const node = yield* Effect.try({
        try: () =>
          select(
            graphs.flatMap(({ graph }) => self.nodes(graph)),
            value,
          ),
        catch: failure,
      })
      return { ...graphs.find(({ context }) => context === contextFor(node))!, node }
    })
  }
  private read(context: string): Effect.Effect<GraphDocument, MemoryGraphError> {
    const path = join(this.root, context, "graph.json")
    return Effect.tryPromise({
      try: async () => ((await Bun.file(path).exists()) ? Bun.file(path).json() : emptyGraph()),
      catch: () => new MemoryGraphError({ reason: "io", message: "cannot read memory graph" }),
    }).pipe(
      Effect.flatMap((value) =>
        Schema.decodeUnknownEffect(GraphDocument)(value).pipe(
          Effect.mapError(() => new MemoryGraphError({ reason: "io", message: "corrupt memory graph" })),
        ),
      ),
    )
  }
  private write(context: string, graph: GraphDocument, backup = false): Effect.Effect<void, MemoryGraphError> {
    const path = join(this.root, context, "graph.json")
    return Effect.tryPromise({
      try: async () => {
        await mkdir(dirname(path), { recursive: true, mode: 0o700 })
        if (backup && !(await Bun.file(`${path}.v1.bak`).exists())) await copyFile(path, `${path}.v1.bak`)
        const temporary = join(dirname(path), `.${crypto.randomUUID()}.tmp`)
        await writeFile(temporary, JSON.stringify(graph) + "\n", { mode: 0o600 })
        await rename(temporary, path)
      },
      catch: () => new MemoryGraphError({ reason: "io", message: "cannot commit memory graph" }),
    })
  }
  private contexts(): Effect.Effect<readonly string[], MemoryGraphError> {
    return Effect.tryPromise({
      try: async () =>
        (
          await readdir(this.root, { withFileTypes: true }).catch((cause: NodeJS.ErrnoException) => {
            if (cause.code === "ENOENT") return []
            throw cause
          })
        )
          .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
          .map((entry) => entry.name)
          .toSorted(),
      catch: () => new MemoryGraphError({ reason: "io", message: "cannot enumerate memory contexts" }),
    })
  }
}
export * as Graphify from "./graphify-adapter"
