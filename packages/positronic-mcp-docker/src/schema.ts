import { Schema } from "effect"

export const Mount = Schema.Struct({
  source: Schema.String,
  target: Schema.String,
  readonly: Schema.optional(Schema.Boolean),
})
export type Mount = Schema.Schema.Type<typeof Mount>

export const Secret = Schema.Struct({
  secretRef: Schema.String,
  envName: Schema.String,
})
export type Secret = Schema.Schema.Type<typeof Secret>

export const Manifest = Schema.Struct({
  id: Schema.String,
  version: Schema.String,
  displayName: Schema.String,
  description: Schema.String,
  runtime: Schema.Struct({ type: Schema.Literal("container"), image: Schema.String }),
  transport: Schema.Literal("stdio"),
  scope: Schema.Literals(["global", "project"]),
  mounts: Schema.optional(Schema.Array(Mount)),
  network: Schema.optional(Schema.Literals(["host", "bridge", "none"])),
  secrets: Schema.optional(Schema.Array(Secret)),
  capabilities: Schema.optional(Schema.Array(Schema.String)),
})
export type Manifest = Schema.Schema.Type<typeof Manifest>

export const Registry = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  manifests: Schema.Array(Manifest),
})
export type Registry = Schema.Schema.Type<typeof Registry>

export const Activation = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  active: Schema.Array(Schema.String),
  profiles: Schema.optional(Schema.Record(Schema.String, Schema.Struct({ secrets: Schema.Array(Schema.String) }))),
})
export type Activation = Schema.Schema.Type<typeof Activation>

export const ImageSource = Schema.Union([
  Schema.Struct({ type: Schema.Literal("local-image"), imageId: Schema.String }),
  Schema.Struct({ type: Schema.Literal("pinned-image"), reference: Schema.String }),
])
export type ImageSource = Schema.Schema.Type<typeof ImageSource>

export const InstalledServer = Schema.Struct({
  id: Schema.String,
  displayName: Schema.String,
  description: Schema.String,
  version: Schema.String,
  source: ImageSource,
  transport: Schema.Literal("stdio"),
  activated: Schema.Boolean,
  scope: Schema.Literals(["global", "local"]),
  allowedProjects: Schema.Array(Schema.Struct({ projectKey: Schema.String, projectRoot: Schema.String })),
  revision: Schema.Number,
  configurationId: Schema.optional(Schema.String),
  legacy: Schema.optional(Schema.Boolean),
  legacyEnabled: Schema.optional(Schema.Boolean),
  capabilities: Schema.optional(Schema.Array(Schema.String)),
})
export type InstalledServer = Schema.Schema.Type<typeof InstalledServer>

export const RegistryV2 = Schema.Struct({
  schemaVersion: Schema.Literal(2),
  servers: Schema.Array(InstalledServer),
  legacyManifests: Schema.optional(Schema.Array(Manifest)),
})
export type RegistryV2 = Schema.Schema.Type<typeof RegistryV2>

export const ServerConfig = Schema.Struct({
  schemaVersion: Schema.Literal(2),
  serverId: Schema.String,
  revision: Schema.Number,
  configurationId: Schema.optional(Schema.String),
  network: Schema.Literals(["none", "bridge", "host"]),
  mounts: Schema.Array(Mount),
  allowedTools: Schema.Array(Schema.String),
})
export type ServerConfig = Schema.Schema.Type<typeof ServerConfig>

export const ManagedServerStatus = Schema.Struct({
  status: Schema.Literals(["disabled", "legacy-active", "unassigned", "pending-configuration", "pending-tools", "ready", "image-missing", "error"]),
  reason: Schema.optional(Schema.String),
})
export type ManagedServerStatus = Schema.Schema.Type<typeof ManagedServerStatus>

// F5 specifications are Positronic state, not Docker profile files.
export const CatalogServer = Schema.Struct({
  id: Schema.String,
  catalog: Schema.String,
  catalogDigest: Schema.String,
  image: Schema.String,
  tools: Schema.Array(Schema.String),
})
export type CatalogServer = Schema.Schema.Type<typeof CatalogServer>

