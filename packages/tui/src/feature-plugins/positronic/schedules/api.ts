import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import type { ScheduleRead, ScheduleRun, ScheduleSession, ScheduleSummary } from "./types"

const base = "/experimental/positronic/schedule"
const item = (name: string) => `${base}/${encodeURIComponent(name)}`
const sessions = `${base}/sessions`

export class ScheduleRequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

async function request<T>(api: TuiPluginApi, path: string, init?: RequestInit): Promise<T> {
  const response = await api.request(path, init)
  if (!response.ok)
    throw new ScheduleRequestError(
      response.status,
      `${response.status} ${response.statusText}: ${await response.text()}`,
    )
  return (await response.json()) as T
}

const json = (method: string, payload: object): RequestInit => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(payload),
})

/** Query for the reads that may be pinned to a location and bounded by a limit. */
function query(params: { limit?: number; directory?: string }): string {
  const search = new URLSearchParams()
  if (params.limit !== undefined) search.set("limit", String(params.limit))
  if (params.directory !== undefined) search.set("directory", params.directory)
  const text = search.toString()
  return text ? `?${text}` : ""
}

export const schedulesApi = {
  list: (api: TuiPluginApi) => request<{ schedules: ScheduleSummary[] }>(api, base),
  sessions: (api: TuiPluginApi, projectKey: string) => request<{ sessions: ScheduleSession[] }>(api, `${sessions}?projectKey=${encodeURIComponent(projectKey)}`),
  get: (api: TuiPluginApi, name: string) => request<ScheduleRead>(api, item(name)),
  update: (api: TuiPluginApi, name: string, prompt: string, expected: ScheduleRead["schedule"], confirmAuthorizationInvalidation = false) =>
    request<ScheduleRead>(api, item(name), json("PUT", { prompt, expected, confirmAuthorizationInvalidation })),
  updateTarget: (api: TuiPluginApi, name: string, target: ScheduleRead["schedule"]["target"], expected: ScheduleRead["schedule"]) =>
    request<ScheduleRead>(api, `${item(name)}/target`, json("PUT", { target, expected })),
  pause: (api: TuiPluginApi, name: string) => request<ScheduleRead>(api, `${item(name)}/pause`, { method: "POST" }),
  resume: (api: TuiPluginApi, name: string) => request<ScheduleRead>(api, `${item(name)}/resume`, { method: "POST" }),
  delete: (api: TuiPluginApi, name: string) =>
    request<{ name: string; deleted: boolean }>(api, item(name), { method: "DELETE" }),
  /**
   * The bounded history of one agenda. `total` says how many occurrences the
   * agenda has, so the consumer declares what the bound left out. A server
   * that does not send it leaves the cut unknown.
   */
  history: (api: TuiPluginApi, name: string, options?: { limit?: number; directory?: string }) =>
    request<{ runs: ScheduleRun[]; total?: number }>(api, `${item(name)}/runs${query({ limit: options?.limit ?? 50, directory: options?.directory })}`),
  retry: (api: TuiPluginApi, name: string, runID: string, confirmPossibleDuplicate = false) =>
    request<{ run: ScheduleRun }>(api, `${item(name)}/runs/${encodeURIComponent(runID)}/retry`, json("POST", { confirmPossibleDuplicate })),
}
