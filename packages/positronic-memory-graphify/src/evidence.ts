import { Schema } from "effect"
import { fingerprint } from "./operations"
import { MemoryGraphError, MemoryNodeKind, MemoryMetadata } from "./schema"

export const GLOBAL_MEMORY_SCHEMA_VERSION = 3
const ID = Schema.String.check(
  Schema.isMinLength(1),
  Schema.isMaxLength(256),
  Schema.isPattern(/^[^\u0000-\u001f\u007f]+$/u),
)
export const ProjectKey = Schema.String.check(Schema.isPattern(/^(?!global$)[A-Za-z0-9_-]{1,128}$/))
const Timestamp = Schema.String.check(Schema.isPattern(/^\d{4}-\d\d-\d\dT/))
export const GraphContext = Schema.Struct({ scope: Schema.Literal("global") })
export const Origin = Schema.Struct({
  version: Schema.Literal(1),
  kind: Schema.Literals(["session", "manual", "file"]),
  id: ID,
  projectKey: Schema.optional(ProjectKey),
  sessionID: Schema.optional(ID),
  messageID: Schema.optional(ID),
  resolution: Schema.Literals(["verified", "unresolved"]),
})
export type Origin = Schema.Schema.Type<typeof Origin>
export const Access = Schema.Struct({
  visibility: Schema.Literals(["global", "project", "session", "principal", "unresolved"]),
  principalID: Schema.optional(ID),
})
export type Access = Schema.Schema.Type<typeof Access>
export const Evidence = Schema.Struct({
  version: Schema.Literal(1),
  id: ID,
  revision: ID,
  origin: Origin,
  sourceRevision: ID,
  fingerprint: ID,
  extractorVersion: ID,
  observedAt: Timestamp,
  validity: Schema.Literals(["valid", "retracted", "superseded"]),
  suppressed: Schema.optional(Schema.Boolean),
  access: Access,
})
export type Evidence = Schema.Schema.Type<typeof Evidence>
export const GlobalNode = Schema.Struct({
  id: ID,
  domain: ID,
  semanticKey: ID,
  origin: Schema.optional(Origin),
  kind: MemoryNodeKind,
  revision: ID,
  createdAt: Timestamp,
  updatedAt: Timestamp,
})
export type GlobalNode = Schema.Schema.Type<typeof GlobalNode>
export const Support = Schema.Struct({
  version: Schema.Literal(1),
  id: ID,
  evidenceID: ID,
  target: Schema.Union([
    Schema.Struct({ type: Schema.Literal("node"), nodeID: ID }),
    Schema.Struct({ type: Schema.Literal("edge"), sourceID: ID, targetID: ID, relation: ID }),
  ]),
  access: Access,
  label: Schema.optional(Schema.String.check(Schema.isMaxLength(1000))),
  content: Schema.optional(Schema.String.check(Schema.isMaxLength(32000))),
  metadata: Schema.optional(MemoryMetadata),
})
export type Support = Schema.Schema.Type<typeof Support>
export const ViewFilter = Schema.Struct({
  projectKeys: Schema.optional(Schema.Array(ProjectKey)),
  sessionIDs: Schema.optional(Schema.Array(ID)),
  withoutProject: Schema.optional(Schema.Boolean),
  source: Schema.optional(Schema.Literals(["session", "manual", "file"])),
  kinds: Schema.optional(Schema.Array(MemoryNodeKind)),
  text: Schema.optional(Schema.String.check(Schema.isMaxLength(1000))),
  limit: Schema.optional(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1000 }))),
  cursor: Schema.optional(Schema.String.check(Schema.isMaxLength(8000))),
})
export type ViewFilter = Schema.Schema.Type<typeof ViewFilter>
const Count = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))
export const Coverage = Schema.Struct({
  version: Schema.Literal(1),
  sources: Count,
  pending: Count,
  recent: Count,
  active: Count,
  unavailable: Count,
  empty: Count,
  consolidated: Count,
  limited: Schema.Boolean,
  nextCursor: Schema.optional(Schema.String),
})
export type Coverage = Schema.Schema.Type<typeof Coverage>
export const GlobalDocument = Schema.Struct({
  version: Schema.Literal(GLOBAL_MEMORY_SCHEMA_VERSION),
  context: GraphContext,
  revision: ID,
  nodes: Schema.Array(GlobalNode),
  evidence: Schema.Array(Evidence),
  supports: Schema.Array(Support),
})
export type GlobalDocument = Schema.Schema.Type<typeof GlobalDocument>

