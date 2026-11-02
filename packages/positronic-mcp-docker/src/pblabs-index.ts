import { createHash } from "node:crypto"
import { lstat, readFile, realpath } from "node:fs/promises"
import { isAbsolute, join, relative } from "node:path"
import { Effect } from "effect"
import { CapabilitiesLock } from "./capabilities-lock"
import Ajv from "ajv"
import Ajv2020 from "ajv/dist/2020"
import addFormats from "ajv-formats"
import { parse as parseYaml } from "yaml"
import type { ValidateFunction } from "ajv"
import { McpDockerError } from "./schema"
import type { IndexApp, IndexCatalog, IndexEnvironmentVariable, IndexMount } from "./schema"

/**
 * Read-only client for the curated PBLabs MCP index.
 *
 * The index is a local, immutable checkout pinned by the SHA-256 of its
 * generated `public/catalog.json`. This client never fetches URLs, never
 * mutates Docker and never grants privileges: it only approves metadata.
 * The exact OCI digest carried by `server.json` stays the canonical identity
 * of the installable artifact; acquiring that artifact is a separate policy.
 */

export const INDEX_ROOT_ENV = "POSITRONIC_MCP_INDEX_ROOT"
export const INDEX_SHA256_ENV = "POSITRONIC_MCP_INDEX_SHA256"

const SNAPSHOT_PATH = "public/catalog.json"
const APP_SCHEMA_PATH = "schemas/pblabs-mcp-app.schema.0.2.json"
const APP_SCHEMA_VERSION = "0.2"
const SERVER_SCHEMA_PATH = "schemas/server.schema.2025-12-11.json"
const SERVER_SCHEMA_ID = "https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json"
const CATALOG_SCHEMA_PATH = "schemas/catalog.schema.1.0.json"
const CATALOG_SCHEMA_SHA256 = "9ca17a0e30f9cec3ea05b5c75bf74f209a0c23457072c60b82ba5e1f3a214774"

const PRODUCT = "positronic"
const PLATFORM = "linux/amd64"

const SHA256_PATTERN = /^[a-f0-9]{64}$/
const REPO_DIGEST_PATTERN = /^[a-z0-9][a-z0-9._:/-]{0,199}@sha256:[a-f0-9]{64}$/
const ENV_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/
const MCP_NAME_PATTERN = /^[a-zA-Z0-9.-]+\/[a-zA-Z0-9._-]+$/
const ENV_FORMATS = new Set(["string", "number", "boolean", "filepath"])

export interface IndexOptions {
  readonly root: string
  readonly snapshotSha256: string
}

interface LoadedIndex {
  readonly catalog: IndexCatalog
  readonly apps: readonly IndexApp[]
}

export function optionsFromEnv(env: NodeJS.ProcessEnv = process.env): IndexOptions {
  return {
    root: env[INDEX_ROOT_ENV] ?? "",
    snapshotSha256: env[INDEX_SHA256_ENV] ?? "",
  }
}

export class PblabsIndex {
  private validators?: { catalog: ValidateFunction; app: ValidateFunction; server: ValidateFunction }

  constructor(private readonly options: IndexOptions) {}

  lock(): Effect.Effect<CapabilitiesLock.Lock, McpDockerError> {
    return this.load().pipe(Effect.map((loaded) => CapabilitiesLock.generate(this.options.snapshotSha256, loaded.apps)))
  }

  snapshot(): Effect.Effect<IndexCatalog, McpDockerError> {
    return this.load().pipe(Effect.map((loaded) => loaded.catalog))
  }

  apps(): Effect.Effect<readonly IndexApp[], McpDockerError> {
    return this.load().pipe(Effect.map((loaded) => loaded.apps))
  }

  app(id: string): Effect.Effect<IndexApp, McpDockerError> {
    return this.load().pipe(
      Effect.flatMap((loaded) => {
        const app = loaded.apps.find((item) => item.id === id)
        if (!app) return Effect.fail(error("not-found", `MCP app is not available for ${PRODUCT}: ${id}`))
        return Effect.succeed(app)
      }),
    )
  }

  /**
   * Approves metadata only. The digest is the recorded metadata digest of the
   * app manifest; approving it never authorizes pulling the OCI artifact.
   */
  verify(id: string, digest: string): Effect.Effect<IndexApp, McpDockerError> {
    return this.load().pipe(
      Effect.flatMap((loaded) => {
        const app = loaded.apps.find((item) => item.id === id)
        if (!app) return Effect.fail(error("not-found", `MCP app is not available for ${PRODUCT}: ${id}`))
        if (!SHA256_PATTERN.test(digest))
          return Effect.fail(error("invalid-manifest", "MCP app metadata digest must be a lowercase sha256"))
        if (app.manifestSha256 !== digest)
          return Effect.fail(error("invalid-manifest", `MCP app metadata digest differs from the pinned index: ${id}`))
        return Effect.succeed(app)
      }),
    )
  }