// Docker MCP v0.43.3 returns a bare hexadecimal catalog digest in JSON.
export const DockerCatalogIdentity = Schema.Struct({
  ref: Schema.String,
  digest: Schema.String,
  title: Schema.optional(Schema.String),
}).annotate({ identifier: "DockerMcpCatalogIdentity" })
export type DockerCatalogIdentity = Schema.Schema.Type<typeof DockerCatalogIdentity>

export const DockerCatalogServerSummary = Schema.Struct({
  name: Schema.String,
  image: Schema.optional(Schema.String),
  type: Schema.optional(Schema.String),
}).annotate({ identifier: "DockerMcpCatalogServerSummary" })
export type DockerCatalogServerSummary = Schema.Schema.Type<typeof DockerCatalogServerSummary>

export const DockerCatalogServerListEntry = Schema.Union([
  DockerCatalogServerSummary,
  Schema.String,
  Schema.Struct({
    type: Schema.optional(Schema.String),
    image: Schema.optional(Schema.String),
    snapshot: Schema.Struct({ server: Schema.Struct({ name: Schema.String }) }),
  }),
])

export const DockerProfileSummary = Schema.Struct({
  id: Schema.String,
  name: Schema.optional(Schema.String),
}).annotate({ identifier: "DockerMcpProfileSummary" })
export type DockerProfileSummary = Schema.Schema.Type<typeof DockerProfileSummary>

export const DockerProfileDetail = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  servers: Schema.Array(Schema.Struct({
    type: Schema.String,
    image: Schema.optional(Schema.String),
    source: Schema.optional(Schema.String),
    catalogRef: Schema.optional(Schema.String),
    tools: Schema.optional(Schema.Union([Schema.Null, Schema.Array(Schema.String)])),
    snapshot: Schema.optional(Schema.Struct({ server: Schema.Struct({ name: Schema.String, image: Schema.optional(Schema.String) }) })),
  })),
}).annotate({ identifier: "DockerMcpProfileDetail" })
export type DockerProfileDetail = Schema.Schema.Type<typeof DockerProfileDetail>

export const DockerCatalogServer = Schema.Struct({
  type: Schema.Literal("image"),
  image: Schema.String,
  snapshot: Schema.Struct({
    server: Schema.Struct({
      name: Schema.String,
      image: Schema.String,
      tools: Schema.Array(Schema.Struct({ name: Schema.String })),
    }),
  }),
}).annotate({ identifier: "DockerMcpCatalogServer" })
export type DockerCatalogServer = Schema.Schema.Type<typeof DockerCatalogServer>

// Inspection is read-only and must also support catalog entries that cannot be reconciled.
export const DockerCatalogServerDetail = Schema.Struct({
  type: Schema.String,
  image: Schema.optional(Schema.String),
  source: Schema.optional(Schema.String),
  snapshot: Schema.Struct({
    server: Schema.Struct({
      name: Schema.String,
      image: Schema.optional(Schema.String),
      tools: Schema.optional(Schema.Array(Schema.Struct({ name: Schema.String }))),
    }),
  }),
}).annotate({ identifier: "DockerMcpCatalogServerDetail" })
export type DockerCatalogServerDetail = Schema.Schema.Type<typeof DockerCatalogServerDetail>

export const DockerProfileState = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  servers: Schema.Array(Schema.Struct({
    type: Schema.Literal("image"),
    image: Schema.String,
    catalogRef: Schema.String,
    tools: Schema.Union([Schema.Null, Schema.Array(Schema.String)]),
    snapshot: Schema.Struct({ server: Schema.Struct({ name: Schema.String, image: Schema.String }) }),
  })),
})
export type DockerProfileState = Schema.Schema.Type<typeof DockerProfileState>

export const ManagedProfile = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  projectPath: Schema.String,
  profile: Schema.String,
  contentHash: Schema.String,
})
export type ManagedProfile = Schema.Schema.Type<typeof ManagedProfile>

export const ProfileSpec = Schema.Struct({
  schemaVersion: Schema.Literal(2),
  name: Schema.String,
  servers: Schema.Array(CatalogServer),
})
export type ProfileSpec = Schema.Schema.Type<typeof ProfileSpec>

export const ActivationV2 = Schema.Struct({
  schemaVersion: Schema.Literal(2),
  active: Schema.Array(Schema.Struct({ scope: Schema.Literals(["global", "local"]), name: Schema.String })),
})
export type ActivationV2 = Schema.Schema.Type<typeof ActivationV2>