/** Server-owned grants. Never deserialize these from a view or mutation request. */
export interface Grant {
  readonly projectKeys: readonly string[]
  readonly sessionIDs: readonly string[]
  readonly global: boolean
}
export interface Principal {
  readonly id: string
  readonly authorizationRevision: string
  readonly administrative: boolean
  readonly read: Grant
  readonly write: Grant
  readonly traverse: Grant
  readonly provenance: Grant
}
export type Permission = "read" | "write" | "traverse" | "provenance"
export function permits(evidence: Evidence, access: Access, principal: Principal, permission: Permission): boolean {
  const grant = principal[permission]
  if (
    evidence.origin.resolution === "unresolved" &&
    (evidence.access.principalID !== principal.id || access.principalID !== principal.id)
  )
    return false
  if (evidence.origin.projectKey ? !grant.projectKeys.includes(evidence.origin.projectKey) : !grant.global) return false
  return [evidence.access, access].every((rule) => {
    if (rule.visibility === "global") return !evidence.origin.projectKey && grant.global
    if (rule.visibility === "project") return !!evidence.origin.projectKey
    if (rule.visibility === "session")
      return !!evidence.origin.sessionID && grant.sessionIDs.includes(evidence.origin.sessionID)
    return rule.principalID === principal.id
  })
}
export function originID(origin: Origin): string {
  if (origin.kind === "file") return `origin-${fingerprint([2, "file", origin.id])}`
  return `origin-${fingerprint([1, origin.kind, origin.id, origin.projectKey ?? null, origin.sessionID ?? null, origin.messageID ?? null, origin.resolution])}`
}
export function observationID(origin: Origin, domain: string, key: string): string {
  return `observation-${fingerprint([3, originID(origin), domain, key])}`
}
/** The caller must supply a qualified semantic key; labels alone are not identity. */
export function entityID(domain: string, kind: GlobalNode["kind"], semanticKey: string): string {
  if (!domain.trim() || !semanticKey.trim()) throw invalid("qualified entity identity required")
  return `entity-${fingerprint([3, domain, kind, semanticKey])}`
}
export const evidenceID = (origin: Origin, sourceRevision: string, extractorVersion: string) =>
  `evidence-${fingerprint([1, originID(origin), sourceRevision, extractorVersion])}`
export const supportID = (evidenceID: string, target: Support["target"]) =>
  `support-${fingerprint([1, evidenceID, target.type === "node" ? ["node", target.nodeID] : ["edge", target.sourceID, target.targetID, target.relation]])}`
export const emptyDocument = (): GlobalDocument => ({
  version: 3,
  context: { scope: "global" },
  revision: crypto.randomUUID(),
  nodes: [],
  evidence: [],
  supports: [],
})
const invalid = (message: string) => new MemoryGraphError({ reason: "invalid-input", message })

export function validateDocument(input: unknown): GlobalDocument {
  const doc = Schema.decodeUnknownSync(GlobalDocument)(input)
  for (const entries of [doc.nodes, doc.evidence, doc.supports])
    if (new Set(entries.map((item) => item.id)).size !== entries.length)
      throw invalid("duplicate global memory identity")
  const nodes = new Set(doc.nodes.map((node) => node.id))
  const evidence = new Map(doc.evidence.map((item) => [item.id, item]))
  for (const item of doc.evidence) {
    if (item.origin.kind === "session" && !item.origin.sessionID)
      throw invalid("session evidence requires session identity")
    if (!Number.isFinite(Date.parse(item.observedAt))) throw invalid("invalid evidence timestamp")
    validateAccess(item, item.access)
  }
  for (const node of doc.nodes) {
    const expected = node.origin
      ? observationID(node.origin, node.domain, node.semanticKey)
      : entityID(node.domain, node.kind, node.semanticKey)
    if (node.id !== expected || (node.kind === "observation" && !node.origin))
      throw invalid("node identity must include qualified domain and origin")
    if (![node.createdAt, node.updatedAt].every((time) => Number.isFinite(Date.parse(time))))
      throw invalid("invalid node timestamp")
  }
  for (const support of doc.supports) {
    const item = evidence.get(support.evidenceID)
    if (!item) throw invalid("missing supporting evidence")
    validateAccess(item, support.access)
    if (JSON.stringify(support.metadata ?? {}).length > 8000) throw invalid("support metadata exceeds limit")
    if (support.target.type === "node") {
      if (!nodes.has(support.target.nodeID) || !support.content?.trim()) throw invalid("invalid node support")
    } else if (!nodes.has(support.target.sourceID) || !nodes.has(support.target.targetID))
      throw invalid("invalid edge support")
  }
  return doc
}
function validateAccess(evidence: Evidence, access: Access) {
  if (
    (access.visibility === "project" && !evidence.origin.projectKey) ||
    (access.visibility === "global" && !!evidence.origin.projectKey) ||
    (access.visibility === "session" && !evidence.origin.sessionID) ||
    (["principal", "unresolved"].includes(access.visibility) && !access.principalID) ||
    (evidence.origin.resolution === "unresolved" && !["principal", "unresolved"].includes(access.visibility))
  )
    throw invalid("invalid evidence access constraint")
}
export * as MemoryEvidence from "./evidence"
