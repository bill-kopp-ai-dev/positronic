import { dirname, join } from "node:path"
import { mkdir, rename, writeFile } from "node:fs/promises"
import { Effect, Schema } from "effect"
import { Activation, McpDockerError, Registry, type Manifest, validateManifest } from "./schema"

const EMPTY_REGISTRY = { schemaVersion: 1 as const, manifests: [] }
const EMPTY_ACTIVATION = { schemaVersion: 1 as const, active: [] }

export class McpStore {
  readRegistry(path: string): Effect.Effect<Registry, McpDockerError> {
    return readRegistry(path).pipe(
      Effect.flatMap((registry) => {
        const invalid = registry.manifests.map(validateManifest).find((error) => error !== undefined)
        return invalid ? Effect.fail(invalid) : Effect.succeed(registry)
      }),
    )
  }

  writeRegistry(path: string, registry: Registry): Effect.Effect<void, McpDockerError> {
    const invalid = registry.manifests.map(validateManifest).find((error) => error !== undefined)
    if (invalid) return Effect.fail(invalid)
    if (new Set(registry.manifests.map((manifest) => manifest.id)).size !== registry.manifests.length) {
      return Effect.fail(new McpDockerError({ reason: "invalid-manifest", message: "manifest ids must be unique", path }))
    }
    return writeJson(path, registry)
  }

  readActivation(path: string): Effect.Effect<Activation, McpDockerError> {
    return readActivation(path)
  }

  activate(path: string, manifestID: string): Effect.Effect<Activation, McpDockerError> {
    return this.readActivation(path).pipe(
      Effect.flatMap((activation) =>
        writeJson(path, {
          ...activation,
          active: activation.active.includes(manifestID) ? activation.active : [...activation.active, manifestID].toSorted(),
        }),
      ),
    )
  }

  deactivate(path: string, manifestID: string): Effect.Effect<Activation, McpDockerError> {
    return this.readActivation(path).pipe(
      Effect.flatMap((activation) => writeJson(path, { ...activation, active: activation.active.filter((id) => id !== manifestID) })),
    )
  }

  find(registry: Registry, manifestID: string): Effect.Effect<Manifest, McpDockerError> {
    const manifest = registry.manifests.find((item) => item.id === manifestID)
    return manifest
      ? Effect.succeed(manifest)
      : Effect.fail(new McpDockerError({ reason: "not-found", message: `MCP manifest not found: ${manifestID}` }))
  }
}

function readValue(path: string, fallback: unknown): Effect.Effect<unknown, McpDockerError> {
  return Effect.tryPromise({
    try: async () => (await Bun.file(path).exists()) ? Bun.file(path).json() : fallback,
    catch: (cause) => new McpDockerError({ reason: "io", path, message: message(cause) }),
  })
}

function readRegistry(path: string): Effect.Effect<Registry, McpDockerError> {
  return readValue(path, EMPTY_REGISTRY).pipe(
    Effect.flatMap((value) => {
      const decoded = Schema.decodeUnknownOption(Registry)(value)
      return decoded._tag === "Some"
        ? Effect.succeed(decoded.value)
        : Effect.fail(new McpDockerError({ reason: "invalid-manifest", path, message: "invalid MCP registry" }))
    }),
  )
}

function readActivation(path: string): Effect.Effect<Activation, McpDockerError> {
  return readValue(path, EMPTY_ACTIVATION).pipe(
    Effect.flatMap((value) => {
      const decoded = Schema.decodeUnknownOption(Activation)(value)
      return decoded._tag === "Some"
        ? Effect.succeed(decoded.value)
        : Effect.fail(new McpDockerError({ reason: "invalid-activation", path, message: "invalid MCP activation" }))
    }),
  )
}

function writeJson<A>(path: string, value: A): Effect.Effect<A, McpDockerError> {
  return Effect.tryPromise({
    try: async () => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 })
      const temporary = join(dirname(path), `.${crypto.randomUUID()}.tmp`)
      await writeFile(temporary, JSON.stringify(value, null, 2) + "\n", { mode: 0o600 })
      await rename(temporary, path)
      return value
    },
    catch: (cause) => new McpDockerError({ reason: "io", path, message: message(cause) }),
  })
}

function message(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

export * as Store from "./store"
