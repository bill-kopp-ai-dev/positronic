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

export class McpInventoryRequestError extends Error {
  constructor(
    readonly status: number,
    readonly reason: "transport" | "unauthorized" | "forbidden" | "missing" | "malformed" | "http",
  ) {
    super(messages[reason])
  }
}

const messages = {
  transport: "Unable to reach the server",
  unauthorized: "Authentication required",
  forbidden: "This credential cannot read MCP status",
  missing: "MCP inventory is not supported by this server",
  malformed: "The server returned an unreadable MCP inventory",
  http: "Unable to read MCP status",
}

export async function readMcpInventory(api: TuiPluginApi, offset: number, signal: AbortSignal) {
  const token = await ManagedMcpApi.localToken().catch(() => undefined)
  const response = await api.request(`${MCP_INVENTORY_PATH}?offset=${offset}&limit=16`, {
    signal,
    ...(token ? { headers: { "x-positronic-operator": token } } : {}),
  }).catch(() => {
    throw new McpInventoryRequestError(0, "transport")
  })
  if (response.status === 401) throw new McpInventoryRequestError(401, "unauthorized")
  if (response.status === 403) throw new McpInventoryRequestError(403, "forbidden")
  if (response.status === 404) throw new McpInventoryRequestError(404, "missing")
  if (!response.ok) throw new McpInventoryRequestError(response.status, "http")
  const body = (await response.json().catch(() => undefined)) as McpInventoryPage | undefined
  if (!body || !Array.isArray(body.rows) || typeof body.total !== "number")
    throw new McpInventoryRequestError(0, "malformed")
  return body
}