  private load(): Effect.Effect<LoadedIndex, McpDockerError> {
    return Effect.tryPromise({
      try: () => this.read(),
      catch: (cause) =>
        cause instanceof McpDockerError
          ? cause
          : new McpDockerError({ reason: "io", message: cause instanceof Error ? cause.message : String(cause) }),
    })
  }

  private async read(): Promise<LoadedIndex> {
    const root = await resolveRoot(this.options.root)
    const snapshotBytes = await readPinned(root, SNAPSHOT_PATH, this.options.snapshotSha256, "catalog snapshot")
    const snapshot = decodeJson(snapshotBytes, "catalog snapshot")
    const validators = this.validators ?? (this.validators = await this.compile(root, snapshot))
    validate(validators.catalog, snapshot, "catalog snapshot")

    const entries = requireArray(snapshot.entries, "catalog snapshot entries")
    const apps: IndexApp[] = []
    const seenIds = new Set<string>()
    const seenNames = new Set<string>()
    for (const raw of entries) {
      apps.push(await this.readApp(root, requireObject(raw, "catalog entry"), validators, seenIds, seenNames))
    }
    return { catalog: describe(snapshot, entries), apps }
  }

  private async compile(root: string, snapshot: Record<string, unknown>) {
    const appPin = requireObject(snapshot.app_schema, "app schema pin")
    if (appPin.version !== APP_SCHEMA_VERSION)
      throw error("invalid-manifest", `unsupported PBLabs app schema pin: ${String(appPin.version)}`)
    const appSchema = decodeJson(await readPinned(root, APP_SCHEMA_PATH, String(appPin.sha256), "app schema"), "app schema")

    const serverPin = requireObject(snapshot.server_schema, "server schema pin")
    if (serverPin.path !== SERVER_SCHEMA_PATH)
      throw error("invalid-manifest", `unsupported MCP server schema pin: ${String(serverPin.path)}`)
    const serverSchema = decodeJson(
      await readPinned(root, SERVER_SCHEMA_PATH, String(serverPin.sha256), "server schema"),
      "server schema",
    )

    const catalogSchema = decodeJson(
      await readPinned(root, CATALOG_SCHEMA_PATH, CATALOG_SCHEMA_SHA256, "catalog schema"),
      "catalog schema",
    )

    const draft2020 = new Ajv2020({ strict: false, allErrors: false })
    addFormats(draft2020)
    const draft7 = new Ajv({ strict: false, allErrors: false })
    addFormats(draft7)
    return {
      catalog: draft2020.compile(catalogSchema),
      app: draft2020.compile(appSchema),
      server: draft7.compile(serverSchema),
    }
  }

