import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import type {
  Catalog,
  LegacyState,
  OpenedProject,
  ProfileDetail,
  ProfileSummary,
  Projection,
  ServerDetail,
  ServerSummary,
} from "./types"

const base = "/experimental/positronic/mcp"

async function request<T>(api: TuiPluginApi, path: string, payload?: Record<string, string>): Promise<T> {
  const response = await api.request(
    `${base}${path}`,
    payload
      ? {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        }
      : undefined,
  )
  if (!response.ok) throw new Error(`MCP request failed (${response.status})`)
  return (await response.json()) as T
}

export const McpApi = {
  overview: (api: TuiPluginApi) => request<LegacyState>(api, ""),
  catalogs: async (api: TuiPluginApi) => (await request<{ catalogs: Catalog[] }>(api, "/catalogs")).catalogs,
  catalog: (api: TuiPluginApi, reference: string) => request<Catalog>(api, "/catalog/show", { reference }),
  servers: async (api: TuiPluginApi, reference: string) =>
    (await request<{ servers: ServerSummary[] }>(api, "/catalog/servers", { reference })).servers,
  verify: (api: TuiPluginApi, reference: string, digest: string) =>
    request<Catalog>(api, "/catalog/verify", { reference, digest }),
  server: (api: TuiPluginApi, reference: string, server: string) =>
    request<ServerDetail>(api, "/server/inspect", { reference, server }),
  profiles: async (api: TuiPluginApi) => (await request<{ profiles: ProfileSummary[] }>(api, "/profiles")).profiles,
  profile: (api: TuiPluginApi, profile: string) => request<ProfileDetail>(api, "/profile/show", { profile }),
  preview: (api: TuiPluginApi, projectPath: string) => request<Projection>(api, "/profile/preview", { projectPath }),
  validate: (api: TuiPluginApi, projectPath: string) => request<Projection>(api, "/profile/validate", { projectPath }),
  project: async (api: TuiPluginApi) => {
    const response = await api.request("/experimental/positronic/projects/opened")
    if (!response.ok) throw new Error(`Project request failed (${response.status})`)
    return ((await response.json()) as { projects: OpenedProject[] }).projects[0]
  },
}
