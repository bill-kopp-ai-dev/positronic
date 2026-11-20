import { Database } from "bun:sqlite"
import { mkdir, open, lstat } from "node:fs/promises"
import { join } from "node:path"
import { Effect, Schema } from "effect"
import { MemoryDurability } from "./durability"
import { MemoryEvidence } from "./evidence"
import { GlobalOperations } from "./global-operations"
import { GlobalSqlite } from "./global-sqlite"
import { MemoryGraphError, validateTraversal, type TraversalOptions } from "./schema"
import { withLock } from "./lock"

export interface Commit {
  readonly evidence: MemoryEvidence.Evidence
  readonly nodes: readonly MemoryEvidence.GlobalNode[]
  readonly supports: readonly MemoryEvidence.Support[]
  readonly expectedRevision?: string
  readonly ifAbsent?: boolean
}
/** Storage work performed by one adapter: integral graph loads and decoded items. */
export interface ReadStats {
  /** Integral graph materializations. A batched read never repeats them. */
  documents: number
  /** Nodes, evidence and supports decoded from storage. */
  decoded: number
}
const failure = (cause: unknown) =>
  cause instanceof MemoryGraphError
    ? cause
    : new MemoryGraphError({
        reason: "io",
        message: "global memory storage unavailable or incompatible; original files preserved",
      })
const invalid = (message: string) => new MemoryGraphError({ reason: "invalid-input", message })