  private async readApp(
    root: string,
    entry: Record<string, unknown>,
    validators: { catalog: ValidateFunction; app: ValidateFunction; server: ValidateFunction },
    seenIds: Set<string>,
    seenNames: Set<string>,
  ): Promise<IndexApp> {
    const manifestBytes = await readPinned(root, String(entry.manifest), String(entry.manifest_sha256), "app manifest")
    const serverBytes = await readPinned(root, String(entry.server_json), String(entry.server_json_sha256), "server.json")
    await readPinned(root, String(entry.documentation), String(entry.documentation_sha256), "documentation")
    const manifest = decodeYaml(manifestBytes, "app manifest")
    const server = decodeJson(serverBytes, "server.json")
    validate(validators.app, manifest, "PBLabs app manifest")
    validate(validators.server, server, "MCP server.json")

    const app = requireObject(manifest, "app manifest")
    const review = requireObject(app.review, "app review")
    if (review.status !== "approved" || review.approved_release !== app.version)
      throw error("invalid-manifest", `catalog entry is not an approved app release: ${String(entry.id)}`)
    if (entry.id !== app.id || entry.source_class !== app.source_class || entry.version !== app.version)
      throw error("invalid-manifest", `catalog entry identity does not match its app manifest: ${String(entry.id)}`)

    const mcpName = String(app.mcp_name)
    if (!MCP_NAME_PATTERN.test(mcpName)) throw error("invalid-manifest", `invalid MCP name: ${mcpName}`)
    if (seenIds.has(String(app.id))) throw error("invalid-manifest", `duplicate MCP app id: ${String(app.id)}`)
    if (seenNames.has(mcpName)) throw error("invalid-manifest", `duplicate MCP identity: ${mcpName}`)
    seenIds.add(String(app.id))
    seenNames.add(mcpName)

    if (server.name !== mcpName || server.version !== app.version || server.$schema !== SERVER_SCHEMA_ID)
      throw error("invalid-manifest", `server.json identity differs from the app manifest: ${String(entry.id)}`)

    const packages = requireArray(server.packages, "server.json packages")
    if (packages.length !== 1)
      throw error("invalid-manifest", `server.json must declare exactly one package: ${String(entry.id)}`)
    const pkg = requireObject(packages[0], "server.json package")
    if (pkg.registryType !== "oci")
      throw error("invalid-manifest", `server.json package is not an OCI artifact: ${String(entry.id)}`)
    const identifier = String(pkg.identifier)
    if (!REPO_DIGEST_PATTERN.test(identifier))
      throw error("invalid-manifest", `server.json OCI package must use an exact repository digest: ${String(entry.id)}`)
    const transport = requireObject(pkg.transport, "server.json transport")
    if (transport.type !== "stdio")
      throw error("invalid-manifest", `server.json transport is not supported by this manager: ${String(entry.id)}`)

    const environment = readEnvironment(pkg.environmentVariables)
    const runtime = requireObject(app.runtime, "runtime")
    if (runtime.container !== true || runtime.transport !== "stdio")
      throw error("invalid-manifest", `app runtime is not supported by this manager: ${String(entry.id)}`)

    const compatibility = requireObject(app.compatibility, "compatibility")
    const products = requireArray(compatibility.products, "compatibility products").map(String)
    const platforms = requireArray(compatibility.platforms, "compatibility platforms").map(String)
    if (!products.includes(PRODUCT))
      throw error("invalid-manifest", `app does not support ${PRODUCT}: ${String(entry.id)}`)
    if (!platforms.includes(PLATFORM))
      throw error("invalid-manifest", `app has no supported ${PLATFORM} build: ${String(entry.id)}`)

    const configuration = requireObject(app.configuration, "configuration")
    const requiredSecrets = requireArray(configuration.required_secrets, "required secrets").map(String)
    const declaredSecrets = environment.filter((item) => item.required && item.secret).map((item) => item.name)
    if (!sameSet(requiredSecrets, declaredSecrets))
      throw error("invalid-manifest", `server.json secret inputs do not match PBLabs metadata: ${String(entry.id)}`)

    const security = requireObject(app.security, "security")
    const mounts = requireArray(app.mounts, "app mounts").map((raw) => {
      const mount = requireObject(raw, "app mount")
      return {
        target: String(mount.target),
        kind: mount.kind as IndexMount["kind"],
        access: mount.access as IndexMount["access"],
        required: mount.required === true,
      }
    })

    return {
      id: String(app.id),
      mcpName,
      version: String(app.version),
      publisher: String(app.publisher),
      sourceClass: app.source_class as "official" | "community",
      repositoryDigest: identifier,
      platform: PLATFORM,
      needsNetwork: security.needs_network === true,
      writableData: configuration.writable_data === true,
      requiredSecrets,
      environmentVariables: environment,
      mounts,
      manifestSha256: String(entry.manifest_sha256),
      serverJsonSha256: String(entry.server_json_sha256),
      snapshotSha256: this.options.snapshotSha256,
    }
  }
}

function readEnvironment(raw: unknown): IndexEnvironmentVariable[] {
  const variables = raw === undefined ? [] : requireArray(raw, "server.json environmentVariables")
  const seen = new Set<string>()
  const result: IndexEnvironmentVariable[] = []
  for (const item of variables) {
    const variable = requireObject(item, "server environment variable")
    const name = String(variable.name)
    if (!ENV_NAME_PATTERN.test(name)) throw error("invalid-manifest", `invalid environment variable name: ${name}`)
    if (seen.has(name)) throw error("invalid-manifest", `duplicate environment variable name: ${name}`)
    seen.add(name)
    // The external `server.json` schema defaults both flags to false, so an
    // absent flag means false. A secret that omits `isRequired` never enters
    // the required-secret set, which fails the exact set equality below.
    const required = variable.isRequired === undefined ? false : variable.isRequired
    const secret = variable.isSecret === undefined ? false : variable.isSecret
    if (typeof required !== "boolean" || typeof secret !== "boolean")
      throw error("invalid-manifest", `environment variable flags must be booleans: ${name}`)
    if ("value" in variable)
      throw error("invalid-manifest", `environment variable declaration must not embed a value: ${name}`)
    const format = variable.format === undefined ? undefined : String(variable.format)
    if (format !== undefined && !ENV_FORMATS.has(format))
      throw error("invalid-manifest", `invalid environment variable format: ${name}`)
    result.push({ name, required, secret, ...(format !== undefined ? { format } : {}) })
  }
  return result
}

