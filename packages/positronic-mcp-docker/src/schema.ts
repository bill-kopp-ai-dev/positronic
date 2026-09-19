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

export const ContainerInfo = Schema.Struct({
  id: Schema.String,
  manifestID: Schema.String,
  image: Schema.String,
  status: Schema.String,
  names: Schema.Array(Schema.String),
})
export type ContainerInfo = Schema.Schema.Type<typeof ContainerInfo>

export class McpDockerError extends Schema.TaggedErrorClass<McpDockerError>()("McpDockerError", {
  reason: Schema.Literals(["invalid-manifest", "invalid-activation", "not-found", "io", "docker"]),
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

function isAbsoluteClean(value: string): boolean {
  return value.startsWith("/") && !value.split("/").includes("..")
}

export * as McpSchema from "./schema"
