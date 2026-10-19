import { createHash } from "node:crypto"
import { resolve } from "node:path"
import { Schema } from "effect"
import { McpDockerError, CatalogServer, type ActivationV2, type ProfileSpec } from "./schema"

export interface Definition {
  readonly scope: "global" | "local"
  readonly profile: ProfileSpec
}

export const ProjectionSchema = Schema.Struct({
  dockerProfile: Schema.String,
  servers: Schema.Array(Schema.Struct({
    ...CatalogServer.fields,
    scope: Schema.Literals(["global", "local"]),
    profile: Schema.String,
  })),
}).annotate({ identifier: "PositronicMcpProjection" })
export type Projection = Schema.Schema.Type<typeof ProjectionSchema>

export function dockerProfileName(projectPath: string): string {
  return `positronic-${createHash("sha256").update(resolve(projectPath)).digest("hex").slice(0, 20)}`
}

export function projectProfile(projectPath: string, global: ActivationV2, local: ActivationV2, definitions: readonly Definition[]): Projection | McpDockerError {
  if (global.active.some((entry) => entry.scope !== "global")) {
    return new McpDockerError({ reason: "invalid-activation", message: "global activation can only select global profiles" })
  }
  const selected = [...global.active, ...local.active].map((entry) =>
    definitions.find((candidate) => candidate.scope === entry.scope && candidate.profile.name === entry.name),
  )
  if (selected.some((entry) => !entry)) {
    return new McpDockerError({ reason: "not-found", message: "activated MCP profile definition is missing" })
  }
  const servers = new Map<string, Projection["servers"][number]>()
  for (const definition of selected.filter((item): item is Definition => item?.scope === "global")) {
    for (const server of definition.profile.servers) servers.set(server.id, { ...server, scope: definition.scope, profile: definition.profile.name })
  }
  for (const definition of selected.filter((item): item is Definition => item?.scope === "local")) {
    for (const server of definition.profile.servers) servers.set(server.id, { ...server, scope: definition.scope, profile: definition.profile.name })
  }
  return { dockerProfile: dockerProfileName(projectPath), servers: [...servers.values()].toSorted((a, b) => a.id.localeCompare(b.id)) }
}

export * as Projection from "./projection"
