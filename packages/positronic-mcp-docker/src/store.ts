import { dirname, join } from "node:path"
import { mkdir, open, rename, rm, writeFile } from "node:fs/promises"
import { Effect, Schema } from "effect"
import { Activation, ActivationV2, ManagedProfile, McpDockerError, ProfileSpec, Registry, type Manifest, validateManifest, validateProfile } from "./schema"

const EMPTY_REGISTRY = { schemaVersion: 1 as const, manifests: [] }
const EMPTY_ACTIVATION = { schemaVersion: 1 as const, active: [] }
const EMPTY_ACTIVATION_V2 = { schemaVersion: 2 as const, active: [] }

export class McpStore {
  withLock<A>(path: string, effect: () => Effect.Effect<A, McpDockerError>): Effect.Effect<A, McpDockerError> {
    return withLock(path, effect)
  }

  readManagedProfile(path: string): Effect.Effect<ManagedProfile | undefined, McpDockerError> {
    return readValue(path, undefined).pipe(Effect.flatMap((value) => {
      if (value === undefined) return Effect.succeed(undefined)
      const decoded = Schema.decodeUnknownOption(ManagedProfile)(value)
      return decoded._tag === "Some"
        ? Effect.succeed(decoded.value)
        : Effect.fail(new McpDockerError({ reason: "invalid-profile", path, message: "invalid managed Docker MCP profile marker" }))
    }))
  }

  writeManagedProfile(path: string, value: ManagedProfile): Effect.Effect<ManagedProfile, McpDockerError> {
    return writeJson(path, value)
  }

  appendAudit(path: string, event: Record<string, string>): Effect.Effect<void, McpDockerError> {
    return Effect.tryPromise({
      try: async () => {
        await mkdir(dirname(path), { recursive: true, mode: 0o700 })
        const file = await open(path, "a", 0o600)
        try {
          await file.writeFile(JSON.stringify(event) + "\n")
          await file.sync()
        } finally {
          await file.close()
        }
      },
      catch: (cause) => new McpDockerError({ reason: "io", path, message: message(cause) }),
    })
  }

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

  readActivationV2(path: string): Effect.Effect<ActivationV2, McpDockerError> {
    return readValue(path, EMPTY_ACTIVATION_V2).pipe(
      Effect.flatMap((value) => {
        const decoded = Schema.decodeUnknownOption(ActivationV2)(value)
        if (decoded._tag === "None") return Effect.fail(new McpDockerError({ reason: "invalid-activation", path, message: "invalid MCP activation v2" }))
        if (
          decoded.value.active.some((entry) => !/^[a-z0-9][a-z0-9_-]{0,62}$/.test(entry.name)) ||
          new Set(decoded.value.active.map((entry) => `${entry.scope}:${entry.name}`)).size !== decoded.value.active.length
        ) return Effect.fail(new McpDockerError({ reason: "invalid-activation", path, message: "invalid or duplicate MCP profile activation" }))
        return Effect.succeed(decoded.value)
      }),
    )
  }

  readProfile(path: string): Effect.Effect<ProfileSpec, McpDockerError> {
    return readValue(path, undefined).pipe(
      Effect.flatMap((value) => {
        const decoded = Schema.decodeUnknownOption(ProfileSpec)(value)
        if (decoded._tag === "None") return Effect.fail(new McpDockerError({ reason: "invalid-profile", path, message: "invalid MCP profile specification" }))
        const invalid = validateProfile(decoded.value)
        return invalid ? Effect.fail(invalid) : Effect.succeed(decoded.value)
      }),
    )
  }

  writeProfile(path: string, profile: ProfileSpec): Effect.Effect<ProfileSpec, McpDockerError> {
    const invalid = validateProfile(profile)
    return invalid ? Effect.fail(invalid) : withLock(`${path}.lock`, () => writeJson(path, profile))
  }

  writeActivationV2(path: string, activation: ActivationV2): Effect.Effect<ActivationV2, McpDockerError> {
    if (
      Schema.decodeUnknownOption(ActivationV2)(activation)._tag === "None" ||
      activation.active.some((entry) => !/^[a-z0-9][a-z0-9_-]{0,62}$/.test(entry.name)) ||
      new Set(activation.active.map((entry) => `${entry.scope}:${entry.name}`)).size !== activation.active.length
    ) {
      return Effect.fail(new McpDockerError({ reason: "invalid-activation", path, message: "invalid or duplicate MCP profile activation" }))
    }
    return withLock(`${path}.lock`, () => writeJson(path, activation))
  }

  activate(path: string, manifestID: string): Effect.Effect<Activation, McpDockerError> {
    return withLock(`${path}.lock`, () =>
      this.readActivation(path).pipe(
        Effect.flatMap((activation) =>
          writeJson(path, {
            ...activation,
            active: activation.active.includes(manifestID) ? activation.active : [...activation.active, manifestID].toSorted(),
          }),
        ),
      ),
    )
  }

  deactivate(path: string, manifestID: string): Effect.Effect<Activation, McpDockerError> {
    return withLock(`${path}.lock`, () =>
      this.readActivation(path).pipe(
        Effect.flatMap((activation) => writeJson(path, { ...activation, active: activation.active.filter((id) => id !== manifestID) })),
      ),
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
      if (decoded._tag === "None") {
        return Effect.fail(new McpDockerError({ reason: "invalid-activation", path, message: "invalid MCP activation" }))
      }
      if (decoded.value.profiles && Object.keys(decoded.value.profiles).length > 0) {
        return Effect.fail(new McpDockerError({ reason: "invalid-activation", path, message: "MCP activation profiles require a configured secret resolver" }))
      }
      return Effect.succeed(decoded.value)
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

function withLock<A>(path: string, effect: () => Effect.Effect<A, McpDockerError>): Effect.Effect<A, McpDockerError> {
  return Effect.acquireUseRelease(
    Effect.tryPromise({
      try: async () => {
        await mkdir(dirname(path), { recursive: true, mode: 0o700 })
        for (let attempt = 0; attempt < 100; attempt++) {
          try {
            await mkdir(path, { mode: 0o700 })
            return
          } catch (cause) {
            if (!isAlreadyExists(cause)) throw cause
            await Bun.sleep(10)
          }
        }
        throw new Error("MCP activation is busy")
      },
      catch: (cause) => new McpDockerError({ reason: "io", path, message: message(cause) }),
    }),
    effect,
    () => Effect.tryPromise({
      try: () => rm(path, { recursive: true, force: true }),
      catch: (cause) => new McpDockerError({ reason: "io", path, message: message(cause) }),
    }).pipe(Effect.catch(() => Effect.void)),
  )
}

function message(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

function isAlreadyExists(cause: unknown): boolean {
  return typeof cause === "object" && cause !== null && "code" in cause && cause.code === "EEXIST"
}

export * as Store from "./store"
