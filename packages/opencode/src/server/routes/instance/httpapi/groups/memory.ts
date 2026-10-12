import { Schema } from "effect"
import { HttpApiEndpoint, OpenApi } from "effect/unstable/httpapi"
import { MemoryGraph } from "@positronic/memory-graphify"
import { Run, Suggestion } from "@/positronic/memory/dream-store"
import { Request } from "@/positronic/memory/graph-operations"
import { NavigatorStatus, OperationStatus } from "@/positronic/memory/navigator"

export class MemoryInvalid extends Schema.ErrorClass<MemoryInvalid>("MemoryInvalid")(
  { reason: Schema.String, message: Schema.String },
  { httpApiStatus: 400 },
) {}
export class MemoryForbidden extends Schema.ErrorClass<MemoryForbidden>("MemoryForbidden")(
  { reason: Schema.String, message: Schema.String },
  { httpApiStatus: 403 },
) {}
export class MemoryMissing extends Schema.ErrorClass<MemoryMissing>("MemoryMissing")(
  { reason: Schema.String, message: Schema.String },
  { httpApiStatus: 404 },
) {}
export class MemoryConflict extends Schema.ErrorClass<MemoryConflict>("MemoryConflict")(
  { reason: Schema.String, message: Schema.String },
  { httpApiStatus: 409 },
) {}
export class MemoryUnavailable extends Schema.ErrorClass<MemoryUnavailable>("MemoryUnavailable")(
  { reason: Schema.String, message: Schema.String },
  { httpApiStatus: 503 },
) {}
export const MemoryErrors = [MemoryInvalid, MemoryForbidden, MemoryMissing, MemoryConflict, MemoryUnavailable] as const
export function asMemoryError(error: MemoryGraph.MemoryGraphError) {
  const input = { reason: error.reason, message: error.message }
  if (error.reason === "invalid-input") return new MemoryInvalid(input)
  if (error.reason === "forbidden") return new MemoryForbidden(input)
  if (error.reason === "not-found") return new MemoryMissing(input)
  if (["conflict", "ambiguous-id", "busy"].includes(error.reason)) return new MemoryConflict(input)
  return new MemoryUnavailable(input)
}
const root = "/experimental/positronic"
const NodeResult = Schema.Struct({ node: MemoryGraph.MemoryNode, revision: Schema.String })
export const Confirmation = Schema.Struct({
  action: Schema.Literals(["delete", "restore"]),
  ref: MemoryGraph.MemoryRef,
  revision: Schema.String,
  acknowledgeGlobal: Schema.optional(Schema.Boolean),
})
export const Save = Schema.Struct({
  ref: MemoryGraph.MemoryRef,
  kind: MemoryGraph.MemoryNodeKind,
  content: Schema.String,
  metadata: Schema.optional(MemoryGraph.MemoryMetadata),
  edges: Schema.optional(Schema.Array(MemoryGraph.MemoryEdge)),
  expectedRevision: Schema.optional(Schema.String),
  ifAbsent: Schema.optional(Schema.Boolean),
  acknowledgeGlobal: Schema.optional(Schema.Boolean),
})
const Page = Schema.Struct({
  items: Schema.Array(NodeResult),
  truncated: Schema.Boolean,
  nextCursor: Schema.optional(Schema.String),
  revision: Schema.String,
})
const Suppression = Schema.Struct({ ref: MemoryGraph.MemoryRef, revision: Schema.String, createdAt: Schema.String })
export const memoryEndpoints = [
  HttpApiEndpoint.get("memoryNavigatorStatus", `${root}/memory/navigator/status`, {
    success: NavigatorStatus,
    error: MemoryErrors,
  }).annotateMerge(
    OpenApi.annotations({
      identifier: "experimental.positronic.memory.navigator.status",
      summary: "memory.navigator.status",
    }),
  ),
  HttpApiEndpoint.post("memoryGraphOperate", `${root}/memory/graph/operate`, {
    payload: Request,
    success: Schema.Struct({ operationID: Schema.String }).annotate({ httpApiStatus: 202 }),
    error: MemoryErrors,
  }).annotateMerge(
    OpenApi.annotations({
      identifier: "experimental.positronic.memory.graph.operate",
      summary: "memory.graph.operate",
    }),
  ),
  HttpApiEndpoint.get("memoryGraphOperation", `${root}/memory/graph/operations/:id`, {
    params: Schema.Struct({ id: Schema.String }),
    success: OperationStatus,
    error: MemoryErrors,
  }).annotateMerge(
    OpenApi.annotations({
      identifier: "experimental.positronic.memory.graph.operation.get",
      summary: "memory.graph.operation.get",
    }),
  ),
  HttpApiEndpoint.post("dreamProjectSettings", `${root}/dream/project/settings`, {
    payload: Schema.Struct({
      projectKey: Schema.String,
      dreamEnabled: Schema.Boolean,
      expectedRevision: Schema.String,
    }),
    success: Schema.Struct({
      projectKey: Schema.String,
      dreamEnabled: Schema.Boolean,
      settingsRevision: Schema.String,
      auditFailed: Schema.Boolean,
    }),
    error: MemoryErrors,
  }).annotateMerge(
    OpenApi.annotations({ identifier: "experimental.positronic.dream.settings", summary: "dream.settings" }),
  ),
  HttpApiEndpoint.post("memoryQuery", `${root}/memory/query`, {
    payload: Schema.Struct({ ...MemoryGraph.RetrievalQuery.fields, cursor: Schema.optional(Schema.String) }),
    success: Page,
    error: MemoryErrors,
  }).annotateMerge(
    OpenApi.annotations({ identifier: "experimental.positronic.memory.query", summary: "memory.query" }),
  ),
  HttpApiEndpoint.post("memoryGet", `${root}/memory/node/get`, {
    payload: MemoryGraph.MemoryRef,
    success: NodeResult,
    error: MemoryErrors,
  }).annotateMerge(OpenApi.annotations({ identifier: "experimental.positronic.memory.get", summary: "memory.get" })),
  HttpApiEndpoint.post("memoryUpsert", `${root}/memory/node/upsert`, {
    payload: Save,
    success: Schema.Struct({ ...NodeResult.fields, auditFailed: Schema.Boolean }),
    error: MemoryErrors,
  }).annotateMerge(
    OpenApi.annotations({ identifier: "experimental.positronic.memory.upsert", summary: "memory.upsert" }),
  ),
  HttpApiEndpoint.post("memoryDelete", `${root}/memory/node/delete`, {
    payload: Schema.Struct({ ref: MemoryGraph.MemoryRef, expectedRevision: Schema.String, confirmation: Confirmation }),
    success: Schema.Struct({ deleted: Schema.Boolean, auditFailed: Schema.Boolean }),
    error: MemoryErrors,
  }).annotateMerge(
    OpenApi.annotations({ identifier: "experimental.positronic.memory.delete", summary: "memory.delete" }),
  ),
  HttpApiEndpoint.post("memoryRestore", `${root}/memory/node/restore`, {
    payload: Confirmation,
    success: Schema.Struct({ restored: Schema.Boolean, auditFailed: Schema.Boolean }),
    error: MemoryErrors,
  }).annotateMerge(
    OpenApi.annotations({ identifier: "experimental.positronic.memory.restore", summary: "memory.restore" }),
  ),
  HttpApiEndpoint.post("memorySuppressions", `${root}/memory/suppressions/query`, {
    payload: Schema.Struct({
      context: MemoryGraph.MemoryContext,
      limit: Schema.optional(Schema.Number),
      cursor: Schema.optional(Schema.String),
    }),
    success: Schema.Struct({
      items: Schema.Array(Suppression),
      truncated: Schema.Boolean,
      revision: Schema.String,
      nextCursor: Schema.optional(Schema.String),
    }),
    error: MemoryErrors,
  }).annotateMerge(
    OpenApi.annotations({ identifier: "experimental.positronic.memory.suppressions", summary: "memory.suppressions" }),
  ),
  HttpApiEndpoint.post("memoryTraverse", `${root}/memory/traverse`, {
    payload: Schema.Struct({ ref: MemoryGraph.MemoryRef, options: MemoryGraph.TraversalOptions }),
    success: Schema.Struct({ edges: Schema.Array(MemoryGraph.MemoryEdge) }),
    error: MemoryErrors,
  }).annotateMerge(
    OpenApi.annotations({ identifier: "experimental.positronic.memory.traverse", summary: "memory.traverse" }),
  ),
  HttpApiEndpoint.post("memoryExplorer", `${root}/memory/explorer`, {
    payload: Schema.Struct({
      context: MemoryGraph.MemoryContext,
      view: Schema.Literals(["graph", "list", "timeline", "neighbors"]),
      center: Schema.optional(Schema.String),
      direction: Schema.optional(Schema.Literals(["both", "inbound", "outbound"])),
      nodeLimit: Schema.optional(Schema.Number),
      edgeLimit: Schema.optional(Schema.Number),
      cursor: Schema.optional(Schema.String),
    }),
    success: Schema.Struct({
      nodes: Schema.Array(MemoryGraph.MemoryNode),
      edges: Schema.Array(MemoryGraph.MemoryEdge),
      nextCursor: Schema.optional(Schema.String),
      truncated: Schema.Boolean,
      revision: Schema.String,
    }),
    error: MemoryErrors,
  }).annotateMerge(
    OpenApi.annotations({ identifier: "experimental.positronic.memory.explorer", summary: "memory.explorer" }),
  ),
  HttpApiEndpoint.get("memoryStatus", `${root}/memory/status`, {
    success: Schema.Struct({
      backend: Schema.String,
      diagnostic: Schema.optional(Schema.String),
      currentProjectKey: Schema.optional(Schema.String),
      recallEnabled: Schema.Boolean,
      dreamEnabled: Schema.Boolean,
      dreamSettingsRevision: Schema.String,
      restartRequired: Schema.Boolean,
    }),
    error: MemoryErrors,
  }).annotateMerge(
    OpenApi.annotations({ identifier: "experimental.positronic.memory.status", summary: "memory.status" }),
  ),
  HttpApiEndpoint.post("dreamRun", `${root}/dream/run`, {
    payload: Schema.Struct({
      projectKey: Schema.optional(Schema.String),
      force: Schema.optional(Schema.Boolean),
      acknowledgeForce: Schema.optional(Schema.Boolean),
      idempotencyKey: Schema.String,
    }),
    success: Schema.Struct({ runID: Schema.String }).annotate({ httpApiStatus: 202 }),
    error: MemoryErrors,
  }).annotateMerge(
    OpenApi.annotations({ identifier: "experimental.positronic.dream.submit", summary: "dream.submit" }),
  ),
  HttpApiEndpoint.get("dreamRuns", `${root}/dream/runs`, {
    query: Schema.Struct({ projectKey: Schema.optional(Schema.String) }),
    success: Schema.Struct({ runs: Schema.Array(Run) }),
    error: MemoryErrors,
  }).annotateMerge(OpenApi.annotations({ identifier: "experimental.positronic.dream.runs", summary: "dream.runs" })),
  HttpApiEndpoint.get("dreamRunDetail", `${root}/dream/runs/:runID`, {
    params: Schema.Struct({ runID: Schema.String }),
    success: Run,
    error: MemoryErrors,
  }).annotateMerge(
    OpenApi.annotations({ identifier: "experimental.positronic.dream.run.get", summary: "dream.run.get" }),
  ),
  HttpApiEndpoint.get("dreamSuggestions", `${root}/dream/suggestions`, {
    success: Schema.Struct({ items: Schema.Array(Suggestion) }),
    error: MemoryErrors,
  }).annotateMerge(
    OpenApi.annotations({ identifier: "experimental.positronic.dream.suggestions", summary: "dream.suggestions" }),
  ),
  HttpApiEndpoint.post("dreamResolve", `${root}/dream/suggestions/:id/resolve`, {
    params: Schema.Struct({ id: Schema.String }),
    payload: Schema.Struct({
      expectedRevision: Schema.String,
      action: Schema.Literals(["accept", "reject"]),
      content: Schema.optional(Schema.String),
      acknowledgeGlobal: Schema.optional(Schema.Boolean),
    }),
    success: Suggestion,
    error: MemoryErrors,
  }).annotateMerge(
    OpenApi.annotations({
      identifier: "experimental.positronic.dream.suggestion.resolve",
      summary: "dream.suggestion.resolve",
    }),
  ),
] as const
