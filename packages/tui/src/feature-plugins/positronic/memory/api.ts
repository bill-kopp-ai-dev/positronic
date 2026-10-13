import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import type { MemoryContext, NavigatorStatus, GraphOperation, GraphRequest, Subgraph } from "./types"
import type { ProjectsResponse } from "../projects/types"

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
  projects: (api: TuiPluginApi) => request<ProjectsResponse>(api, "projects"),
  navigator: (api: TuiPluginApi) => request<NavigatorStatus>(api, "memory/navigator/status"),
  graph: (api: TuiPluginApi, context: MemoryContext) =>
    request<Subgraph>(api, "memory/explorer", { context, view: "graph", nodeLimit: 15, edgeLimit: 20 }),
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
}
