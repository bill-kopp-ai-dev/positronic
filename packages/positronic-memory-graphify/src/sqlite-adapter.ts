import { mkdir } from "node:fs/promises"
import { dirname } from "node:path"
import { Database } from "bun:sqlite"
import { Effect } from "effect"
import type { MemoryGraph } from "./adapter"
import { contextFor, MemoryGraphError, type MemoryEdge, type MemoryNode, type RetrievalQuery, type TraversalOptions, validateNode, validateQuery, validateTraversal } from "./schema"

export class SqliteAdapter implements MemoryGraph {
  private database: Database | undefined

  constructor(private readonly path: string) {}

  retrieve(query: RetrievalQuery): Effect.Effect<readonly MemoryNode[], MemoryGraphError> {
    const invalid = validateQuery(query)
    if (invalid) return Effect.fail(invalid)
    const context = contextFor(query)
    if (context instanceof MemoryGraphError) return Effect.fail(context)
    return this.use((database) => {
      const clauses = ["context = ?", "scope = ?"]
      const values: (string | number)[] = [context, query.scope]
      if (query.projectKey) {
        clauses.push("project_key = ?")
        values.push(query.projectKey)
      }
      if (query.sessionID) {
        clauses.push("session_id = ?")
        values.push(query.sessionID)
      }
      if (query.kinds?.length) {
        clauses.push(`kind IN (${query.kinds.map(() => "?").join(", ")})`)
        values.push(...query.kinds)
      }
      if (query.text) {
        clauses.push("id IN (SELECT id FROM memory_node_fts WHERE memory_node_fts MATCH ?)")
        values.push(query.text)
      }
      values.push(query.limit ?? 50)
      const rows = database.query<NodeRow, (string | number)[]>(`SELECT * FROM memory_node WHERE ${clauses.join(" AND ")} ORDER BY updated_at DESC LIMIT ?`).all(...values)
      return rows.map((row) => node(row, database))
    })
  }

  upsert(input: MemoryNode): Effect.Effect<MemoryNode, MemoryGraphError> {
    const invalid = validateNode(input)
    if (invalid) return Effect.fail(invalid)
    const context = contextFor(input)
    if (context instanceof MemoryGraphError) return Effect.fail(context)
    return this.use((database) => {
      database.transaction(() => {
        database.query("INSERT OR REPLACE INTO memory_node (id, context, scope, project_key, session_id, kind, content, metadata, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(input.id, context, input.scope, input.projectKey ?? null, input.sessionID ?? null, input.kind, input.content, JSON.stringify(input.metadata ?? {}), input.createdAt, input.updatedAt)
        database.query("DELETE FROM memory_node_fts WHERE id = ?").run(input.id)
        database.query("INSERT INTO memory_node_fts (id, context, content) VALUES (?, ?, ?)").run(input.id, context, input.content)
        database.query("DELETE FROM memory_edge WHERE source_id = ?").run(input.id)
        for (const edge of input.edges ?? []) database.query("INSERT OR REPLACE INTO memory_edge (source_id, target_id, relation, metadata) VALUES (?, ?, ?, ?)").run(edge.sourceID, edge.targetID, edge.relation, JSON.stringify(edge.metadata ?? {}))
      })()
      return input
    })
  }

  delete(id: string): Effect.Effect<void, MemoryGraphError> {
    if (!id.trim()) return Effect.fail(new MemoryGraphError({ reason: "invalid-input", message: "memory id must not be empty" }))
    return this.use((database) => {
      const result = database.query("DELETE FROM memory_node WHERE id = ?").run(id)
      if (result.changes === 0) throw new MemoryGraphError({ reason: "not-found", message: `memory node not found: ${id}` })
      database.query("DELETE FROM memory_node_fts WHERE id = ?").run(id)
      database.query("DELETE FROM memory_edge WHERE source_id = ? OR target_id = ?").run(id, id)
    })
  }

  traverse(start: string, options: TraversalOptions): Effect.Effect<readonly MemoryEdge[], MemoryGraphError> {
    const invalid = validateTraversal(options)
    if (invalid) return Effect.fail(invalid)
    return this.use((database) => {
      const exists = database.query<{ id: string }, [string]>("SELECT id FROM memory_node WHERE id = ?").get(start)
      if (!exists) throw new MemoryGraphError({ reason: "not-found", message: `memory node not found: ${start}` })
      const edges = database.query<EdgeRow, []>("SELECT * FROM memory_edge").all().map(edge)
      return traverse(edges, start, options)
    })
  }

  private use<A>(run: (database: Database) => A): Effect.Effect<A, MemoryGraphError> {
    return Effect.tryPromise({
      try: async () => run(await this.open()),
      catch: (cause) => cause instanceof MemoryGraphError ? cause : new MemoryGraphError({ reason: "sqlite", path: this.path, message: message(cause) }),
    })
  }

  private async open(): Promise<Database> {
    if (this.database) return this.database
    await mkdir(dirname(this.path), { recursive: true, mode: 0o700 })
    const database = new Database(this.path)
    database.exec("PRAGMA foreign_keys = ON; CREATE TABLE IF NOT EXISTS memory_node (id TEXT PRIMARY KEY, context TEXT NOT NULL, scope TEXT NOT NULL, project_key TEXT, session_id TEXT, kind TEXT NOT NULL, content TEXT NOT NULL, metadata TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL); CREATE VIRTUAL TABLE IF NOT EXISTS memory_node_fts USING fts5(id UNINDEXED, context UNINDEXED, content); CREATE TABLE IF NOT EXISTS memory_edge (source_id TEXT NOT NULL, target_id TEXT NOT NULL, relation TEXT NOT NULL, metadata TEXT NOT NULL, PRIMARY KEY (source_id, target_id, relation));")
    this.database = database
    return database
  }
}

type NodeRow = { id: string; context: string; scope: MemoryNode["scope"]; project_key: string | null; session_id: string | null; kind: MemoryNode["kind"]; content: string; metadata: string; created_at: string; updated_at: string }
type EdgeRow = { source_id: string; target_id: string; relation: string; metadata: string }

function node(row: NodeRow, database: Database): MemoryNode {
  return { id: row.id, scope: row.scope, ...(row.project_key ? { projectKey: row.project_key } : {}), ...(row.session_id ? { sessionID: row.session_id } : {}), kind: row.kind, content: row.content, metadata: JSON.parse(row.metadata), createdAt: row.created_at, updatedAt: row.updated_at, edges: database.query<EdgeRow, [string]>("SELECT * FROM memory_edge WHERE source_id = ?").all(row.id).map(edge) }
}

function edge(row: EdgeRow): MemoryEdge {
  return { sourceID: row.source_id, targetID: row.target_id, relation: row.relation, metadata: JSON.parse(row.metadata) }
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

export * as Sqlite from "./sqlite-adapter"
