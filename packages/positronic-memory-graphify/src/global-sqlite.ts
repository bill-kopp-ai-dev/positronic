import { Database, type SQLQueryBindings } from "bun:sqlite"
import { Schema } from "effect"
import { GlobalOperations } from "./global-operations"
import { MemoryEvidence } from "./evidence"
import { lexical } from "./operations"

/** Folds text the same way the lexical index does, so SQL narrowing never hides a token. */
const fold = (value: unknown) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()

interface Row {
  readonly nodeID: string
  readonly nodePayload?: string
  readonly supportID: string
  readonly supportPayload: string
  readonly evidenceID: string
  readonly evidencePayload: string
}
/** A runtime that may expose the SQL function used to narrow candidates. */
type Foldable = { function?: (name: string, fn: (value: unknown) => string) => unknown }

/** Registers the folding function used to narrow candidates in SQL. */
export function prepare(db: Database) {
  const foldable = db as Database & Foldable
  if (typeof foldable.function !== "function") return false
  foldable.function("fold", fold)
  return true
}

/**
 * Answers authorized lexical queries without materializing the whole graph:
 * candidates are selected by scope and term, and only their nodes, supports and
 * evidence are hydrated.
 */
export function match(
  db: Database,
  principal: MemoryEvidence.Principal,
  filters: readonly MemoryEvidence.ViewFilter[],
  generation: string,
  evidenceVisible: GlobalOperations.EvidenceVisibility,
  folded: boolean,
  stats: { decoded: number },
): readonly GlobalOperations.ProjectedNode[][] {
  const scopes = new Map<
    string,
    { filter: MemoryEvidence.ViewFilter; filters: MemoryEvidence.ViewFilter[]; indexes: number[] }
  >()
  filters.forEach((input, index) => {
    const filter = GlobalOperations.decodeFilter(input)
    const key = GlobalOperations.scopeKey(filter)
    const scope = scopes.get(key)
    if (scope) {
      scope.filters.push(filter)
      scope.indexes.push(index)
      return
    }
    scopes.set(key, { filter, filters: [filter], indexes: [index] })
  })
  const answers = new Map<number, GlobalOperations.ProjectedNode[]>()
  for (const scope of scopes.values()) {
    const corpus = candidates(db, scope.filter, scope.filters, folded, stats)
    const pages = GlobalOperations.match(corpus, principal, scope.filters, generation, evidenceVisible)
    scope.indexes.forEach((index, position) => answers.set(index, pages[position] ?? []))
  }
  // The answers keep the order of the requested filters.
  return filters.map((_, index) => answers.get(index) ?? [])
}

/**
 * Selects the candidate nodes of one scope and hydrates only what they need.
 * The narrowing is always a superset: a token of the stored text appears
 * verbatim in the stored payload, so it can never be hidden by it. The exact
 * token match stays in the hydrated projection.
 */
function candidates(
  db: Database,
  filter: MemoryEvidence.ViewFilter,
  filters: readonly MemoryEvidence.ViewFilter[],
  folded: boolean,
  stats: { decoded: number },
): GlobalOperations.Corpus {
  const terms = [...new Set(filters.flatMap((item) => lexical(item.text ?? "")))]
  const scope = scopeClauses(filter)
  const narrowing = narrow(db, terms, folded)
  const rows = db
    .query<Row, SQLQueryBindings[]>(
      `WITH narrowed AS (
         SELECT s.id AS supportID, s.payload AS supportPayload, e.id AS evidenceID, e.payload AS evidencePayload,
                json_extract(s.payload, '$.target.nodeID') AS nodeID${narrowing.text}
           FROM global_support s JOIN global_evidence e ON e.id = s.evidence_id
          WHERE json_extract(s.payload, '$.target.type') = 'node'${scope.sql}
       )
       SELECT supportID, supportPayload, evidenceID, evidencePayload, nodeID FROM narrowed${narrowing.where}`,
    )
    .all(...scope.params, ...narrowing.params)
  const nodes = new Set<string>()
  for (const row of rows) {
    const support = Schema.decodeUnknownSync(MemoryEvidence.Support)(JSON.parse(row.supportPayload))
    stats.decoded += 1
    const tokens = GlobalOperations.supportTokens({
      label: support.label,
      content: support.content ?? "",
      metadata: support.metadata,
    })
    // A filter without text matches every authorized node of its scope.
    if (terms.length && !terms.some((term) => tokens.includes(` ${term} `))) continue
    nodes.add(row.nodeID)
  }
  return hydrate(db, filter, scope, [...nodes].toSorted(), stats)
}

