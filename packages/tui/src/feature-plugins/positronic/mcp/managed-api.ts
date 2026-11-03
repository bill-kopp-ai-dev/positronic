import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { Paths } from "@positronic/projects"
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
}
export type ServerConfig = {
  schemaVersion: 2
  serverId: string
  revision: number
  network: "none" | "bridge"
  mounts: { source: string; target: string; readonly?: boolean }[]
  env?: Record<string, string>
  allowedTools: string[]
  resources?: { memoryMiB?: number; cpus?: number; cpuShares?: number; pidsLimit?: number; readOnly?: boolean }
}
export type ServerStatus = { status: "disabled" | "unassigned" | "pending-configuration" | "pending-tools" | "ready" | "image-missing" | "error"; reason?: string }
export type RuntimeStatus = { status: "not-started" | "starting" | "ready" | "degraded"; generation?: string; cause?: "connection-failed" | "transport-closed" | "generation-mismatch" | "observation-unavailable" | "identity-mismatch"; message?: string; warnings?: readonly string[] }
export function managedDisplayState(setup: ServerStatus["status"] | undefined, activated: boolean, runtime: RuntimeStatus | undefined, contextMatches: boolean) {
  if (setup !== "ready" || !activated) return setup ?? "pending-configuration"
  if (!contextMatches) return "runtime-unobserved"
  if (runtime?.status === "ready") return "ready"
  if (runtime?.status === "starting") return "runtime-starting"
  if (runtime?.status === "degraded") return "runtime-degraded"
  return "runtime-not-started"
}
export type ProjectItem = { projectRoot: string; summary?: { projectKey: string; displayName: string; projectRoot: string; open: boolean }; issue?: string }
export type TransitionProposal = {
  id: string; targetScope: "global" | "local"; expectedServerRevision: number
  projects: { projectKey: string; projectRoot: string }[]; sourceProjectKey?: string
  mountDecisions?: Record<string, "reuse" | "omit">; activateWhenReady: boolean; saveDisabledDraft?: boolean
}
export type TransitionChoices = Omit<TransitionProposal, "projects"> & { projectKeys: string[] }
export type TransitionPreview = {
  proposal: TransitionProposal; previewToken: string
  before: { scope: "global" | "local"; projects: { projectKey: string; projectRoot: string }[]; activated: boolean }
  after: { scope: "global" | "local"; projects: { projectKey: string; projectRoot: string }[]; activated: boolean }
  sourceProfiles: { projectKey: string; config?: ServerConfig }[]
  destinationProfiles: { projectKey: string; config?: ServerConfig; availability: ServerStatus["status"] }[]
  differences: { projectKey: string; network: boolean; tools: boolean; mounts: boolean; env: boolean; resources: boolean }[]
  warnings: string[]; blockers: string[]; imageId?: string
}
export type Command =
  | { action: "install"; id: string; displayName: string; description: string; version: string; scope: "global" | "local"; source: ImageSource }
  | { action: "activate"; id: string; activated: boolean; revision: number }
  | { action: "image"; id: string; source: ImageSource; revision: number }
  | { action: "metadata"; id: string; displayName: string; description: string; version: string; revision: number }
  | { action: "save-config"; id: string; projectRoot?: string; network: ServerConfig["network"]; mounts: ServerConfig["mounts"]; env?: ServerConfig["env"]; allowedTools: string[]; revision: number }
  | { action: "forget-config"; id: string; projectRoot: string; revision: number }
  | { action: "delete"; id: string; revision: number; confirmation: string }
  | { action: "restore"; backup: string }
  | { action: "recover-transition"; id: string; backup: string; revision: number; confirmation: string }
  | { action: "discover"; id: string; projectRoot?: string; network?: ServerConfig["network"]; mounts?: ServerConfig["mounts"] }
  | { action: "browse-path"; directory: string }
  | { action: "reconnect"; id: string }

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
  installed: (api: TuiPluginApi) => request<{
    servers: InstalledServer[]
    statuses: Record<string, ServerStatus>
    runtime: Record<string, RuntimeStatus>
    projectStatuses: Record<string, Record<string, ServerStatus>>
    retainedProjects: Record<string, string[]>
    currentDirectory: string
    currentProjectRoot?: string
  }>(api, "/installed"),
  images: (api: TuiPluginApi) => request<{ images: { id: string; repository: string; tag: string }[] }>(api, "/images"),
  inspect: (api: TuiPluginApi, id: string, projectRoot?: string) => request<{ server: InstalledServer; config?: ServerConfig }>(api, "/managed/inspect", { id, projectRoot }),
  projects: async (api: TuiPluginApi) => {
    const response = await api.request("/experimental/positronic/projects")
    if (!response.ok) throw new Error(`Projects request failed (${response.status})`)
    return await response.json() as { items: ProjectItem[] }
  },
  preview: (api: TuiPluginApi, kind: "scope" | "projects", choices: TransitionChoices, token: string) => request<TransitionPreview>(api, kind === "scope" ? "/preview-scope-transition" : "/preview-project-selection", choices, token),
  apply: (api: TuiPluginApi, kind: "scope" | "projects", input: { proposal: TransitionProposal; previewToken: string; idempotencyKey: string; confirmationId?: string }, token: string) => request<{ server: InstalledServer; backup: string; idempotencyKey: string; runtime?: Record<string, RuntimeStatus> }>(api, kind === "scope" ? "/apply-scope-transition" : "/apply-project-selection", input, token),
  command: (api: TuiPluginApi, command: Command, token: string) => request<InstalledServer | ServerConfig | { backup: string } | { tools: { name: string; description?: string }[]; error?: string } | { directory: string; entries: { path: string; kind: "directory" | "file" }[] } | { forgotten: true }>(api, "/managed/command", command, token),
  localToken: async () => {
    const home = Paths.resolvePositronicPaths().home
    const file = join(home, "mcp", "operator.token")
    return (await Bun.file(file).exists()) ? (await Bun.file(file).text()).trim() : undefined
  },
}
