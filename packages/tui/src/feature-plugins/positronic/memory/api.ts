import type { MemoryEvidence } from "@positronic/memory-graphify/evidence"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import type { MemoryContext, NavigatorStatus, GraphOperation, GraphRequest, Subgraph } from "./types"
import type { ProjectsResponse } from "../projects/types"

export class RequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
    readonly reason?: string,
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
  const value = (await response.json().catch(() => ({ message: response.statusText }))) as {
    message?: string
    code?: string
    reason?: string
  }
  throw new RequestError(response.status, value.message ?? response.statusText, value.code, value.reason)
}

export const memoryApi = {
  projects: (api: TuiPluginApi) => request<ProjectsResponse>(api, "projects"),
  navigator: (api: TuiPluginApi) => request<NavigatorStatus>(api, "memory/navigator/status"),
  graph: (api: TuiPluginApi, context: MemoryContext, filter?: MemoryEvidence.ViewFilter) =>
    request<Subgraph>(api, "memory/explorer", { context, filter, view: "graph", nodeLimit: 15, edgeLimit: 20 }),
  operate: (api: TuiPluginApi, input: GraphRequest) =>
    request<{ operationID: string }>(api, "memory/graph/operate", input),
  operation: (api: TuiPluginApi, id: string) =>
    request<GraphOperation>(api, `memory/graph/operations/${encodeURIComponent(id)}`),
  settings: (api: TuiPluginApi, dreamEnabled: boolean, expectedRevision: string) =>
    request<{ target: "global"; dreamEnabled: boolean; settingsRevision: string; auditFailed: boolean }>(
      api,
      "dream/global/settings",
      { version: 3, target: "global", dreamEnabled, expectedRevision },
    ),
}