/** Fetches the nodes, supports and evidence a candidate selection needs. */
function hydrate(
  db: Database,
  filter: MemoryEvidence.ViewFilter,
  scope: { sql: string; params: SQLQueryBindings[] },
  nodeIDs: readonly string[],
  stats: { decoded: number },
): GlobalOperations.Corpus {
  if (!nodeIDs.length) return { nodes: [], evidence: [], supports: [] }
  const kinds = filter.kinds?.length
    ? ` AND json_extract(n.payload, '$.kind') IN (${filter.kinds.map(() => "?").join(",")})`
    : ""
  const rows = db
    .query<Row, SQLQueryBindings[]>(
      `SELECT n.id AS nodeID, n.payload AS nodePayload, s.id AS supportID, s.payload AS supportPayload,
              e.id AS evidenceID, e.payload AS evidencePayload
         FROM global_support s
         JOIN global_evidence e ON e.id = s.evidence_id
         JOIN global_node n ON n.id = json_extract(s.payload, '$.target.nodeID')
        WHERE json_extract(s.payload, '$.target.type') = 'node'${scope.sql}${kinds}
          AND n.id IN (${nodeIDs.map(() => "?").join(",")})
        ORDER BY n.id, s.id`,
    )
    .all(...scope.params, ...(filter.kinds?.length ? filter.kinds : []), ...nodeIDs)
  const nodes = new Map<string, MemoryEvidence.GlobalNode>()
  const evidence = new Map<string, MemoryEvidence.Evidence>()
  const supports = new Map<string, MemoryEvidence.Support>()
  for (const row of rows) {
    if (row.nodePayload && !nodes.has(row.nodeID))
      nodes.set(row.nodeID, Schema.decodeUnknownSync(MemoryEvidence.GlobalNode)(JSON.parse(row.nodePayload)))
    if (!evidence.has(row.evidenceID))
      evidence.set(row.evidenceID, Schema.decodeUnknownSync(MemoryEvidence.Evidence)(JSON.parse(row.evidencePayload)))
    supports.set(row.supportID, Schema.decodeUnknownSync(MemoryEvidence.Support)(JSON.parse(row.supportPayload)))
    stats.decoded += 1
  }
  return { nodes: [...nodes.values()], evidence: [...evidence.values()], supports: [...supports.values()] }
}

/** The scope of a filter decides which supports a node may project. */
function scopeClauses(filter: MemoryEvidence.ViewFilter) {
  const clauses: string[] = []
  const params: SQLQueryBindings[] = []
  if (filter.projectKeys) {
    if (!filter.projectKeys.length) clauses.push("1 = 0")
    else {
      clauses.push(`json_extract(e.payload, '$.origin.projectKey') IN (${filter.projectKeys.map(() => "?").join(",")})`)
      params.push(...filter.projectKeys)
    }
  }
  if (filter.withoutProject) clauses.push("json_extract(e.payload, '$.origin.projectKey') IS NULL")
  if (filter.sessionIDs) {
    if (!filter.sessionIDs.length) clauses.push("1 = 0")
    else {
      clauses.push(`json_extract(e.payload, '$.origin.sessionID') IN (${filter.sessionIDs.map(() => "?").join(",")})`)
      params.push(...filter.sessionIDs)
    }
  }
  if (filter.source) {
    clauses.push("json_extract(e.payload, '$.origin.kind') = ?")
    params.push(filter.source)
  }
  return { sql: clauses.map((clause) => ` AND ${clause}`).join(""), params }
}

/**
 * Narrows the candidate selection by term. The folded text is computed once per
 * stored row, and the narrowing only removes rows whose folded text cannot
 * contain any of the terms.
 */
function narrow(db: Database, terms: readonly string[], folded: boolean) {
  if (!terms.length) return { text: "", where: "", params: [] as SQLQueryBindings[] }
  if (folded)
    return {
      text: ", fold(s.payload) AS folded",
      where: ` WHERE (${terms.map(() => "instr(folded, ?) > 0").join(" OR ")})`,
      params: terms as SQLQueryBindings[],
    }
  // Without the folding function the payload is only comparable when it holds
  // no character that folding would change.
  const foreign = db
    .query<{ found: number }, []>("SELECT 1 AS found FROM global_support WHERE payload GLOB '*[^ -~]*' LIMIT 1")
    .get()
  if (foreign) return { text: "", where: "", params: [] as SQLQueryBindings[] }
  return {
    text: "",
    where: ` WHERE (${terms.map(() => "s.payload LIKE ?").join(" OR ")})`,
    params: terms.map((term) => `%${term}%`),
  }
}
export * as GlobalSqlite from "./global-sqlite"