export const ContainerInfo = Schema.Struct({
  id: Schema.String,
  manifestID: Schema.String,
  image: Schema.String,
  status: Schema.String,
  names: Schema.Array(Schema.String),
})
export type ContainerInfo = Schema.Schema.Type<typeof ContainerInfo>

export class McpDockerError extends Schema.TaggedErrorClass<McpDockerError>()("McpDockerError", {
  reason: Schema.Literals(["invalid-manifest", "invalid-activation", "invalid-profile", "not-found", "io", "docker"]),
  message: Schema.String,
  path: Schema.optional(Schema.String),
}) {}

export function validateManifest(manifest: Manifest): McpDockerError | undefined {
  if (!/^[a-z0-9][a-z0-9_-]{0,62}$/.test(manifest.id)) {
    return new McpDockerError({ reason: "invalid-manifest", message: "manifest id must be lowercase and path-safe" })
  }
  if (!/@sha256:[a-f0-9]{64}$/.test(manifest.runtime.image)) {
    return new McpDockerError({ reason: "invalid-manifest", message: "container image must use a sha256 digest" })
  }
  if (manifest.mounts?.some((mount) => !isAbsoluteClean(mount.source) || !isAbsoluteClean(mount.target))) {
    return new McpDockerError({ reason: "invalid-manifest", message: "container mounts must be absolute normalized paths" })
  }
  if (manifest.secrets?.some((secret) => !/^[A-Z_][A-Z0-9_]*$/.test(secret.envName))) {
    return new McpDockerError({ reason: "invalid-manifest", message: "secret environment names must be uppercase identifiers" })
  }
  if (manifest.secrets?.length) {
    return new McpDockerError({ reason: "invalid-manifest", message: "MCP secret references are not supported without a configured secret resolver" })
  }
}

export function validateCatalogReference(reference: string, digest: string): McpDockerError | undefined {
  if (!/^sha256:[a-f0-9]{64}$/.test(digest)) {
    return new McpDockerError({ reason: "invalid-profile", message: "catalog content digest must be sha256" })
  }
  if (reference.includes("*") || /:latest(?:$|@)/i.test(reference)) {
    return new McpDockerError({ reason: "invalid-profile", message: "catalog reference must not use a glob or latest tag" })
  }
  if (!/^[a-z0-9][a-z0-9.-]*(?::[0-9]{1,5})?(?:\/[a-z0-9][a-z0-9._-]*)+(?::[a-zA-Z0-9][a-zA-Z0-9._-]*|@sha256:[a-f0-9]{64})$/.test(reference)) {
    return new McpDockerError({ reason: "invalid-profile", message: "catalog reference must be a versioned OCI reference" })
  }
}

export function validateProfile(spec: ProfileSpec): McpDockerError | undefined {
  if (!/^[a-z0-9][a-z0-9_-]{0,62}$/.test(spec.name)) {
    return new McpDockerError({ reason: "invalid-profile", message: "profile name must be lowercase and path-safe" })
  }
  if (new Set(spec.servers.map((server) => server.id)).size !== spec.servers.length) {
    return new McpDockerError({ reason: "invalid-profile", message: "server IDs must be unique" })
  }
  for (const server of spec.servers) {
    if (!/^[a-z0-9][a-z0-9_-]{0,62}$/.test(server.id)) {
      return new McpDockerError({ reason: "invalid-profile", message: "server ID must be lowercase and path-safe" })
    }
    const catalogError = validateCatalogReference(server.catalog, server.catalogDigest)
    if (catalogError) return catalogError
    if (!/@sha256:[a-f0-9]{64}$/.test(server.image)) {
      return new McpDockerError({ reason: "invalid-profile", message: "local server image must be digest-pinned" })
    }
    if (new Set(server.tools).size !== server.tools.length || server.tools.some((tool) => !/^[a-zA-Z0-9_.-]+$/.test(tool))) {
      return new McpDockerError({ reason: "invalid-profile", message: "tool names must be unique identifiers" })
    }
  }
}

function isAbsoluteClean(value: string): boolean {
  return value.startsWith("/") && !value.split("/").includes("..")
}

export * as McpSchema from "./schema"
