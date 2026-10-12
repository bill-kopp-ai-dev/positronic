import { chmod, mkdir, open, writeFile } from "node:fs/promises"
import { dirname } from "node:path"
import { Database } from "bun:sqlite"
import { Effect } from "effect"
import type { MemoryGraph } from "./adapter"
import {
  contextFor,
  MemoryGraphError,
  publicEdge,
  publicID,
  storageEdge,
  storageID,
  type MemoryRef,
  type MutationOptions,
  type MemoryEdge,
  type MemoryNode,
  type RetrievalQuery,
  type TraversalOptions,
  validateNode,
  validateQuery,
  validateTraversal,
} from "./schema"

import {
  checkRevision,
  identity,
  matches,
  mutate,
  order,
  page,
  ref,
  revision,
  select,
  walk,
  type PageQuery,
} from "./operations"

export class SqliteAdapter implements MemoryGraph {
  private database: Database | undefined
  private opening: Promise<Database> | undefined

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
      const rows = database
        .query<NodeRow, (string | number)[]>(`SELECT * FROM memory_node WHERE ${clauses.join(" AND ")}`)
        .all(...values)
      return rows
        .map((row) => node(row, database))
        .filter((node) => matches(node, query))
        .toSorted(order)
        .slice(0, query.limit ?? 50)
    })
  }

  query(query: PageQuery) {
    const invalid = validateQuery(query)
    if (invalid) return Effect.fail(invalid)
    const context = contextFor(query)
    if (context instanceof MemoryGraphError) return Effect.fail(context)
    return this.use((database) =>
      database
        .transaction(() =>
          page(
            database
              .query<NodeRow, [string, string]>("SELECT * FROM memory_node WHERE context = ? AND scope = ?")
              .all(context, query.scope)
              .map((row) => node(row, database)),
            query,
          ),
        )
        .deferred(),
    )
  }
  get(value: MemoryRef) {
    return this.use((database) => {
      const found = select(
        database
          .query<NodeRow, [string]>("SELECT * FROM memory_node WHERE id = ?")
          .all(identity(value))
          .map((row) => node(row, database)),
        value,
      )
      return { node: found, revision: revision(found) }
    })
  }
  close() {
    return Effect.tryPromise({
      try: async () => {
        // Opening performs asynchronous filesystem work; disposal must join it before closing.
        if (this.opening) await this.opening.catch(() => undefined)
        this.database?.close()
        this.database = undefined
      },
      catch: () => new MemoryGraphError({ reason: "sqlite", message: "cannot close memory database" }),
    })
  }

  upsert(input: MemoryNode, options: MutationOptions = {}): Effect.Effect<MemoryNode, MemoryGraphError> {
    const invalid = validateNode(input)
    if (invalid) return Effect.fail(invalid)
    const context = contextFor(input)
    if (context instanceof MemoryGraphError) return Effect.fail(context)
    return this.use((database) => {
      const id = storageID(input)
      return database
        .transaction(() => {
          const previous = database.query<NodeRow, [string]>("SELECT * FROM memory_node WHERE id = ?").get(id)
          const updated = mutate(input, previous ? node(previous, database) : undefined, options)
          database
            .query(
              "INSERT OR REPLACE INTO memory_node (id, context, scope, project_key, session_id, kind, content, metadata, created_at, updated_at, revision) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            )
            .run(
              id,
              context,
              input.scope,
              input.projectKey ?? null,
              input.sessionID ?? null,
              input.kind,
              input.content,
              JSON.stringify(input.metadata ?? {}),
              updated.createdAt,
              updated.updatedAt,
              updated.revision!,
            )
          database.query("DELETE FROM memory_node_fts WHERE id = ?").run(id)
          database
            .query("INSERT INTO memory_node_fts (id, context, content) VALUES (?, ?, ?)")
            .run(id, context, `${input.content} ${Object.values(input.metadata ?? {}).join(" ")}`)
          database.query("DELETE FROM memory_edge WHERE source_id = ?").run(id)
          for (const edge of updated.edges ?? []) {
            const stored = storageEdge(input, edge)
            database
              .query(
                "INSERT OR REPLACE INTO memory_edge (source_id, target_id, relation, metadata) VALUES (?, ?, ?, ?)",
              )
              .run(stored.sourceID, stored.targetID, stored.relation, JSON.stringify(stored.metadata ?? {}))
          }
          return updated
        })
        .immediate()
    }, true)
  }

  delete(value: MemoryRef | string, expectedRevision?: string): Effect.Effect<void, MemoryGraphError> {
    return this.use(
      (database) =>
        database
          .transaction(() => {
            const found = select(
              database
                .query<NodeRow, []>("SELECT * FROM memory_node")
                .all()
                .map((row) => node(row, database)),
              value,
            )
            checkRevision(found, expectedRevision)
            const id = storageID(found)
            for (const source of database
              .query<{ source_id: string }, [string]>("SELECT DISTINCT source_id FROM memory_edge WHERE target_id = ?")
              .all(id))
              database
                .query("UPDATE memory_node SET revision = ?, updated_at = ? WHERE id = ?")
                .run(crypto.randomUUID(), new Date().toISOString(), source.source_id)
            database.query("DELETE FROM memory_node WHERE id = ?").run(id)
            database.query("DELETE FROM memory_node_fts WHERE id = ?").run(id)
            database.query("DELETE FROM memory_edge WHERE source_id = ? OR target_id = ?").run(id, id)
          })
          .immediate(),
      true,
    )
  }
  traverse(
    value: MemoryRef | string,
    options: TraversalOptions,
  ): Effect.Effect<readonly MemoryEdge[], MemoryGraphError> {
    const invalid = validateTraversal(options)
    if (invalid) return Effect.fail(invalid)
    return this.use((database) => {
      const found = select(
        database
          .query<NodeRow, []>("SELECT * FROM memory_node")
          .all()
          .map((row) => node(row, database)),
        value,
      )
      const edges = database.query<EdgeRow, []>("SELECT * FROM memory_edge").all().map(edge)
      return walk(edges, storageID(found), options).map(publicEdge)
    })
  }

  private use<A>(run: (database: Database) => A, write = false): Effect.Effect<A, MemoryGraphError> {
    return Effect.tryPromise({
      try: async () => {
        const database = await this.open()
        const transaction = database.transaction(() => run(database))
        return write ? transaction.immediate() : transaction.deferred()
      },
      catch: (cause) =>
        cause instanceof MemoryGraphError
          ? cause
          : new MemoryGraphError({ reason: "sqlite", path: this.path, message: message(cause) }),
    })
  }

  private open(): Promise<Database> {
    if (this.database) return Promise.resolve(this.database)
    if (this.opening) return this.opening
    this.opening = this.initialize().finally(() => {
      this.opening = undefined
    })
    return this.opening
  }

  private async initialize(): Promise<Database> {
    await mkdir(dirname(this.path), { recursive: true, mode: 0o700 })
    if (this.database) return this.database
    const existing = await Bun.file(this.path).exists()
    if (!existing)
      await open(this.path, "wx", 0o600)
        .then((file) => file.close())
        .catch((cause: NodeJS.ErrnoException) => {
          if (cause.code !== "EEXIST") throw cause
        })
    await chmod(this.path, 0o600)
    const database = new Database(this.path)
    return this.configure(database, existing).catch((cause: unknown) => {
      database.close()
      throw cause
    })
  }

  private async configure(database: Database, existing: boolean): Promise<Database> {
    database.exec(
      "PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON; CREATE TABLE IF NOT EXISTS memory_node (id TEXT PRIMARY KEY, context TEXT NOT NULL, scope TEXT NOT NULL, project_key TEXT, session_id TEXT, kind TEXT NOT NULL, content TEXT NOT NULL, metadata TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL); CREATE VIRTUAL TABLE IF NOT EXISTS memory_node_fts USING fts5(id UNINDEXED, context UNINDEXED, content); CREATE TABLE IF NOT EXISTS memory_edge (source_id TEXT NOT NULL, target_id TEXT NOT NULL, relation TEXT NOT NULL, metadata TEXT NOT NULL, PRIMARY KEY (source_id, target_id, relation));",
    )
    const columns = database.query<{ name: string }, []>("PRAGMA table_info(memory_node)").all()
    if (!columns.some((column) => column.name === "revision")) {
      if (existing)
        await writeFile(`${this.path}.v1.bak`, database.serialize(), { mode: 0o600, flag: "wx" }).catch(
          (cause: NodeJS.ErrnoException) => {
            if (cause.code !== "EEXIST") throw cause
          },
        )
      if (
        !database
          .query<{ name: string }, []>("PRAGMA table_info(memory_node)")
          .all()
          .some((column) => column.name === "revision")
      )
        database.exec("ALTER TABLE memory_node ADD COLUMN revision TEXT")
    }
    this.database = database
    return database
  }
}

type NodeRow = {
  id: string
  context: string
  scope: MemoryNode["scope"]
  project_key: string | null
  session_id: string | null
  kind: MemoryNode["kind"]
  content: string
  metadata: string
  created_at: string
  updated_at: string
  revision: string | null
}
type EdgeRow = { source_id: string; target_id: string; relation: string; metadata: string }

function node(row: NodeRow, database: Database): MemoryNode {
  return {
    id: publicID(row.id),
    ...(row.revision ? { revision: row.revision } : {}),
    scope: row.scope,
    ...(row.project_key ? { projectKey: row.project_key } : {}),
    ...(row.session_id ? { sessionID: row.session_id } : {}),
    kind: row.kind,
    content: row.content,
    metadata: JSON.parse(row.metadata),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    edges: database
      .query<EdgeRow, [string]>("SELECT * FROM memory_edge WHERE source_id = ?")
      .all(row.id)
      .map(edge)
      .map(publicEdge),
  }
}

function edge(row: EdgeRow): MemoryEdge {
  return {
    sourceID: row.source_id,
    targetID: row.target_id,
    relation: row.relation,
    metadata: JSON.parse(row.metadata),
  }
}

function message(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

export * as Sqlite from "./sqlite-adapter"
