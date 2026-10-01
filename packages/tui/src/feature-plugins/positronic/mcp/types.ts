export const MCP_SECTIONS = ["overview", "catalogs", "profiles", "legacy"] as const
export type McpSection = (typeof MCP_SECTIONS)[number]
export type McpMode = "browse" | "filter" | "help" | "prompt"
export type McpPane = "list" | "detail"
export type AsyncState<T> = { pending: boolean; value?: T; error?: unknown }

export type Catalog = { ref: string; digest: string; title?: string }
export type ServerSummary = { name: string; image?: string; type?: string }
export type ServerDetail = {
  type: string
  image?: string
  source?: string
  snapshot: { server: { name: string; image?: string; tools?: { name: string }[] } }
}
export type ProfileSummary = { id: string; name?: string }
export type ProfileDetail = {
  id: string
  name: string
  servers: {
    type: string
    image?: string
    source?: string
    catalogRef?: string
    tools?: string[] | null
    snapshot?: { server: { name: string; image?: string } }
  }[]
}
export type Projection = {
  dockerProfile: string
  servers: {
    id: string
    catalog: string
    catalogDigest: string
    image: string
    tools: string[]
    scope: "global" | "local"
    profile: string
  }[]
}
export type LegacyState = {
  manifests: { id: string; displayName: string; scope: string; capabilities?: string[] }[]
  containers: { id: string; manifestID: string; status: string }[]
  pluginAvailable: boolean
  managedProfile?: { projectPath: string; profile: string; contentHash: string }
}
export type OpenedProject = { projectRoot: string; displayName: string }
