import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import type { MemoryContext, MemoryNode, MemoryRef, Page, Subgraph, DreamStatus, Run, Suggestion } from "./types"
import type { NavigatorStatus, GraphOperation, GraphRequest } from "./types"
export class RequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(`${status}: ${message}`)
  }
}
export async function request<T>(api: TuiPluginApi, path: string, body?: unknown): Promise<T> {
  const response = await api.request(
    `/experimental/positronic/${path}`,
    body === undefined
      ? undefined
      : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
  )
  if (response.ok) return (await response.json()) as T
  const value = (await response.json().catch(() => ({ message: response.statusText }))) as { message?: string }
  throw new RequestError(response.status, value.message ?? response.statusText)
}
export const memoryApi = {
  navigator: (api: TuiPluginApi) => request<NavigatorStatus>(api, "memory/navigator/status"),
  operate: (api: TuiPluginApi, input: GraphRequest) =>
    request<{ operationID: string }>(api, "memory/graph/operate", input),
  operation: (api: TuiPluginApi, id: string) =>
    request<GraphOperation>(api, `memory/graph/operations/${encodeURIComponent(id)}`),
  settings: (api: TuiPluginApi, projectKey: string, dreamEnabled: boolean, expectedRevision: string) =>
    request<{ projectKey: string; dreamEnabled: boolean; settingsRevision: string; auditFailed: boolean }>(
      api,
      "dream/project/settings",
      { projectKey, dreamEnabled, expectedRevision },
    ),
  status: (api: TuiPluginApi) =>
    request<{
      backend: string
      currentProjectKey?: string
      diagnostic?: string
      recallEnabled: boolean
      dreamEnabled: boolean
    }>(api, "memory/status"),
  query: (
    api: TuiPluginApi,
    context: MemoryContext,
    filters: { text?: string; source?: string; kinds?: MemoryNode["kind"][]; cursor?: string } = {},
  ) => request<Page>(api, "memory/query", { ...context, ...filters, limit: 50 }),
  graph: (api: TuiPluginApi, context: MemoryContext, center?: string, cursor?: string) =>
    request<Subgraph>(api, "memory/explorer", { context, center, cursor, view: "graph", nodeLimit: 15, edgeLimit: 20 }),
  get: (api: TuiPluginApi, ref: MemoryRef) =>
    request<{ node: MemoryNode; revision: string }>(api, "memory/node/get", ref),
  save: (
    api: TuiPluginApi,
    node: {
      ref: MemoryRef
      kind: MemoryNode["kind"]
      content: string
      metadata?: Record<string, string>
      edges?: readonly import("./types").MemoryEdge[]
      expectedRevision?: string
      ifAbsent?: boolean
      acknowledgeGlobal?: boolean
    },
  ) => request<{ node: MemoryNode; revision: string; auditFailed: boolean }>(api, "memory/node/upsert", node),
  delete: (api: TuiPluginApi, ref: MemoryRef, revision: string, acknowledgeGlobal: boolean) =>
    request<{ deleted: boolean; auditFailed: boolean }>(api, "memory/node/delete", {
      ref,
      expectedRevision: revision,
      confirmation: { action: "delete", ref, revision, acknowledgeGlobal },
    }),
  suppressions: (api: TuiPluginApi, context: MemoryContext, cursor?: string) =>
    request<{
      items: readonly { ref: MemoryRef; revision: string; createdAt: string }[]
      truncated: boolean
      nextCursor?: string
    }>(api, "memory/suppressions/query", { context, cursor, limit: 50 }),
  restore: (api: TuiPluginApi, ref: MemoryRef, revision: string, acknowledgeGlobal: boolean) =>
    request<{ restored: boolean; auditFailed: boolean }>(api, "memory/node/restore", {
      action: "restore",
      ref,
      revision,
      acknowledgeGlobal,
    }),
  dream: (api: TuiPluginApi, projectKey?: string) =>
    request<DreamStatus>(api, `dream/status${projectKey ? `?projectKey=${encodeURIComponent(projectKey)}` : ""}`),
  run: (api: TuiPluginApi, force: boolean, idempotencyKey: string, projectKey?: string) =>
    request<{ runID: string }>(api, "dream/run", { force, acknowledgeForce: force, idempotencyKey, projectKey }),
  runDetail: (api: TuiPluginApi, id: string) => request<Run>(api, `dream/runs/${encodeURIComponent(id)}`),
  suggestions: (api: TuiPluginApi) => request<{ items: readonly Suggestion[] }>(api, "dream/suggestions"),
  resolve: (api: TuiPluginApi, suggestion: Suggestion, action: "accept" | "reject", content?: string) =>
    request<Suggestion>(api, `dream/suggestions/${encodeURIComponent(suggestion.id)}/resolve`, {
      expectedRevision: suggestion.revision,
      action,
      content,
      acknowledgeGlobal: action === "accept",
    }),
}