/** One global context. Evidence and support commit atomically with structural nodes in either backend. */
export class GlobalAdapter {
  /** Diagnostics for the lifetime of this adapter: storage work performed. */
  readonly stats: ReadStats = { documents: 0, decoded: 0 }
  /** Validated graph kept for the lifetime of one operation and released with it. */
  private snapshot?: MemoryEvidence.GlobalDocument
  constructor(
    readonly root: string,
    readonly backend: "graphify" | "sqlite",
    readonly generation: string,
    readonly evidenceVisible: GlobalOperations.EvidenceVisibility = () => true,
  ) {}
  get artifact() {
    return this.backend === "sqlite"
      ? join(this.root, "memory.sqlite")
      : join(this.root, "graphify", "global", "graph.json")
  }
  guard() {
    return Effect.tryPromise({
      try: async () => {
        await MemoryDurability.assertPath(this.root, this.artifact)
        await MemoryDurability.assertPath(this.root, join(this.root, ".global.lock"))
        if (this.backend === "sqlite")
          for (const suffix of ["-wal", "-shm", "-journal"])
            await MemoryDurability.assertPath(this.root, this.artifact + suffix)
      },
      catch: failure,
    })
  }
  initialize() {
    const self = this
    return self.guard().pipe(
      Effect.andThen(
        withLock(
          self.root,
          ".global.lock",
          Effect.gen(function* () {
            const exists = yield* Effect.tryPromise({
              try: () =>
                lstat(self.artifact)
                  .then(() => true)
                  .catch((cause: NodeJS.ErrnoException) => {
                    if (cause.code === "ENOENT") return false
                    throw cause
                  }),
              catch: failure,
            })
            if (exists) return yield* self.read((doc) => doc).pipe(Effect.asVoid)
            if (self.backend === "graphify")
              return yield* MemoryDurability.writeJSON(self.artifact, MemoryEvidence.emptyDocument())
            yield* Effect.tryPromise({
              try: async () => {
                await mkdir(self.root, { recursive: true, mode: 0o700 })
                const file = await open(self.artifact, "wx", 0o600)
                await file.close()
              },
              catch: failure,
            })
            yield* self.sqlite((db) => {
              db.transaction(() => {
                db.exec(
                  "PRAGMA user_version = 3; CREATE TABLE global_state (id INTEGER PRIMARY KEY CHECK(id = 1), revision TEXT NOT NULL); CREATE TABLE global_origin (id TEXT PRIMARY KEY, payload TEXT NOT NULL); CREATE TABLE global_node (id TEXT PRIMARY KEY, payload TEXT NOT NULL); CREATE TABLE global_evidence (id TEXT PRIMARY KEY, origin_id TEXT NOT NULL REFERENCES global_origin(id), payload TEXT NOT NULL); CREATE TABLE global_support (id TEXT PRIMARY KEY, evidence_id TEXT NOT NULL REFERENCES global_evidence(id), payload TEXT NOT NULL); CREATE INDEX global_support_evidence ON global_support(evidence_id)",
                )
                save(db, MemoryEvidence.emptyDocument())
              }).immediate()
            }, false)
          }),
        ),
      ),
    )
  }
  query(principal: MemoryEvidence.Principal, filter: MemoryEvidence.ViewFilter = {}) {
    return this.read((doc) => GlobalOperations.page(doc, principal, filter, this.generation, this.evidenceVisible))
  }
  /**
   * Answers several authorized lexical queries from one read of the graph.
   * The document backend materializes and validates the graph once for the whole
   * operation; the SQLite backend selects candidates and hydrates only what it
   * returns. Grants, precedence and revision stay bound to the same principal.
   */
  match(principal: MemoryEvidence.Principal, filters: readonly MemoryEvidence.ViewFilter[]) {
    const self = this
    return self.backend === "sqlite"
      ? self.sqlite((db) =>
          db
            .transaction(() =>
              GlobalSqlite.match(
                db,
                principal,
                filters,
                self.generation,
                self.evidenceVisible,
                GlobalSqlite.prepare(db),
                self.stats,
              ),
            )
            .deferred(),
        )
      : self.read((doc) => GlobalOperations.match(doc, principal, filters, self.generation, self.evidenceVisible))
  }
  get(id: string, principal: MemoryEvidence.Principal) {
    return this.read((doc) => {
      const node = GlobalOperations.project(doc, principal, {}, "read", this.evidenceVisible).nodes.find((item) => item.id === id)
      if (!node) throw new MemoryGraphError({ reason: "not-found", message: "memory node unavailable" })
      return GlobalOperations.bindNode(node, this.generation)
    })
  }
  evidence(id: string, principal: MemoryEvidence.Principal) {
    return this.read((doc) => {
      const item = doc.evidence.find((entry) => entry.id === id)
      if (!item || !MemoryEvidence.permits(item, item.access, principal, "write"))
        throw new MemoryGraphError({ reason: "not-found", message: "memory evidence unavailable" })
      return { ...item, revision: this.bindRevision(item.revision) }
    })
  }
  evidenceForOrigin(origin: MemoryEvidence.Origin, principal: MemoryEvidence.Principal) {
    return this.read((doc) =>
      doc.evidence
        .filter(
          (item) =>
            MemoryEvidence.originID(item.origin) === MemoryEvidence.originID(origin) &&
            MemoryEvidence.permits(item, item.access, principal, "write"),
        )
        .map((item) => ({ ...item, revision: this.bindRevision(item.revision) })),
    )
  }
  traverse(id: string, principal: MemoryEvidence.Principal, options: TraversalOptions = {}) {
    const invalid = validateTraversal(options)
    if (invalid) return Effect.fail(invalid)
    return this.read((doc) => GlobalOperations.traverse(doc, principal, id, options, this.evidenceVisible))
  }
  /** A filtered neighborhood cannot prove isolation. Return unknown for hidden supports. */
  connections(id: string, principal: MemoryEvidence.Principal) {
    return this.read((doc) => {
      const view = GlobalOperations.project(doc, principal, {}, "traverse", this.evidenceVisible)
      if (!view.nodes.some((node) => node.id === id)) return undefined
      const evidence = new Map(doc.evidence.map((item) => [item.id, item]))
      // Coverage is a property of the authorized corpus, not a test for a hidden
      // edge next to this node. A partial grant never proves isolation anywhere.
      for (const support of doc.supports) {
        const item = evidence.get(support.evidenceID)
        if (!item || item.validity !== "valid") continue
        if ((item.origin.kind === "file" && !this.evidenceVisible(item.origin.id, item.sourceRevision)) ||
          !["read", "traverse", "provenance"].every((permission) =>
            MemoryEvidence.permits(item, support.access, principal, permission as "read" | "traverse" | "provenance")))
          return undefined
      }
      const visibleNodes = new Set(view.nodes.map((node) => node.id))
      const edges = new Set<string>()
      for (const support of doc.supports) {
        const target = support.target
        if (target.type !== "edge" || (target.sourceID !== id && target.targetID !== id)) continue
        const item = evidence.get(support.evidenceID)
        if (!item || item.validity !== "valid" ||
          (item.origin.kind === "file" && !this.evidenceVisible(item.origin.id, item.sourceRevision))) continue
        if (!["read", "traverse", "provenance"].every((permission) =>
          MemoryEvidence.permits(item, support.access, principal, permission as "read" | "traverse" | "provenance")) ||
          !visibleNodes.has(target.sourceID) || !visibleNodes.has(target.targetID)) return undefined
        edges.add(JSON.stringify([target.sourceID, target.targetID, target.relation]))
      }
      return edges.size
    })
  }
  commit(input: Commit, principal: MemoryEvidence.Principal) {
    return this.change((doc) => {
      const evidence = Schema.decodeUnknownSync(MemoryEvidence.Evidence)(input.evidence)
      if (
        evidence.id !== MemoryEvidence.evidenceID(evidence.origin, evidence.sourceRevision, evidence.extractorVersion)
      )
        throw invalid("evidence identity does not match its origin and revision")
      const expected = input.expectedRevision === undefined ? undefined : this.rawRevision(input.expectedRevision)
      const previous = doc.evidence.find((item) => item.id === evidence.id)
      const owned = doc.supports.filter((item) => item.evidenceID === evidence.id)
      if (
        !MemoryEvidence.permits(evidence, evidence.access, principal, "write") ||
        (previous &&
          (!MemoryEvidence.permits(previous, previous.access, principal, "write") ||
            owned.some((support) => !MemoryEvidence.permits(previous, support.access, principal, "write")))) ||
        input.supports.some((support) => !MemoryEvidence.permits(evidence, support.access, principal, "write"))
      )
        throw new MemoryGraphError({ reason: "forbidden", message: "memory support mutation requires authorization" })
      if (
        previous
          ? input.ifAbsent || expected !== previous.revision
          : !input.ifAbsent || input.expectedRevision !== undefined
      )
        throw new MemoryGraphError({ reason: "conflict", message: "memory evidence revision changed" })
      if (previous && MemoryEvidence.originID(previous.origin) !== MemoryEvidence.originID(evidence.origin))
        throw invalid("evidence origin is immutable")
      if (
        input.supports.some(
          (support) =>
            support.evidenceID !== evidence.id ||
            support.id !== MemoryEvidence.supportID(evidence.id, support.target) ||
            doc.supports.some((existing) => existing.id === support.id && existing.evidenceID !== evidence.id),
        )
      )
        throw invalid("support identity belongs to another evidence")
      const now = new Date().toISOString()
      const incoming = new Map(
        input.nodes.map((node) => [node.id, Schema.decodeUnknownSync(MemoryEvidence.GlobalNode)(node)]),
      )
      if (incoming.size !== input.nodes.length) throw invalid("duplicate incoming node identity")
      for (const node of incoming.values()) {
        const current = doc.nodes.find((item) => item.id === node.id)
        if (current && (current.kind !== node.kind || current.domain !== node.domain))
          throw invalid("conflicting entity domain or kind")
      }
      const affected = new Set(
        [...owned, ...input.supports].flatMap((support) =>
          support.target.type === "node" ? [support.target.nodeID] : [support.target.sourceID, support.target.targetID],
        ),
      )
      if ([...incoming.keys()].some((id) => !affected.has(id)))
        throw invalid("structural nodes require supporting evidence")
      const updated = { ...evidence, revision: crypto.randomUUID() }
      const next = {
        ...doc,
        revision: crypto.randomUUID(),
        nodes: [
          ...doc.nodes,
          ...[...incoming.values()].filter((node) => !doc.nodes.some((item) => item.id === node.id)),
        ].map((node) =>
          affected.has(node.id)
            ? {
                ...node,
                revision: crypto.randomUUID(),
                updatedAt: now,
                createdAt: doc.nodes.find((item) => item.id === node.id)?.createdAt ?? now,
              }
            : node,
        ),
        evidence: [...doc.evidence.filter((item) => item.id !== evidence.id), updated],
        supports: [...doc.supports.filter((item) => item.evidenceID !== evidence.id), ...input.supports],
      }
      return {
        doc: MemoryEvidence.validateDocument(next),
        result: { evidenceRevision: this.bindRevision(updated.revision) },
      }
    })
  }
  /** Retraction preserves every independent/manual support and all structural nodes. */
  retract(id: string, revision: string, principal: MemoryEvidence.Principal, suppressed = false) {
    return this.change((doc) => {
      const evidence = doc.evidence.find((item) => item.id === id)
      if (!evidence || !MemoryEvidence.permits(evidence, evidence.access, principal, "write"))
        throw new MemoryGraphError({ reason: "not-found", message: "memory evidence unavailable" })
      if (evidence.revision !== this.rawRevision(revision))
        throw new MemoryGraphError({ reason: "conflict", message: "memory evidence revision changed" })
      if (
        doc.supports.some(
          (support) =>
            support.evidenceID === id && !MemoryEvidence.permits(evidence, support.access, principal, "write"),
        )
      )
        throw new MemoryGraphError({ reason: "forbidden", message: "memory support mutation requires authorization" })
      const nextRevision = crypto.randomUUID()
      const affected = new Set(
        doc.supports
          .filter((support) => support.evidenceID === id)
          .flatMap((support) =>
            support.target.type === "node"
              ? [support.target.nodeID]
              : [support.target.sourceID, support.target.targetID],
          ),
      )
      return {
        doc: {
          ...doc,
          revision: crypto.randomUUID(),
          nodes: doc.nodes.map((node) =>
            affected.has(node.id)
              ? { ...node, revision: crypto.randomUUID(), updatedAt: new Date().toISOString() }
              : node,
          ),
          evidence: doc.evidence.map((item) =>
            item.id === id ? { ...item, validity: "retracted" as const, revision: nextRevision, suppressed } : item,
          ),
        },
        result: { evidenceRevision: this.bindRevision(nextRevision) },
      }
    })
  }
  private bindRevision(revision: string) {
    return `generation:${this.generation}:${revision}`
  }
  private rawRevision(revision: string) {
    const prefix = `generation:${this.generation}:`
    if (!revision.startsWith(prefix))
      throw new MemoryGraphError({ reason: "conflict", message: "evidence revision belongs to another generation" })
    return revision.slice(prefix.length)
  }
  /** Caller must establish global administrative authority before using this boundary. */
  assertWholeGraph(principal: MemoryEvidence.Principal) {
    return this.read((doc) => {
      const permissions = ["read", "write", "traverse", "provenance"] as const
      if (
        !principal.administrative ||
        doc.evidence.some(
          (item) =>
            !permissions.every((permission) => MemoryEvidence.permits(item, item.access, principal, permission)),
        ) ||
        doc.supports.some(
          (support) =>
            !permissions.every((permission) =>
              MemoryEvidence.permits(
                doc.evidence.find((item) => item.id === support.evidenceID)!,
                support.access,
                principal,
                permission,
              ),
            ),
        )
      )
        throw new MemoryGraphError({
          reason: "forbidden",
          message: "global operation cannot preserve unauthorized evidence",
        })
    })
  }
  /** Internal rebuild boundary, called after administrative authorization. Human supports survive. */
  retractSessionEvidence() {
    return this.change((doc) => ({
      doc: {
        ...doc,
        revision: crypto.randomUUID(),
        evidence: doc.evidence.map((item) =>
          item.origin.kind === "session" && item.validity === "valid"
            ? { ...item, validity: "retracted" as const, revision: crypto.randomUUID() }
            : item,
        ),
      },
      result: undefined,
    }))
  }
  /** Authorized evidence inventory; supports and denied origins remain internal. */
  evidenceInventory(principal: MemoryEvidence.Principal) {
    return this.read((doc) =>
      doc.evidence
        .filter(
          (item) =>
            MemoryEvidence.permits(item, item.access, principal, "read") &&
            MemoryEvidence.permits(item, item.access, principal, "provenance"),
        )
        .map((item) => ({ ...item, revision: this.bindRevision(item.revision) })),
    )
  }
  restore(id: string, revision: string, principal: MemoryEvidence.Principal) {
    return this.change((doc) => {
      const evidence = doc.evidence.find((item) => item.id === id)
      if (!evidence || !MemoryEvidence.permits(evidence, evidence.access, principal, "write"))
        throw new MemoryGraphError({ reason: "not-found", message: "memory evidence unavailable" })
      if (evidence.revision !== this.rawRevision(revision) || evidence.validity !== "retracted")
        throw new MemoryGraphError({ reason: "conflict", message: "memory evidence revision changed" })
      if (
        doc.supports.some(
          (support) =>
            support.evidenceID === id && !MemoryEvidence.permits(evidence, support.access, principal, "write"),
        )
      )
        throw new MemoryGraphError({ reason: "forbidden", message: "memory support mutation requires authorization" })
      const nextRevision = crypto.randomUUID()
      return {
        doc: {
          ...doc,
          revision: crypto.randomUUID(),
          evidence: doc.evidence.map((item) =>
            item.id === id ? { ...item, validity: "valid" as const, revision: nextRevision, suppressed: false } : item,
          ),
        },
        result: { evidenceRevision: this.bindRevision(nextRevision) },
      }
    })
  }
  close() {
    this.snapshot = undefined
    return Effect.void
  }
  /**
   * Validates the published graph for this backend and keeps the validated
   * snapshot for the operation. The document backend validates the graph it
   * will read; the SQLite backend checks the published schema.
   */
  validate() {
    return this.backend === "sqlite" ? this.assertReadable() : this.read((doc) => doc)
  }
  /**
   * Confirms the published artifact exists and carries the expected schema
   * without materializing the graph. A read that follows still validates it.
   */
  assertReadable() {
    const self = this
    return self.guard().pipe(
      Effect.andThen(
        self.backend === "sqlite"
          ? self.sqlite(() => undefined, true)
          : Effect.tryPromise({
              try: async () => {
                const file = await open(self.artifact, "r")
                const buffer = new Uint8Array(64)
                const { bytesRead } = await file.read(buffer, 0, 64, 0).finally(() => file.close())
                const head = new TextDecoder().decode(buffer.subarray(0, bytesRead))
                const version = head.match(/^\{"version":(\d+)/)
                if (!version || Number(version[1]) !== MemoryEvidence.GLOBAL_MEMORY_SCHEMA_VERSION)
                  throw new Error("incompatible global memory schema")
              },
              catch: failure,
            }),
      ),
    )
  }
  private read<A>(run: (doc: MemoryEvidence.GlobalDocument) => A): Effect.Effect<A, MemoryGraphError> {
    const self = this
    return self.guard().pipe(
      Effect.andThen(
        self.backend === "sqlite"
          ? self.sqlite((db) => db.transaction(() => run(self.load(db))).deferred())
          : Effect.tryPromise({
              try: async () => {
                if (self.snapshot) return run(self.snapshot)
                const snapshot = MemoryEvidence.validateDocument(await Bun.file(self.artifact).json())
                self.stats.documents += 1
                self.stats.decoded +=
                  snapshot.nodes.length + snapshot.evidence.length + snapshot.supports.length
                self.snapshot = snapshot
                return run(snapshot)
              },
              catch: failure,
            }),
      ),
    )
  }
  /** Reads the graph again, outside any snapshot, under the write lock. */
  private readFresh<A>(run: (doc: MemoryEvidence.GlobalDocument) => A): Effect.Effect<A, MemoryGraphError> {
    const self = this
    self.snapshot = undefined
    return self.backend === "sqlite"
      ? self.sqlite((db) => db.transaction(() => run(self.load(db))).deferred())
      : Effect.tryPromise({
          try: async () => {
            const snapshot = MemoryEvidence.validateDocument(await Bun.file(self.artifact).json())
            self.stats.documents += 1
            self.stats.decoded += snapshot.nodes.length + snapshot.evidence.length + snapshot.supports.length
            return run(snapshot)
          },
          catch: failure,
        })
  }
  /** Materializes the whole graph from SQLite; a batched read never calls it. */
  private load(db: Database) {
    this.stats.documents += 1
    const doc = load(db)
    this.stats.decoded += doc.nodes.length + doc.evidence.length + doc.supports.length
    return doc
  }
  private change<A>(
    run: (doc: MemoryEvidence.GlobalDocument) => { doc: MemoryEvidence.GlobalDocument; result: A },
  ): Effect.Effect<A, MemoryGraphError> {
    const self = this
    return self.guard().pipe(
      Effect.andThen(
        withLock(
          self.root,
          ".global.lock",
          self.backend === "sqlite"
            ? self.sqlite((db) =>
                db
                  .transaction(() => {
                    const next = run(self.load(db))
                    save(db, MemoryEvidence.validateDocument(next.doc))
                    return next.result
                  })
                  .immediate(),
              )
            : Effect.gen(function* () {
                const next = yield* self.readFresh(run)
                yield* MemoryDurability.writeJSON(self.artifact, MemoryEvidence.validateDocument(next.doc))
                self.snapshot = undefined
                return next.result
              }),
        ),
      ),
    )
  }
  private sqlite<A>(run: (database: Database) => A, validate = true): Effect.Effect<A, MemoryGraphError> {
    return Effect.acquireUseRelease(
      Effect.try({ try: () => new Database(this.artifact, { create: false, readwrite: true }), catch: failure }),
      (db) =>
        Effect.try({
          try: () => {
            db.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000")
            if (validate && db.query<{ user_version: number }, []>("PRAGMA user_version").get()?.user_version !== 3)
              throw invalid("incompatible global memory schema; explicit reset required")
            return run(db)
          },
          catch: failure,
        }),
      (db) => Effect.sync(() => db.close()),
    )
  }
}
function load(db: Database): MemoryEvidence.GlobalDocument {
  const revision = db.query<{ revision: string }, []>("SELECT revision FROM global_state WHERE id = 1").get()?.revision
  return MemoryEvidence.validateDocument({
    version: 3,
    context: { scope: "global" },
    revision,
    nodes: db
      .query<{ payload: string }, []>("SELECT payload FROM global_node ORDER BY id")
      .all()
      .map((row) => JSON.parse(row.payload)),
    evidence: db
      .query<{ payload: string }, []>("SELECT payload FROM global_evidence ORDER BY id")
      .all()
      .map((row) => JSON.parse(row.payload)),
    supports: db
      .query<{ payload: string }, []>("SELECT payload FROM global_support ORDER BY id")
      .all()
      .map((row) => JSON.parse(row.payload)),
  })
}
function save(db: Database, doc: MemoryEvidence.GlobalDocument) {
  db.exec("DELETE FROM global_support; DELETE FROM global_evidence; DELETE FROM global_origin; DELETE FROM global_node")
  db.query("INSERT OR REPLACE INTO global_state (id, revision) VALUES (1, ?)").run(doc.revision)
  for (const node of doc.nodes)
    db.query("INSERT INTO global_node (id, payload) VALUES (?, ?)").run(node.id, JSON.stringify(node))
  for (const [id, origin] of new Map(doc.evidence.map((item) => [MemoryEvidence.originID(item.origin), item.origin])))
    db.query("INSERT INTO global_origin (id, payload) VALUES (?, ?)").run(id, JSON.stringify(origin))
  for (const item of doc.evidence)
    db.query("INSERT INTO global_evidence (id, origin_id, payload) VALUES (?, ?, ?)").run(
      item.id,
      MemoryEvidence.originID(item.origin),
      JSON.stringify(item),
    )
  for (const support of doc.supports)
    db.query("INSERT INTO global_support (id, evidence_id, payload) VALUES (?, ?, ?)").run(
      support.id,
      support.evidenceID,
      JSON.stringify(support),
    )
}
export * as GlobalMemoryAdapter from "./global-adapter"
