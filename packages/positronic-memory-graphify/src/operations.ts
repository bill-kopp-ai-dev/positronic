import { createHash } from "node:crypto"
import {
  MemoryGraphError,
  contextFor,
  storageID,
  validID,
  type MemoryNode,
  type MemoryRef,
  type RetrievalQuery,
  type MutationOptions,
  type MemoryEdge,
  type TraversalOptions,
} from "./schema"

export const fingerprint = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex")
export const revision = (node: MemoryNode) => node.revision ?? `v1-${fingerprint(node)}`
export const ref = (node: MemoryNode): MemoryRef => ({
  context:
    node.scope === "global"
      ? { scope: "global" }
      : node.scope === "project"
        ? { scope: "project", projectKey: node.projectKey! }
        : { scope: "session", projectKey: node.projectKey!, sessionID: node.sessionID! },
  id: node.id,
})
export const identity = (value: MemoryRef) => storageID({ ...value.context, id: value.id })
export const lexical = (value: string): string[] =>
  value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .match(/[\p{L}\p{N}_-]+/gu) ?? []
export const order = (a: MemoryNode, b: MemoryNode) =>
  b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id)
export function matches(node: MemoryNode, query: RetrievalQuery): boolean {
  if (node.scope !== query.scope || node.projectKey !== query.projectKey || node.sessionID !== query.sessionID)
    return false
  if (query.kinds && !query.kinds.includes(node.kind)) return false
  if (query.source && node.metadata?.source !== query.source) return false
  const terms = lexical(`${node.content} ${Object.values(node.metadata ?? {}).join(" ")}`)
  return lexical(query.text ?? "").every((term) => terms.includes(term))
}
export function select(nodes: readonly MemoryNode[], value: MemoryRef | string): MemoryNode {
  if (typeof value !== "string") {
    const invalid = contextFor(value.context)
    if (invalid instanceof MemoryGraphError) throw invalid
  }
  const id = typeof value === "string" ? value : value.id
  if (!validID(id)) throw new MemoryGraphError({ reason: "invalid-input", message: "invalid memory id" })
  const found = nodes.filter((node) =>
    typeof value === "string" ? node.id === value : identity(ref(node)) === identity(value),
  )
  if (found.length !== 1)
    throw new MemoryGraphError({
      reason: found.length ? "ambiguous-id" : "not-found",
      message: "memory reference does not identify exactly one node",
    })
  return found[0]
}
export function mutate(input: MemoryNode, previous: MemoryNode | undefined, options: MutationOptions = {}): MemoryNode {
  if (
    (options.ifAbsent && previous) ||
    (options.expectedRevision !== undefined && (!previous || revision(previous) !== options.expectedRevision))
  ) {
    throw new MemoryGraphError({ reason: "conflict", message: "memory revision changed" })
  }
  const now = new Date().toISOString()
  return {
    ...input,
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
    revision: crypto.randomUUID(),
    edges: input.edges ?? previous?.edges ?? [],
  }
}
export function checkRevision(node: MemoryNode, expected?: string) {
  if (expected !== undefined && revision(node) !== expected)
    throw new MemoryGraphError({ reason: "conflict", message: "memory revision changed" })
}
export interface MemoryPage {
  readonly items: readonly { readonly node: MemoryNode; readonly revision: string }[]
  readonly nextCursor?: string
  readonly truncated: boolean
  readonly revision: string
}
export type PageQuery = RetrievalQuery & { readonly cursor?: string }
export function page(nodes: readonly MemoryNode[], query: PageQuery): MemoryPage {
  const filtered = nodes.filter((node) => matches(node, query)).toSorted(order)
  const snapshot = fingerprint(
    nodes
      .filter((node) => matches(node, { ...query, text: undefined, kinds: undefined, source: undefined }))
      .toSorted(order)
      .map((node) => [identity(ref(node)), revision(node)]),
  )
  const filters = fingerprint({ ...query, cursor: undefined })
  let offset = 0
  if (query.cursor) {
    const cursor = JSON.parse(Buffer.from(query.cursor, "base64url").toString()) as {
      snapshot: string
      filters: string
      offset: number
    }
    if (
      cursor.snapshot !== snapshot ||
      cursor.filters !== filters ||
      !Number.isInteger(cursor.offset) ||
      cursor.offset < 0 ||
      cursor.offset > filtered.length
    )
      throw new MemoryGraphError({ reason: "conflict", message: "memory cursor is stale or belongs to another query" })
    offset = cursor.offset
  }
  const limit = query.limit ?? 50
  const items = filtered.slice(offset, offset + limit).map((node) => ({ node, revision: revision(node) }))
  const truncated = offset + items.length < filtered.length
  return {
    items,
    revision: snapshot,
    truncated,
    ...(truncated
      ? {
          nextCursor: Buffer.from(JSON.stringify({ snapshot, filters, offset: offset + items.length })).toString(
            "base64url",
          ),
        }
      : {}),
  }
}
export function walk(edges: readonly MemoryEdge[], start: string, options: TraversalOptions): readonly MemoryEdge[] {
  const direction = options.direction ?? "both"
  const limit = options.limit ?? 100
  const seen = new Set<string>()
  const result: MemoryEdge[] = []
  let frontier = new Set([start])
  for (let depth = 0; depth < (options.depth ?? 1) && frontier.size && result.length < limit; depth++) {
    const next = new Set<string>()
    for (const edge of edges.toSorted((a, b) =>
      `${a.sourceID}:${a.relation}:${a.targetID}`.localeCompare(`${b.sourceID}:${b.relation}:${b.targetID}`),
    )) {
      const outbound = direction !== "inbound" && frontier.has(edge.sourceID)
      const inbound = direction !== "outbound" && frontier.has(edge.targetID)
      if (!outbound && !inbound) continue
      const key = fingerprint(edge)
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
export function failure(cause: unknown): MemoryGraphError {
  return cause instanceof MemoryGraphError
    ? cause
    : new MemoryGraphError({ reason: "invalid-input", message: "invalid memory operation or cursor" })
}

export * as MemoryOperations from "./operations"
