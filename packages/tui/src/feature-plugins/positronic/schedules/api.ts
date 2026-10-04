import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import type { CreateInput, ScheduleRead, ScheduleRun, ScheduleSummary } from "./types"

const base = "/experimental/positronic/schedule"
const item = (name: string) => `${base}/${encodeURIComponent(name)}`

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

export const schedulesApi = {
  list: (api: TuiPluginApi) => request<{ schedules: ScheduleSummary[] }>(api, base),
  get: (api: TuiPluginApi, name: string) => request<ScheduleRead>(api, item(name)),
  create: (api: TuiPluginApi, input: CreateInput) => request<ScheduleRead>(api, base, json("POST", input)),
  update: (api: TuiPluginApi, name: string, prompt: string, expected: ScheduleRead["schedule"]) =>
    request<ScheduleRead>(api, item(name), json("PUT", { prompt, expected })),
  pause: (api: TuiPluginApi, name: string) => request<ScheduleRead>(api, `${item(name)}/pause`, { method: "POST" }),
  resume: (api: TuiPluginApi, name: string) => request<ScheduleRead>(api, `${item(name)}/resume`, { method: "POST" }),
  delete: (api: TuiPluginApi, name: string) =>
    request<{ name: string; deleted: boolean }>(api, item(name), { method: "DELETE" }),
  history: (api: TuiPluginApi, name: string) => request<{ runs: ScheduleRun[] }>(api, `${item(name)}/runs?limit=50`),
  authorize: (api: TuiPluginApi, name: string, grants: NonNullable<ScheduleRead["schedule"]["grants"]>, expected: ScheduleRead["schedule"]) =>
    request<ScheduleRead>(api, `${item(name)}/authorization`, json("PUT", { grants, expected })),
  retry: (api: TuiPluginApi, name: string, runID: string, confirmPossibleDuplicate = false) =>
    request<{ run: ScheduleRun }>(api, `${item(name)}/runs/${encodeURIComponent(runID)}/retry`, json("POST", { confirmPossibleDuplicate })),
}