function describe(snapshot: Record<string, unknown>, entries: readonly unknown[]): IndexCatalog {
  const appSchema = requireObject(snapshot.app_schema, "app schema pin")
  const serverSchema = requireObject(snapshot.server_schema, "server schema pin")
  return {
    schemaVersion: String(snapshot.schema_version),
    appSchema: { version: String(appSchema.version), sha256: String(appSchema.sha256) },
    serverSchema: { path: String(serverSchema.path), sha256: String(serverSchema.sha256) },
    entries: entries.map((raw) => {
      const entry = requireObject(raw, "catalog entry")
      return {
        id: String(entry.id),
        sourceClass: entry.source_class as "official" | "community",
        version: String(entry.version),
        manifest: String(entry.manifest),
        manifestSha256: String(entry.manifest_sha256),
        serverJson: String(entry.server_json),
        serverJsonSha256: String(entry.server_json_sha256),
        documentation: String(entry.documentation),
        documentationSha256: String(entry.documentation_sha256),
      }
    }),
  }
}

async function resolveRoot(root: string): Promise<string> {
  if (!root) throw error("io", `local MCP index is not provisioned: set ${INDEX_ROOT_ENV}`)
  if (!isAbsolute(root)) throw error("invalid-manifest", "local MCP index path must be absolute")
  const info = await lstat(root).catch(() => undefined)
  if (!info) throw error("io", `local MCP index is unavailable: ${root}`)
  if (info.isSymbolicLink()) throw error("invalid-manifest", "local MCP index path must not be a symlink")
  const resolved = await realpath(root)
  const resolvedInfo = await lstat(resolved).catch(() => undefined)
  if (!resolvedInfo?.isDirectory()) throw error("invalid-manifest", "local MCP index path must be a directory")
  return resolved
}

async function readPinned(root: string, relativePath: string, expectedSha256: string, label: string): Promise<Buffer> {
  if (!relativePath || isAbsolute(relativePath)) throw error("invalid-manifest", `invalid ${label} path`)
  if (!SHA256_PATTERN.test(expectedSha256)) throw error("invalid-manifest", `missing ${label} hash`)
  const candidate = join(root, relativePath)
  const info = await lstat(candidate).catch(() => undefined)
  if (!info) throw error("io", `${label} is missing from the pinned index: ${relativePath}`)
  if (info.isSymbolicLink()) throw error("invalid-manifest", `symlink is not allowed for ${label}`)
  if (!info.isFile()) throw error("invalid-manifest", `${label} path is not a regular file`)
  const resolved = await realpath(candidate)
  const inside = relative(root, resolved)
  if (!inside || inside.startsWith("..") || isAbsolute(inside))
    throw error("invalid-manifest", `${label} path escapes the pinned index`)
  const content = await readFile(resolved)
  if (createHash("sha256").update(content).digest("hex") !== expectedSha256)
    throw error("invalid-manifest", `${label} does not match its catalog hash`)
  return content
}

function validate(validator: ValidateFunction, value: unknown, label: string): void {
  if (validator(value)) return
  const first = validator.errors?.[0]
  const location = first?.instancePath ? ` at ${first.instancePath}` : ""
  throw error("invalid-manifest", `invalid ${label}${location}: ${first?.message ?? "schema violation"}`)
}

function decodeJson(content: Buffer, label: string): Record<string, unknown> {
  try {
    return requireObject(JSON.parse(content.toString("utf8")), label)
  } catch (cause) {
    if (cause instanceof McpDockerError) throw cause
    throw error("invalid-manifest", `${label} is not valid JSON`)
  }
}

function decodeYaml(content: Buffer, label: string): Record<string, unknown> {
  try {
    return requireObject(parseYaml(content.toString("utf8")), label)
  } catch (cause) {
    if (cause instanceof McpDockerError) throw cause
    throw error("invalid-manifest", `${label} is not valid YAML`)
  }
}

function requireObject(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw error("invalid-manifest", `${label} must be an object`)
  return value as Record<string, unknown>
}

function requireArray(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value)) throw error("invalid-manifest", `${label} must be an array`)
  return value
}

function sameSet(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((item) => right.includes(item))
}

function error(reason: McpDockerError["reason"], message: string): McpDockerError {
  return new McpDockerError({ reason, message })
}
