import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { ManagedMcpApi } from "../mcp/managed-api"

export const PROJECTS_INVENTORY_PATH = "/experimental/positronic/agent/projects"

export type ProjectInventoryItem = { projectKey: string; label: string }
export type ProjectInventoryPage = {
  items: ProjectInventoryItem[]
  offset: number
  limit: number
  total: number
  effectiveProjectKey?: string
}
export type ProjectMeasurement = {
  status: "busy" | "measured"
  observedAt?: string
  durationMs?: number
  coverage?: "complete" | "partial" | "unavailable"
  logicalBytes?: number
  files?: number
  directories?: number
  entriesVisited?: number
  reason?: string
}

export class ProjectInventoryRequestError extends Error {
  constructor(
    readonly status: number,
    readonly reason: "transport" | "unauthorized" | "forbidden" | "missing" | "malformed" | "http",
    message = messages[reason],
  ) {
    super(message)
  }
}

const messages = {
  transport: "Unable to reach the server",
  unauthorized: "Authentication required",
  forbidden: "This credential cannot read project inventory",
  missing: "Project inventory is not supported by this server",
  malformed: "The server returned an unreadable project inventory",
  http: "Unable to read project inventory",
}

export async function readProjectInventory(api: TuiPluginApi, offset: number, signal: AbortSignal) {
  const token = await ManagedMcpApi.localToken().catch(() => undefined)
  const response = await api.request(`${PROJECTS_INVENTORY_PATH}?offset=${offset}&limit=32`, {
    signal,
    ...(token ? { headers: { "x-positronic-operator": token } } : {}),
  }).catch(() => {
    throw new ProjectInventoryRequestError(0, "transport")
  })
  if (response.status === 401) throw new ProjectInventoryRequestError(401, "unauthorized")
  if (response.status === 403) throw new ProjectInventoryRequestError(403, "forbidden")
  if (response.status === 404) throw new ProjectInventoryRequestError(404, "missing")
  if (!response.ok) throw new ProjectInventoryRequestError(response.status, "http")
  const body = await response.json().catch(() => undefined) as ProjectInventoryPage | undefined
  if (!body || !Array.isArray(body.items) || typeof body.total !== "number")
    throw new ProjectInventoryRequestError(0, "malformed")
  return body
}

export async function measureProjectInventory(api: TuiPluginApi, projectKey: string, signal: AbortSignal) {
  const token = await ManagedMcpApi.localToken().catch(() => undefined)
  const response = await api.request(`${PROJECTS_INVENTORY_PATH}/${encodeURIComponent(projectKey)}/measure`, {
    method: "POST",
    signal,
    ...(token ? { headers: { "x-positronic-operator": token } } : {}),
  }).catch(() => undefined)
  if (!response) throw new ProjectInventoryRequestError(0, "transport", "Unable to reach the server")
  if (response.status === 401) throw new ProjectInventoryRequestError(401, "unauthorized", "Authentication required")
  if (response.status === 403) throw new ProjectInventoryRequestError(403, "forbidden", "This credential cannot measure project inventory")
  if (response.status === 404) throw new ProjectInventoryRequestError(404, "missing", "Project inventory measurement is not supported by this server")
  if (!response.ok) throw new ProjectInventoryRequestError(response.status, "http", "Unable to measure project inventory")
  const body = await response.json().catch(() => undefined) as ProjectMeasurement | undefined
  if (!body || (body.status !== "busy" && body.status !== "measured"))
    throw new ProjectInventoryRequestError(0, "malformed", "The server returned an unreadable project measurement")
  return body
}
