import { Schema } from "effect"

export const MEMORY_SCHEMA_VERSION = 2

export const MemoryScope = Schema.Literals(["global", "project", "session"]).annotate({
  identifier: "PositronicMemoryScope",
})
export type MemoryScope = Schema.Schema.Type<typeof MemoryScope>

export const MemoryNodeKind = Schema.Literals(["fact", "entity", "decision", "observation"]).annotate({
  identifier: "PositronicMemoryNodeKind",
})
export type MemoryNodeKind = Schema.Schema.Type<typeof MemoryNodeKind>

export const MemoryMetadata = Schema.Record(Schema.String, Schema.String).annotate({
  identifier: "PositronicMemoryMetadata",
})
export type MemoryMetadata = Schema.Schema.Type<typeof MemoryMetadata>

export const MemoryEdge = Schema.Struct({
  sourceID: Schema.String,
  targetID: Schema.String,
  relation: Schema.String,
  metadata: Schema.optional(MemoryMetadata),
}).annotate({ identifier: "PositronicMemoryEdge" })

export type MemoryEdge = Schema.Schema.Type<typeof MemoryEdge>

export const MemoryContext = Schema.Union([
  Schema.Struct({ scope: Schema.Literal("global") }),
  Schema.Struct({ scope: Schema.Literal("project"), projectKey: Schema.String }),
  Schema.Struct({ scope: Schema.Literal("session"), projectKey: Schema.String, sessionID: Schema.String }),
]).annotate({ identifier: "PositronicMemoryContext" })

export type MemoryContext = Schema.Schema.Type<typeof MemoryContext>
export const MemoryRef = Schema.Struct({ context: MemoryContext, id: Schema.String }).annotate({
  identifier: "PositronicMemoryRef",
})
export type MemoryRef = Schema.Schema.Type<typeof MemoryRef>
export const MutationOptions = Schema.Struct({
  expectedRevision: Schema.optional(Schema.String),
  ifAbsent: Schema.optional(Schema.Boolean),
})
export type MutationOptions = Schema.Schema.Type<typeof MutationOptions>

export const MemoryNode = Schema.Struct({
  id: Schema.String,
  revision: Schema.optional(Schema.String),
  scope: MemoryScope,
  projectKey: Schema.optional(Schema.String),
  sessionID: Schema.optional(Schema.String),
  kind: MemoryNodeKind,
  content: Schema.String,
  metadata: Schema.optional(MemoryMetadata),
  createdAt: Schema.String,
  updatedAt: Schema.String,
  edges: Schema.optional(Schema.Array(MemoryEdge)),
}).annotate({ identifier: "PositronicMemoryNode" })

export type MemoryNode = Schema.Schema.Type<typeof MemoryNode>

export const RetrievalQuery = Schema.Struct({
  scope: MemoryScope,
  projectKey: Schema.optional(Schema.String),
  sessionID: Schema.optional(Schema.String),
  text: Schema.optional(Schema.String),
  source: Schema.optional(Schema.String),
  kinds: Schema.optional(Schema.Array(MemoryNodeKind)),
  limit: Schema.optional(Schema.Number),
}).annotate({ identifier: "PositronicRetrievalQuery" })

export type RetrievalQuery = Schema.Schema.Type<typeof RetrievalQuery>

export const TraversalOptions = Schema.Struct({
  depth: Schema.optional(Schema.Number),
  direction: Schema.optional(Schema.Literals(["outbound", "inbound", "both"])),
  limit: Schema.optional(Schema.Number),
}).annotate({ identifier: "PositronicTraversalOptions" })

export type TraversalOptions = Schema.Schema.Type<typeof TraversalOptions>

export class MemoryGraphError extends Schema.TaggedErrorClass<MemoryGraphError>()("MemoryGraphError", {
  reason: Schema.Literals([
    "context-limit",
    "invalid-input",
    "io",
    "not-found",
    "sqlite",
    "conflict",
    "ambiguous-id",
    "busy",
    "forbidden",
  ]),
  message: Schema.String,
  path: Schema.optional(Schema.String),
}) {}

