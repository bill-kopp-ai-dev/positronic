import { Schema } from "effect"
import { HttpApiEndpoint, OpenApi } from "effect/unstable/httpapi"
import { MemoryEvidence, MemoryGraph } from "@positronic/memory-graphify"
import { Suggestion } from "@/positronic/memory/dream-store"
import { Request } from "@/positronic/memory/global-graph-operations"
import { MemoryContracts } from "@/positronic/memory/contracts"
import { GlobalSettings } from "@/positronic/memory/global-storage"
import { NavigatorStatus, OperationStatus } from "@/positronic/memory/navigator"

export class MemoryInvalid extends Schema.ErrorClass<MemoryInvalid>("MemoryInvalid")(
  { reason: Schema.String, code: Schema.String, message: Schema.String },
  { httpApiStatus: 400 },
) {}
export class MemoryForbidden extends Schema.ErrorClass<MemoryForbidden>("MemoryForbidden")(
  { reason: Schema.String, code: Schema.String, message: Schema.String },
  { httpApiStatus: 403 },
) {}
export class MemoryMissing extends Schema.ErrorClass<MemoryMissing>("MemoryMissing")(
  { reason: Schema.String, code: Schema.String, message: Schema.String },
  { httpApiStatus: 404 },
) {}
export class MemoryConflict extends Schema.ErrorClass<MemoryConflict>("MemoryConflict")(
  { reason: Schema.String, code: Schema.String, message: Schema.String },
  { httpApiStatus: 409 },
) {}
export class MemoryUnavailable extends Schema.ErrorClass<MemoryUnavailable>("MemoryUnavailable")(
  { reason: Schema.String, code: Schema.String, message: Schema.String },
  { httpApiStatus: 503 },
) {}
export const MemoryErrors = [MemoryInvalid, MemoryForbidden, MemoryMissing, MemoryConflict, MemoryUnavailable] as const
export function asMemoryError(error: MemoryGraph.MemoryGraphError) {
  const code =
    error.reason === "conflict"
      ? /different parameters/.test(error.message)
        ? "idempotency-conflict"
        : /cannot resume/.test(error.message)
          ? "resume-unavailable"
          : /source selection/.test(error.message)
            ? "source-selection-changed"
            : /source/.test(error.message)
              ? "source-changed"
              : /already exists|already published/.test(error.message)
                ? "graph-exists"
                : /absent/.test(error.message)
                  ? "graph-absent"
                  : /cursor/.test(error.message)
                    ? "cursor-invalidated"
                    : "revision-changed"
      : error.reason === "invalid-input"
        ? "invalid-contract"
        : error.reason === "forbidden"
          ? /global destructive confirmation/.test(error.message)
            ? "global-confirmation-required"
            : /explicit acknowledgement/.test(error.message)
              ? "global-acknowledgement-required"
              : "permission-insufficient"
          : error.reason === "busy"
            ? "busy"
            : error.reason === "not-found"
              ? "not-found"
              : "backend-unavailable"
  const input = { reason: error.reason, code, message: error.message }
  if (error.reason === "invalid-input") return new MemoryInvalid(input)
  if (error.reason === "forbidden") return new MemoryForbidden(input)
  if (error.reason === "not-found") return new MemoryMissing(input)
  if (["conflict", "ambiguous-id", "busy"].includes(error.reason)) return new MemoryConflict(input)
  return new MemoryUnavailable(input)
}
const root = "/experimental/positronic"
const NodeResult = MemoryContracts.NodeResult
export const Confirmation = MemoryContracts.Confirmation
export const Save = MemoryContracts.Save
const Page = MemoryContracts.Page
export const memoryEndpoints = [
  HttpApiEndpoint.post("dreamProjectSettingsRetired", `${root}/dream/project/settings`, {
    payload: Schema.Unknown,
    success: Schema.Void,
    error: MemoryErrors,
  }).annotateMerge(
    OpenApi.annotations({
      identifier: "experimental.positronic.dream.retiredProjectSettings",
      summary: "Retired project Dream contract (always rejected)",
    }),
  ),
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
  HttpApiEndpoint.post("dreamGlobalSettings", `${root}/dream/global/settings`, {
    payload: Schema.Struct({
      version: Schema.Literal(3),
      target: Schema.Literal("global"),
      dreamEnabled: Schema.Boolean,
      expectedRevision: Schema.String,
    }).annotate({ parseOptions: { onExcessProperty: "error" } }),
    success: Schema.Struct({
      target: Schema.Literal("global"),
      dreamEnabled: Schema.Boolean,
      settingsRevision: Schema.String,
      auditFailed: Schema.Boolean,
    }),
    error: MemoryErrors,
  }).annotateMerge(
    OpenApi.annotations({ identifier: "experimental.positronic.dream.settings", summary: "dream.settings" }),
  ),
  HttpApiEndpoint.post("memoryQuery", `${root}/memory/query`, {
    payload: MemoryContracts.Query,
    success: Page,
    error: MemoryErrors,
  }).annotateMerge(
    OpenApi.annotations({ identifier: "experimental.positronic.memory.query", summary: "memory.query" }),
  ),
  HttpApiEndpoint.post("memoryGet", `${root}/memory/node/get`, {
    payload: MemoryContracts.Ref,
    success: NodeResult,
    error: MemoryErrors,
  }).annotateMerge(OpenApi.annotations({ identifier: "experimental.positronic.memory.get", summary: "memory.get" })),
  HttpApiEndpoint.post("memoryUpsert", `${root}/memory/node/upsert`, {
    payload: Save,
    success: Schema.Struct({ ...NodeResult.fields, evidenceRevision: Schema.String, auditFailed: Schema.Boolean }),
    error: MemoryErrors,
  }).annotateMerge(
    OpenApi.annotations({ identifier: "experimental.positronic.memory.upsert", summary: "memory.upsert" }),
  ),
  HttpApiEndpoint.post("memoryDelete", `${root}/memory/node/delete`, {
    payload: MemoryContracts.Delete,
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
      context: MemoryContracts.Context,
      limit: Schema.optional(Schema.Number),
      cursor: Schema.optional(Schema.String),
    }),
    success: Schema.Struct({
      items: Schema.Array(MemoryEvidence.Evidence),
      truncated: Schema.Boolean,
      revision: Schema.String,
      nextCursor: Schema.optional(Schema.String),
    }),
    error: MemoryErrors,
  }).annotateMerge(
    OpenApi.annotations({ identifier: "experimental.positronic.memory.suppressions", summary: "memory.suppressions" }),
  ),
  HttpApiEndpoint.post("memoryTraverse", `${root}/memory/traverse`, {
    payload: Schema.Struct({ ref: MemoryContracts.Ref, options: MemoryGraph.TraversalOptions }),
    success: Schema.Struct({ edges: Schema.Array(MemoryGraph.MemoryEdge) }),
    error: MemoryErrors,
  }).annotateMerge(
    OpenApi.annotations({ identifier: "experimental.positronic.memory.traverse", summary: "memory.traverse" }),
  ),
  HttpApiEndpoint.post("memoryExplorer", `${root}/memory/explorer`, {
    payload: MemoryContracts.Explorer,
    success: MemoryContracts.Subgraph,
    error: MemoryErrors,
  }).annotateMerge(
    OpenApi.annotations({ identifier: "experimental.positronic.memory.explorer", summary: "memory.explorer" }),
  ),
  HttpApiEndpoint.get("memoryStatus", `${root}/memory/status`, {
    success: Schema.Struct({
      backend: Schema.String,
      diagnostic: Schema.optional(Schema.String),
      target: Schema.Literal("global"),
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
      version: Schema.Literal(3),
      target: Schema.Literal("global"),
      expectedRevision: Schema.String,
      sourceFingerprint: Schema.String,
      budget: GlobalSettings.fields.budget,
      idempotencyKey: Schema.String,
    }).annotate({ parseOptions: { onExcessProperty: "error" } }),
    success: Schema.Struct({ runID: Schema.String }).annotate({ httpApiStatus: 202 }),
    error: MemoryErrors,
  }).annotateMerge(
    OpenApi.annotations({ identifier: "experimental.positronic.dream.submit", summary: "dream.submit" }),
  ),
  HttpApiEndpoint.get("dreamRuns", `${root}/dream/runs`, {
    query: Schema.Struct({}),
    success: Schema.Struct({ runs: Schema.Array(OperationStatus) }),
    error: MemoryErrors,
  }).annotateMerge(OpenApi.annotations({ identifier: "experimental.positronic.dream.runs", summary: "dream.runs" })),
  HttpApiEndpoint.get("dreamRunDetail", `${root}/dream/runs/:runID`, {
    params: Schema.Struct({ runID: Schema.String }),
    success: OperationStatus,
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
  HttpApiEndpoint.post("memoryAdminArchive", `${root}/memory/admin/archive`, {
    success: Schema.Struct({
      archive: Schema.String,
      renamed: Schema.Array(Schema.String),
    }),
    error: MemoryErrors,
  }).annotateMerge(
    OpenApi.annotations({
      identifier: "experimental.positronic.memory.admin.archive",
      summary: "memory.admin.archive",
    }),
  ),
] as const
