import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { ManagedMcpApi } from "../mcp/managed-api"

export const MCP_INVENTORY_PATH = "/experimental/positronic/mcp/inventory"

export type McpMemory = {
  status: "available" | "unavailable"
  source?: "container-cgroup-v2" | "docker-engine-api"
  observedAt: string
  bytes?: number
  reason?: string
}

export type McpInventoryRow = {
  key: string
  label: string
  scope: "global" | "local"
  location: string
  state: "connected" | "degraded" | "not-observed"
  reason?: string
  memory?: McpMemory
}

export type McpInventoryPage = {
  schemaVersion: 1
  location: string
  rows: McpInventoryRow[]
  offset: number
  limit: number
  total: number
  reason?: "registry-unavailable"
}

export async function readMcpInventory(api: TuiPluginApi, offset: number, signal: AbortSignal) {
  const token = await ManagedMcpApi.localToken().catch(() => undefined)
  const response = await api.request(`${MCP_INVENTORY_PATH}?offset=${offset}&limit=16`, {
    signal,
    ...(token ? { headers: { "x-positronic-operator": token } } : {}),
  }).catch(() => undefined)
  if (!response) throw new Error("Unable to reach the server")
  if (response.status === 401) throw new Error("Authentication required")
  if (response.status === 403) throw new Error("This credential cannot read MCP status")
  if (!response.ok) throw new Error(response.status === 404 ? "MCP inventory is not supported by this server" : "Unable to read MCP status")
  const body = (await response.json().catch(() => undefined)) as McpInventoryPage | undefined
  if (!body || !Array.isArray(body.rows) || typeof body.total !== "number") throw new Error("The server returned an unreadable MCP inventory")
  return body
}
