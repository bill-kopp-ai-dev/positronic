import { Schema } from "effect"
import { fingerprint, lexical, walk } from "./operations"
import { MemoryGraphError, type MemoryEdge, type TraversalOptions } from "./schema"
import { MemoryEvidence } from "./evidence"

export interface ProjectedNode {
  readonly id: string
  readonly scope: "global"
  readonly kind: MemoryEvidence.GlobalNode["kind"]
  readonly content: string
  readonly revision: string
  readonly createdAt: string
  readonly updatedAt: string
  readonly contributions: readonly {
    readonly label?: string
    readonly content: string
    readonly metadata?: Record<string, string>
    readonly evidence?: MemoryEvidence.Evidence
  }[]
}
export interface Projection {
  readonly nodes: readonly ProjectedNode[]
  readonly edges: readonly MemoryEdge[]
  readonly authorizedTotal: number
  readonly filteredTotal: number
}
export interface GlobalPage extends Projection {
  readonly revision: string
  readonly truncated: boolean
  readonly nextCursor?: string
}
export type EvidenceVisibility = (sourceId: string, sourceRevision: string) => boolean

/** Project supports first: private labels, search hits, edge paths and totals never enter the view. */
export function project(
  doc: MemoryEvidence.GlobalDocument,
  principal: MemoryEvidence.Principal,
  filter: MemoryEvidence.ViewFilter = {},
  permission: "read" | "traverse" = "read",
  evidenceVisible: EvidenceVisibility = () => true,
): Projection {
  const evidence = new Map(
    doc.evidence
      .filter(
        (item) =>
          item.validity === "valid" &&
          (item.origin.kind !== "file" || evidenceVisible(item.origin.id, item.sourceRevision)),
      )
      .map((item) => [item.id, item]),
  )
  const supports = doc.supports.filter((support) => {
    const item = evidence.get(support.evidenceID)
    return (
      !!item &&
      MemoryEvidence.permits(item, support.access, principal, "read") &&
      (permission === "read" || MemoryEvidence.permits(item, support.access, principal, permission))
    )
  })
  const authorizedTotal = new Set(supports.flatMap((item) => (item.target.type === "node" ? [item.target.nodeID] : [])))
    .size
  const filtered = supports.filter((support) => {
    const origin = evidence.get(support.evidenceID)!.origin
    return (
      (!filter.projectKeys || (!!origin.projectKey && filter.projectKeys.includes(origin.projectKey))) &&
      (!filter.withoutProject || !origin.projectKey) &&
      (!filter.sessionIDs || (!!origin.sessionID && filter.sessionIDs.includes(origin.sessionID))) &&
      (!filter.source || filter.source === origin.kind)
    )
  })
  const nodes = doc.nodes
    .flatMap((node) => {
      if (filter.kinds && !filter.kinds.includes(node.kind)) return []
      const selected = filtered
        .filter((item) => item.target.type === "node" && item.target.nodeID === node.id)
        .toSorted((a, b) => a.id.localeCompare(b.id))
      if (!selected.length) return []
      const contributions = selected.map((support) => {
        const item = evidence.get(support.evidenceID)!
        const provenance = MemoryEvidence.permits(item, support.access, principal, "provenance")
        return {
          label: support.label,
          content: support.content!,
          metadata: provenance ? support.metadata : undefined,
          evidence: provenance ? item : undefined,
        }
      })
      const terms = lexical(
        contributions
          .map((item) => `${item.label ?? ""} ${item.content} ${Object.values(item.metadata ?? {}).join(" ")}`)
          .join(" "),
      )
      if (!lexical(filter.text ?? "").every((term) => terms.includes(term))) return []
      // The internal revision may include denied changes. Expose a revision of this projection only.
      return [
        {
          id: node.id,
          scope: "global" as const,
          kind: node.kind,
          content: contributions.map((item) => item.content).join("\n"),
          contributions,
          revision: fingerprint([node.id, node.kind, contributions]),
          createdAt:
            contributions.flatMap((item) => (item.evidence ? [item.evidence.observedAt] : [])).toSorted()[0] ??
            "unavailable",
          updatedAt:
            contributions
              .flatMap((item) => (item.evidence ? [item.evidence.observedAt] : []))
              .toSorted()
              .at(-1) ?? "unavailable",
        },
      ]
    })
    .toSorted((a, b) => a.id.localeCompare(b.id))
  const ids = new Set(nodes.map((node) => node.id))
  const edges = [
    ...new Map(
      filtered.flatMap((support) => {
        if (support.target.type !== "edge" || !ids.has(support.target.sourceID) || !ids.has(support.target.targetID))
          return []
        const edge = {
          sourceID: support.target.sourceID,
          targetID: support.target.targetID,
          relation: support.target.relation,
          metadata: MemoryEvidence.permits(evidence.get(support.evidenceID)!, support.access, principal, "provenance")
            ? support.metadata
            : undefined,
        }
        return [[fingerprint(edge), edge] as const]
      }),
    ).values(),
  ].toSorted((a, b) => fingerprint(a).localeCompare(fingerprint(b)))
  return { nodes, edges, authorizedTotal, filteredTotal: nodes.length }
}
const Cursor = Schema.Struct({
  version: Schema.Literal(1),
  binding: Schema.String,
  offset: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
})
export function page(
  doc: MemoryEvidence.GlobalDocument,
  principal: MemoryEvidence.Principal,
  input: MemoryEvidence.ViewFilter,
  generation: string,
  evidenceVisible: EvidenceVisibility = () => true,
): GlobalPage {
  const decoded = Schema.decodeUnknownOption(MemoryEvidence.ViewFilter)(input)
  if (decoded._tag === "None")
    throw new MemoryGraphError({ reason: "invalid-input", message: "invalid global memory filter" })
  const filter = decoded.value
  const view = project(doc, principal, filter, "read", evidenceVisible)
  const binding = fingerprint([generation, principal, { ...filter, cursor: undefined }, view])
  const offset = filter.cursor ? decodeCursor(filter.cursor) : undefined
  if (offset && (offset.binding !== binding || offset.offset > view.nodes.length))
    throw new MemoryGraphError({
      reason: "conflict",
      message: "memory cursor authorization, filter or generation changed",
    })
  const start = offset?.offset ?? 0
  const nodes = view.nodes.slice(start, start + (filter.limit ?? 50)).map((node) => bindNode(node, generation))
  const ids = new Set(nodes.map((node) => node.id))
  const truncated = start + nodes.length < view.nodes.length
  return {
    ...view,
    nodes,
    edges: view.edges.filter((edge) => ids.has(edge.sourceID) && ids.has(edge.targetID)),
    revision: binding,
    truncated,
    nextCursor: truncated
      ? Buffer.from(JSON.stringify({ version: 1, binding, offset: start + nodes.length })).toString("base64url")
      : undefined,
  }
}
export function traverse(
  doc: MemoryEvidence.GlobalDocument,
  principal: MemoryEvidence.Principal,
  start: string,
  options: TraversalOptions,
  evidenceVisible: EvidenceVisibility = () => true,
): readonly MemoryEdge[] {
  const view = project(doc, principal, {}, "traverse", evidenceVisible)
  if (!view.nodes.some((node) => node.id === start))
    throw new MemoryGraphError({ reason: "not-found", message: "memory node unavailable" })
  return walk(view.edges, start, options)
}
function decodeCursor(value: string) {
  const json = Schema.decodeUnknownOption(Schema.UnknownFromJsonString)(Buffer.from(value, "base64url").toString())
  const cursor = json._tag === "Some" ? Schema.decodeUnknownOption(Cursor)(json.value) : undefined
  if (!cursor || cursor._tag === "None")
    throw new MemoryGraphError({ reason: "invalid-input", message: "invalid global memory cursor" })
  return cursor.value
}
export function bindNode(node: ProjectedNode, generation: string): ProjectedNode {
  return {
    ...node,
    revision: fingerprint([generation, node.revision]),
    contributions: node.contributions.map((item) => ({
      ...item,
      evidence: item.evidence
        ? { ...item.evidence, revision: `generation:${generation}:${item.evidence.revision}` }
        : undefined,
    })),
  }
}
export * as GlobalOperations from "./global-operations"