export function contextFor(node: Pick<MemoryNode, "scope" | "projectKey" | "sessionID">): string | MemoryGraphError {
  if (node.scope === "global") {
    if (node.projectKey !== undefined || node.sessionID !== undefined) {
      return new MemoryGraphError({
        reason: "invalid-input",
        message: "global memory must not include project or session context",
      })
    }
    return "global"
  }
  if (!node.projectKey?.trim()) {
    return new MemoryGraphError({ reason: "invalid-input", message: `${node.scope} memory requires a project key` })
  }
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(node.projectKey) || node.projectKey === "global") {
    return new MemoryGraphError({
      reason: "invalid-input",
      message: "project memory requires a canonical base64url project key",
    })
  }
  if (node.scope === "project") {
    if (node.sessionID !== undefined) {
      return new MemoryGraphError({ reason: "invalid-input", message: "project memory must not include a session id" })
    }
    return node.projectKey
  }
  if (!node.sessionID?.trim() || !validID(node.sessionID)) {
    return new MemoryGraphError({ reason: "invalid-input", message: "session memory requires a session id" })
  }
  return node.projectKey
}

export function validateNode(node: MemoryNode): MemoryGraphError | undefined {
  if (!validID(node.id) || !node.content.trim() || node.content.length > 32000) {
    return new MemoryGraphError({ reason: "invalid-input", message: "memory id and content must not be empty" })
  }
  if (![node.createdAt, node.updatedAt].every((value) => Number.isFinite(Date.parse(value)))) {
    return new MemoryGraphError({ reason: "invalid-input", message: "invalid memory timestamp" })
  }
  if (JSON.stringify(node.metadata ?? {}).length > 8000 || (node.edges?.length ?? 0) > 200) {
    return new MemoryGraphError({ reason: "invalid-input", message: "memory metadata or relations exceed limits" })
  }
  const context = contextFor(node)
  if (context instanceof MemoryGraphError) return context
  if (
    node.edges?.some(
      (edge) =>
        edge.sourceID !== node.id ||
        !validID(edge.targetID) ||
        !validID(edge.relation) ||
        JSON.stringify(edge.metadata ?? {}).length > 2000,
    )
  ) {
    return new MemoryGraphError({
      reason: "invalid-input",
      message: "memory edges must start at the upserted node and have a target and relation",
    })
  }
}

export function validateQuery(query: RetrievalQuery): MemoryGraphError | undefined {
  if ((query.text?.length ?? 0) > 1000)
    return new MemoryGraphError({ reason: "invalid-input", message: "query text exceeds limit" })
  const context = contextFor(query)
  if (context instanceof MemoryGraphError) return context
  if (query.limit !== undefined && (!Number.isInteger(query.limit) || query.limit < 1 || query.limit > 1000)) {
    return new MemoryGraphError({
      reason: "invalid-input",
      message: "memory query limit must be an integer from 1 to 1000",
    })
  }
}

export function validateTraversal(options: TraversalOptions): MemoryGraphError | undefined {
  if (options.depth !== undefined && (!Number.isInteger(options.depth) || options.depth < 1 || options.depth > 10)) {
    return new MemoryGraphError({ reason: "invalid-input", message: "traversal depth must be an integer from 1 to 10" })
  }
  if (options.limit !== undefined && (!Number.isInteger(options.limit) || options.limit < 1 || options.limit > 1000)) {
    return new MemoryGraphError({
      reason: "invalid-input",
      message: "traversal limit must be an integer from 1 to 1000",
    })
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

export function validID(value: string): boolean {
  return value.length > 0 && value.length <= 256 && !!value.trim() && !/[\u0000-\u001f\u007f]/u.test(value)
}
