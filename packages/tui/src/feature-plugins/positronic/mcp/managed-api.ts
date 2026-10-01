import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { homedir } from "node:os"
import { join } from "node:path"

export type ImageSource = { type: "local-image"; imageId: string } | { type: "pinned-image"; reference: string }
export type InstalledServer = {
  id: string
  displayName: string
  description: string
  version: string
  source: ImageSource
  transport: "stdio"
  activated: boolean
  scope: "global" | "local"
  allowedProjects: { projectKey: string; projectRoot: string }[]
  revision: number
  legacy?: boolean
  legacyEnabled?: boolean
}
export type ServerConfig = {
  schemaVersion: 2
  serverId: string
  revision: number
  network: "none" | "bridge" | "host"
  mounts: { source: string; target: string; readonly?: boolean }[]
  allowedTools: string[]
}
export type ServerStatus = { status: "disabled" | "legacy-active" | "unassigned" | "pending-configuration" | "pending-tools" | "ready" | "image-missing" | "error"; reason?: string }
export type Command =
  | { action: "install"; id: string; displayName: string; description: string; version: string; scope: "global" | "local"; source: ImageSource }
  | { action: "activate"; id: string; activated: boolean; revision: number }
  | { action: "scope"; id: string; scope: "global" | "local"; revision: number; confirmation?: string }
  | { action: "image"; id: string; source: ImageSource; revision: number }
  | { action: "metadata"; id: string; displayName: string; description: string; version: string; revision: number }
  | { action: "allow-project"; id: string; project: string; revision: number }
  | { action: "revoke-project"; id: string; projectKey: string; revision: number }
  | { action: "save-config"; id: string; projectRoot?: string; network: ServerConfig["network"]; mounts: ServerConfig["mounts"]; allowedTools: string[]; revision: number }
  | { action: "delete"; id: string; revision: number; confirmation: string }
  | { action: "restore"; backup: string }
  | { action: "promote"; id: string; revision: number; confirmation: string }
  | { action: "discover"; id: string; projectRoot?: string }
  | { action: "migrate"; dryRun: boolean }
  | { action: "rollback-migration"; backup: string; confirmation: "ROLLBACK" }

const base = "/experimental/positronic/mcp"

async function request<T>(api: TuiPluginApi, path: string, body?: unknown, token?: string): Promise<T> {
  const response = await api.request(`${base}${path}`, body === undefined ? undefined : {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { "x-positronic-operator": token } : {}) },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error(`MCP request failed (${response.status})`)
  return await response.json() as T
}

export const ManagedMcpApi = {
  installed: (api: TuiPluginApi) => request<{ servers: InstalledServer[]; legacy: boolean; statuses: Record<string, ServerStatus> }>(api, "/installed"),
  images: (api: TuiPluginApi) => request<{ images: { id: string; repository: string; tag: string }[] }>(api, "/images"),
  inspect: (api: TuiPluginApi, id: string, projectRoot?: string) => request<{ server: InstalledServer; config?: ServerConfig }>(api, "/managed/inspect", { id, projectRoot }),
  command: (api: TuiPluginApi, command: Command, token: string) => request<InstalledServer | ServerConfig | { backup: string } | { servers: string[]; backup?: string } | { tools: string[] } | { restored: string[] }>(api, "/managed/command", command, token),
  localToken: async () => {
    const file = join(process.env.POSITRONIC_HOME ?? join(homedir(), ".positronic"), "mcp", "operator.token")
    return (await Bun.file(file).exists()) ? (await Bun.file(file).text()).trim() : undefined
  },
}
