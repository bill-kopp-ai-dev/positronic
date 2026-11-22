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

export async function readProjectInventory(api: TuiPluginApi, offset: number, signal: AbortSignal) {
  const token = await ManagedMcpApi.localToken().catch(() => undefined)
  const response = await api.request(`${PROJECTS_INVENTORY_PATH}?offset=${offset}&limit=32`, {
    signal,
    ...(token ? { headers: { "x-positronic-operator": token } } : {}),
  }).catch(() => undefined)
  if (!response) throw new Error("Unable to reach the server")
  if (response.status === 401) throw new Error("Authentication required")
  if (response.status === 403) throw new Error("This credential cannot read project inventory")
  if (!response.ok) throw new Error(response.status === 404 ? "Project inventory is not supported by this server" : "Unable to read project inventory")
  const body = await response.json().catch(() => undefined) as ProjectInventoryPage | undefined
  if (!body || !Array.isArray(body.items) || typeof body.total !== "number") throw new Error("The server returned an unreadable project inventory")
  return body
}

export async function measureProjectInventory(api: TuiPluginApi, projectKey: string, signal: AbortSignal) {
  const token = await ManagedMcpApi.localToken().catch(() => undefined)
  const response = await api.request(`${PROJECTS_INVENTORY_PATH}/${encodeURIComponent(projectKey)}/measure`, {
    method: "POST",
    signal,
    ...(token ? { headers: { "x-positronic-operator": token } } : {}),
  }).catch(() => undefined)
  if (!response) throw new Error("Unable to reach the server")
  if (response.status === 401) throw new Error("Authentication required")
  if (response.status === 403) throw new Error("This credential cannot measure project inventory")
  if (!response.ok) throw new Error(response.status === 404 ? "Project inventory measurement is not supported by this server" : "Unable to measure project inventory")
  const body = await response.json().catch(() => undefined) as ProjectMeasurement | undefined
  if (!body || (body.status !== "busy" && body.status !== "measured")) throw new Error("The server returned an unreadable project measurement")
  return body
}
