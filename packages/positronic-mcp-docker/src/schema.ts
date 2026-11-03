import { Schema } from "effect"
import { RequestPolicy } from "./request-policy"
import { ContainerResources } from "./container-resources"

export const Mount = Schema.Struct({
  source: Schema.String,
  target: Schema.String,
  readonly: Schema.optional(Schema.Boolean),
  kind: Schema.optional(Schema.Literal("secret")),
  name: Schema.optional(Schema.String),
})
export type Mount = Schema.Schema.Type<typeof Mount>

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
  capabilities: Schema.optional(Schema.Array(Schema.String)),
})
export type InstalledServer = Schema.Schema.Type<typeof InstalledServer>

export const RegistryV2 = Schema.Struct({
  schemaVersion: Schema.Literal(2),
  servers: Schema.Array(InstalledServer),
})
export type RegistryV2 = Schema.Schema.Type<typeof RegistryV2>

export const ServerConfig = Schema.Struct({
  schemaVersion: Schema.Literal(2),
  serverId: Schema.String,
  revision: Schema.Number,
  configurationId: Schema.optional(Schema.String),
  network: Schema.Literals(["none", "bridge"]),
  mounts: Schema.Array(Mount),
  env: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  allowedTools: Schema.Array(Schema.String),
  requestPolicy: Schema.optional(RequestPolicy.Policy),
  permissions: Schema.optional(RequestPolicy.Permissions),
  resources: Schema.optional(ContainerResources.Profile),
})
export type ServerConfig = Schema.Schema.Type<typeof ServerConfig>

export const ManagedServerStatus = Schema.Struct({
  status: Schema.Literals(["disabled", "unassigned", "pending-configuration", "pending-tools", "ready", "image-missing", "error"]),
  reason: Schema.optional(Schema.String),
})
export type ManagedServerStatus = Schema.Schema.Type<typeof ManagedServerStatus>

export const IndexEnvironmentVariable = Schema.Struct({
  name: Schema.String,
  required: Schema.Boolean,
  secret: Schema.Boolean,
  format: Schema.optional(Schema.String),
})
export type IndexEnvironmentVariable = Schema.Schema.Type<typeof IndexEnvironmentVariable>

export const IndexMount = Schema.Struct({
  target: Schema.String,
  kind: Schema.Literals(["data", "cache", "secret"]),
  access: Schema.Literals(["read-only", "read-write"]),
  required: Schema.Boolean,
})
export type IndexMount = Schema.Schema.Type<typeof IndexMount>

/**
 * One MCP app published in the curated PBLabs index.
 *
 * `repositoryDigest` is the exact OCI reference that identifies the
 * installable artifact. Reading this metadata never pulls an image and
 * never authorizes an installation.
 */
export const IndexApp = Schema.Struct({
  id: Schema.String,
  mcpName: Schema.String,
  version: Schema.String,
  publisher: Schema.String,
  sourceClass: Schema.Literals(["official", "community"]),
  repositoryDigest: Schema.String,
  platform: Schema.String,
  needsNetwork: Schema.Boolean,
  writableData: Schema.Boolean,
  requiredSecrets: Schema.Array(Schema.String),
  environmentVariables: Schema.Array(IndexEnvironmentVariable),
  mounts: Schema.Array(IndexMount),
  manifestSha256: Schema.String,
  serverJsonSha256: Schema.String,
  snapshotSha256: Schema.String,
})
export type IndexApp = Schema.Schema.Type<typeof IndexApp>

export const IndexCatalogEntry = Schema.Struct({
  id: Schema.String,
  sourceClass: Schema.Literals(["official", "community"]),
  version: Schema.String,
  manifest: Schema.String,
  manifestSha256: Schema.String,
  serverJson: Schema.String,
  serverJsonSha256: Schema.String,
  documentation: Schema.String,
  documentationSha256: Schema.String,
})
export type IndexCatalogEntry = Schema.Schema.Type<typeof IndexCatalogEntry>

export const IndexCatalog = Schema.Struct({
  schemaVersion: Schema.String,
  appSchema: Schema.Struct({ version: Schema.String, sha256: Schema.String }),
  serverSchema: Schema.Struct({ path: Schema.String, sha256: Schema.String }),
  entries: Schema.Array(IndexCatalogEntry),
})
export type IndexCatalog = Schema.Schema.Type<typeof IndexCatalog>

export class McpDockerError extends Schema.TaggedErrorClass<McpDockerError>()("McpDockerError", {
  reason: Schema.Literals(["invalid-manifest", "invalid-profile", "not-found", "io", "docker"]),
  message: Schema.String,
  path: Schema.optional(Schema.String),
}) {}

export * as McpSchema from "./schema"
