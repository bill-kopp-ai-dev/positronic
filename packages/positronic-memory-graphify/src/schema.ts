import { Schema } from "effect"

export const MEMORY_SCHEMA_VERSION = 1

export const MemoryScope = Schema.Literals(["global", "project", "session"])
export type MemoryScope = Schema.Schema.Type<typeof MemoryScope>

export const MemoryNodeKind = Schema.Literals(["fact", "entity", "decision", "observation"])
export type MemoryNodeKind = Schema.Schema.Type<typeof MemoryNodeKind>

export const MemoryMetadata = Schema.Record(Schema.String, Schema.String)
export type MemoryMetadata = Schema.Schema.Type<typeof MemoryMetadata>

export const MemoryEdge = Schema.Struct({
  sourceID: Schema.String,
  targetID: Schema.String,
  relation: Schema.String,
  metadata: Schema.optional(MemoryMetadata),
})
export type MemoryEdge = Schema.Schema.Type<typeof MemoryEdge>

export const MemoryNode = Schema.Struct({
  id: Schema.String,
  scope: MemoryScope,
  projectKey: Schema.optional(Schema.String),
  sessionID: Schema.optional(Schema.String),
  kind: MemoryNodeKind,
  content: Schema.String,
  metadata: Schema.optional(MemoryMetadata),
  createdAt: Schema.String,
  updatedAt: Schema.String,
  edges: Schema.optional(Schema.Array(MemoryEdge)),
})
export type MemoryNode = Schema.Schema.Type<typeof MemoryNode>

export const RetrievalQuery = Schema.Struct({
  scope: MemoryScope,
  projectKey: Schema.optional(Schema.String),
  sessionID: Schema.optional(Schema.String),
  text: Schema.optional(Schema.String),
  kinds: Schema.optional(Schema.Array(MemoryNodeKind)),
  limit: Schema.optional(Schema.Number),
})
export type RetrievalQuery = Schema.Schema.Type<typeof RetrievalQuery>

export const TraversalOptions = Schema.Struct({
  depth: Schema.optional(Schema.Number),
  direction: Schema.optional(Schema.Literals(["outbound", "inbound", "both"])),
  limit: Schema.optional(Schema.Number),
})
export type TraversalOptions = Schema.Schema.Type<typeof TraversalOptions>

export class MemoryGraphError extends Schema.TaggedErrorClass<MemoryGraphError>()("MemoryGraphError", {
  reason: Schema.Literals(["context-limit", "invalid-input", "io", "not-found", "sqlite"]),
  message: Schema.String,
  path: Schema.optional(Schema.String),
}) {}

export function contextFor(node: Pick<MemoryNode, "scope" | "projectKey" | "sessionID">): string | MemoryGraphError {
  if (node.scope === "global") {
    if (node.projectKey !== undefined || node.sessionID !== undefined) {
      return new MemoryGraphError({ reason: "invalid-input", message: "global memory must not include project or session context" })
    }
    return "global"
  }
  if (!node.projectKey?.trim()) {
    return new MemoryGraphError({ reason: "invalid-input", message: `${node.scope} memory requires a project key` })
  }
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(node.projectKey) || node.projectKey === "global") {
    return new MemoryGraphError({ reason: "invalid-input", message: "project memory requires a canonical base64url project key" })
  }
  if (node.scope === "project") {
    if (node.sessionID !== undefined) {
      return new MemoryGraphError({ reason: "invalid-input", message: "project memory must not include a session id" })
    }
    return node.projectKey
  }
  if (!node.sessionID?.trim()) {
    return new MemoryGraphError({ reason: "invalid-input", message: "session memory requires a session id" })
  }
  return node.projectKey
}

export function validateNode(node: MemoryNode): MemoryGraphError | undefined {
  if (!node.id.trim() || !node.content.trim()) {
    return new MemoryGraphError({ reason: "invalid-input", message: "memory id and content must not be empty" })
  }
  const context = contextFor(node)
  if (context instanceof MemoryGraphError) return context
  if (node.edges?.some((edge) => edge.sourceID !== node.id || !edge.targetID.trim() || !edge.relation.trim())) {
    return new MemoryGraphError({ reason: "invalid-input", message: "memory edges must start at the upserted node and have a target and relation" })
  }
}

export function validateQuery(query: RetrievalQuery): MemoryGraphError | undefined {
  const context = contextFor(query)
  if (context instanceof MemoryGraphError) return context
  if (query.limit !== undefined && (!Number.isInteger(query.limit) || query.limit < 1 || query.limit > 1000)) {
    return new MemoryGraphError({ reason: "invalid-input", message: "memory query limit must be an integer from 1 to 1000" })
  }
}

export function validateTraversal(options: TraversalOptions): MemoryGraphError | undefined {
  if (options.depth !== undefined && (!Number.isInteger(options.depth) || options.depth < 1 || options.depth > 10)) {
    return new MemoryGraphError({ reason: "invalid-input", message: "traversal depth must be an integer from 1 to 10" })
  }
  if (options.limit !== undefined && (!Number.isInteger(options.limit) || options.limit < 1 || options.limit > 1000)) {
    return new MemoryGraphError({ reason: "invalid-input", message: "traversal limit must be an integer from 1 to 1000" })
  }
}

// Backends persist a context-qualified identity so a caller-controlled node ID
// can be reused safely in different project and session scopes.
export function storageID(node: Pick<MemoryNode, "id" | "scope" | "projectKey" | "sessionID">): string {
  return [node.scope, node.projectKey ?? "", node.sessionID ?? "", node.id].join("\u0000")
}

export function publicID(id: string): string {
  const separator = id.lastIndexOf("\u0000")
  return separator === -1 ? id : id.slice(separator + 1)
}

export function storageEdge(node: MemoryNode, edge: MemoryEdge): MemoryEdge {
  return {
    ...edge,
    sourceID: storageID(node),
    targetID: storageID({ ...node, id: edge.targetID }),
  }
}

export function publicEdge(edge: MemoryEdge): MemoryEdge {
  return { ...edge, sourceID: publicID(edge.sourceID), targetID: publicID(edge.targetID) }
}

export * as MemorySchema from "./schema"
