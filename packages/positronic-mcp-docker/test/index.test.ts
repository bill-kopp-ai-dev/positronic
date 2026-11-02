import { describe, expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { Effect } from "effect"
import { stringify as stringifyYaml } from "yaml"
import { Paths } from "@positronic/projects"
import { PblabsIndex, INDEX_ROOT_ENV, INDEX_SHA256_ENV, optionsFromEnv } from "../src/pblabs-index"
import { make } from "../src/service"
import { ManagedServers } from "../src/managed"

const SCHEMA_FIXTURES = resolve(import.meta.dir, "fixtures/pblabs-index/schemas")

const APP_ID = "pblabs.example"
const MCP_NAME = "io.github.p-bean-labs/example-mcp"
const VERSION = "1.2.3"
const REPO_DIGEST = `docker.io/pblabs/example-mcp@sha256:${"a".repeat(64)}`
const SERVER_SCHEMA_ID = "https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json"

interface AppFixture {
  review: { status: string; approved_release?: string }
  compatibility: { products: string[]; platforms: string[] }
  configuration: { required_secrets: string[]; writable_data: boolean }
  [key: string]: unknown
}

interface EnvFixture {
  name: string
  // Fixtures deliberately produce invalid documents, so the flag types stay loose.
  isRequired?: boolean | string
  isSecret?: boolean | string
  format?: string
  value?: string
}

interface PackageFixture {
  registryType: string
  identifier: string
  transport: { type: string; url?: string }
  environmentVariables?: EnvFixture[]
}

interface ServerFixture {
  packages: PackageFixture[]
  [key: string]: unknown
}

const baseApp = (): AppFixture => ({
  schema_version: "0.2",
  id: APP_ID,
  mcp_name: MCP_NAME,
  version: VERSION,
  publisher: "Positronic Bean Labs",
  source_class: "official",
  runtime: { container: true, transport: "stdio", startup: "on-demand" },
  compatibility: { products: ["positronic"], platforms: ["linux/amd64"] },
  configuration: { required_secrets: ["API_KEY"], writable_data: true },
  security: { needs_network: true },
  mounts: [
    { target: "/data", kind: "data", access: "read-write", required: true, source: "installation-configured" },
  ],
  lifecycle: {
    owner: "native-mcp-manager",
    init: { required: true, provider: "container-runtime" },
    restart_policy: "manager-policy",
    grace_period_seconds: null,
    observed: {
      readiness: "mcp-initialize",
      stdin_eof_exit_code: 0,
      sigterm_exit_code: 143,
      sigterm_shutdown_hook: "not-verified",
      sigint: "not-observed",
    },
  },
  review: { status: "approved", approved_release: VERSION },
})

const baseServer = (): ServerFixture => ({
  $schema: SERVER_SCHEMA_ID,
  name: MCP_NAME,
  version: VERSION,
  description: "Fixture MCP server.",
  packages: [
    {
      registryType: "oci",
      identifier: REPO_DIGEST,
      transport: { type: "stdio" },
      environmentVariables: [{ name: "API_KEY", isRequired: true, isSecret: true }],
    },
  ],
})

const sha256 = (content: Buffer | string) => createHash("sha256").update(content).digest("hex")

interface IndexFixture {
  root: string
  snapshotSha256: string
  manifestSha256: string
  serverJsonSha256: string
  documentationSha256: string
}

interface FixtureOptions {
  app?: AppFixture
  server?: ServerFixture
  entries?: unknown[]
  mutate?: (root: string, fixture: IndexFixture) => void
}

/**
 * Writes a deterministic, byte-pinned local index. The schemas are copies of
 * the upstream contract so the suite exercises the real validation rules.
 */
async function createIndex(options: FixtureOptions = {}): Promise<IndexFixture> {
  const root = await mkdtemp(join(tmpdir(), "positronic-mcp-index-"))
  await mkdir(join(root, "public"), { recursive: true })
  await mkdir(join(root, "schemas"), { recursive: true })
  await mkdir(join(root, "servers", "example"), { recursive: true })
  for (const name of await readdir(SCHEMA_FIXTURES))
    await writeFile(join(root, "schemas", name), await readFile(join(SCHEMA_FIXTURES, name)))

  const appBytes = Buffer.from(stringifyYaml(options.app ?? baseApp(), { lineWidth: 0, sortMapEntries: true }))
  const serverBytes = Buffer.from(`${JSON.stringify(options.server ?? baseServer(), null, 2)}\n`)
  const documentationBytes = Buffer.from("# Example MCP\n")
  await writeFile(join(root, "servers", "example", "pblabs.app.yaml"), appBytes)
  await writeFile(join(root, "servers", "example", "server.json"), serverBytes)
  await writeFile(join(root, "servers", "example", "README.md"), documentationBytes)

  const appSchemaSha256 = sha256(await readFile(join(root, "schemas", "pblabs-mcp-app.schema.0.2.json")))
  const serverSchemaSha256 = sha256(await readFile(join(root, "schemas", "server.schema.2025-12-11.json")))
  const entry = {
    id: APP_ID,
    source_class: "official",
    version: VERSION,
    server_json: "servers/example/server.json",
    server_json_sha256: sha256(serverBytes),
    manifest: "servers/example/pblabs.app.yaml",
    manifest_sha256: sha256(appBytes),
    documentation: "servers/example/README.md",
    documentation_sha256: sha256(documentationBytes),
  }
  const catalog = {
    schema_version: "1.0",
    app_schema: { version: "0.2", sha256: appSchemaSha256 },
    server_schema: { path: "schemas/server.schema.2025-12-11.json", sha256: serverSchemaSha256 },
    entries: options.entries ?? [entry],
  }
  const catalogBytes = Buffer.from(`${JSON.stringify(catalog, null, 2)}\n`)
  await writeFile(join(root, "public", "catalog.json"), catalogBytes)

  const fixture: IndexFixture = {
    root,
    snapshotSha256: sha256(catalogBytes),
    manifestSha256: entry.manifest_sha256,
    serverJsonSha256: entry.server_json_sha256,
    documentationSha256: entry.documentation_sha256,
  }
  options.mutate?.(root, fixture)
  return fixture
}

const client = (fixture: IndexFixture) => new PblabsIndex({ root: fixture.root, snapshotSha256: fixture.snapshotSha256 })

const failure = <A, E>(effect: Effect.Effect<A, E>) => Effect.runPromise(Effect.flip(effect))

describe("PBLabs MCP index client", () => {
  test("generates a deterministic secret-free lock and requires its digest for installation", async () => {
    const fixture = await createIndex()
    const index = client(fixture)
    const lock = await Effect.runPromise(index.lock())
    expect(lock).toEqual(await Effect.runPromise(index.lock()))
    expect(lock.snapshotSha256).toBe(fixture.snapshotSha256)
    expect(lock.apps[0]).toMatchObject({ repositoryDigest: REPO_DIGEST, manifestSha256: fixture.manifestSha256,
      serverJsonSha256: fixture.serverJsonSha256 })
    expect(JSON.stringify(lock)).not.toContain("API_KEY")
    expect(JSON.stringify(lock)).not.toContain("environmentVariables")
    const paths = Paths.resolvePositronicPaths({ HOME: fixture.root, POSITRONIC_HOME: join(fixture.root, "home") })
    const managed = new ManagedServers(paths, async () => ({ Id: `sha256:${"b".repeat(64)}`, RepoDigests: [REPO_DIGEST] }))
    const input = { id: "example", displayName: "Example", description: "", version: VERSION, scope: "global" as const,
      source: { type: "pinned-image" as const, reference: REPO_DIGEST } }
    await expect(managed.install(input)).rejects.toThrow("capabilities.lock")
    await managed.saveCapabilitiesLock(lock)
    expect((await managed.install(input)).activated).toBeFalse()
    await expect(managed.install({ ...input, id: "other", source: {
      type: "pinned-image", reference: `docker.io/pblabs/other@sha256:${"c".repeat(64)}`,
    } })).rejects.toThrow("not authorized")
    await managed.saveCapabilitiesLock({ ...lock, apps: [] })
    await expect(managed.checkImage(input.source)).rejects.toThrow("not authorized")
    await rm(fixture.root, { recursive: true, force: true })
  })

  test("approves an approved app and exposes the exact OCI digest", async () => {
    const fixture = await createIndex()
    const index = client(fixture)

    const apps = await Effect.runPromise(index.apps())
    expect(apps).toHaveLength(1)
    expect(apps[0]).toMatchObject({
      id: APP_ID,
      mcpName: MCP_NAME,
      version: VERSION,
      publisher: "Positronic Bean Labs",
      sourceClass: "official",
      repositoryDigest: REPO_DIGEST,
      platform: "linux/amd64",
      needsNetwork: true,
      writableData: true,
      requiredSecrets: ["API_KEY"],
      environmentVariables: [{ name: "API_KEY", required: true, secret: true }],
      mounts: [{ target: "/data", kind: "data", access: "read-write", required: true }],
      snapshotSha256: fixture.snapshotSha256,
    })
    expect(await Effect.runPromise(index.app(APP_ID))).toMatchObject({ id: APP_ID })
    expect(await failure(index.app("pblabs.absent"))).toMatchObject({ reason: "not-found" })
  })

  test("exposes the pinned snapshot for operator inspection", async () => {
    const fixture = await createIndex()
    const snapshot = await Effect.runPromise(client(fixture).snapshot())
    expect(snapshot).toMatchObject({ schemaVersion: "1.0", appSchema: { version: "0.2" } })
    expect(snapshot.entries).toHaveLength(1)
    expect(snapshot.entries[0]).toMatchObject({ id: APP_ID, manifest: "servers/example/pblabs.app.yaml" })
  })

  test("returns an empty app list for an index whose catalog has no entries", async () => {
    const fixture = await createIndex({ entries: [] })
    expect(await Effect.runPromise(client(fixture).apps())).toEqual([])
  })

  test("rejects a root that is absent, relative or not a directory", async () => {
    const missing = new PblabsIndex({ root: join(tmpdir(), "positronic-absent-index"), snapshotSha256: "a".repeat(64) })
    expect(await failure(missing.apps())).toMatchObject({ reason: "io" })

    const relative = new PblabsIndex({ root: "relative/index", snapshotSha256: "a".repeat(64) })
    expect(await failure(relative.apps())).toMatchObject({ reason: "invalid-manifest" })

    const fixture = await createIndex()
    const notADirectory = new PblabsIndex({ root: join(fixture.root, "public", "catalog.json"), snapshotSha256: "a".repeat(64) })
    expect(await failure(notADirectory.apps())).toMatchObject({ reason: "invalid-manifest" })
  })

  test("rejects a root that is a symlink", async () => {
    const fixture = await createIndex()
    const link = join(await mkdtemp(join(tmpdir(), "positronic-mcp-index-link-")), "index")
    await symlink(fixture.root, link)
    const index = new PblabsIndex({ root: link, snapshotSha256: fixture.snapshotSha256 })
    expect(await failure(index.apps())).toMatchObject({ reason: "invalid-manifest" })
  })

  test("rejects a missing or malformed snapshot pin", async () => {
    const fixture = await createIndex()
    const missing = new PblabsIndex({ root: fixture.root, snapshotSha256: "" })
    expect(await failure(missing.apps())).toMatchObject({ reason: "invalid-manifest" })

    const malformed = new PblabsIndex({ root: fixture.root, snapshotSha256: "NOT-A-SHA256" })
    expect(await failure(malformed.apps())).toMatchObject({ reason: "invalid-manifest" })
  })

  test("rejects a snapshot whose bytes differ from the pinned digest", async () => {
    const fixture = await createIndex()
    const index = new PblabsIndex({ root: fixture.root, snapshotSha256: "b".repeat(64) })
    expect(await failure(index.apps())).toMatchObject({ reason: "invalid-manifest" })
  })

  test("rejects a manifest, server.json or documentation whose bytes differ from the catalog hash", async () => {
    const manifest = await createIndex({
      mutate: async (root) => writeFile(join(root, "servers", "example", "pblabs.app.yaml"), "tampered\n"),
    })
    expect(await failure(client(manifest).apps())).toMatchObject({ reason: "invalid-manifest" })

    const server = await createIndex({
      mutate: async (root) => writeFile(join(root, "servers", "example", "server.json"), "{}\n"),
    })
    expect(await failure(client(server).apps())).toMatchObject({ reason: "invalid-manifest" })

    const documentation = await createIndex({
      mutate: async (root) => writeFile(join(root, "servers", "example", "README.md"), "tampered\n"),
    })
    expect(await failure(client(documentation).apps())).toMatchObject({ reason: "invalid-manifest" })
  })

  test("rejects a symlinked document inside the pinned index", async () => {
    const fixture = await createIndex({
      mutate: async (root) => {
        const target = join(root, "servers", "example", "server.json")
        const copy = join(root, "servers", "example", "server.real.json")
        await writeFile(copy, await readFile(target))
        await rm(target)
        await symlink(copy, target)
      },
    })
    expect(await failure(client(fixture).apps())).toMatchObject({ reason: "invalid-manifest" })
  })

  test("rejects a document path that escapes the pinned root", async () => {
    const outside = await mkdtemp(join(tmpdir(), "positronic-mcp-index-outside-"))
    await writeFile(join(outside, "manifest.yaml"), "escaped\n")
    const fixture = await createIndex({
      entries: [
        {
          id: APP_ID,
          source_class: "official",
          version: VERSION,
          server_json: "servers/example/server.json",
          server_json_sha256: "0".repeat(64),
          manifest: "../" + outside.split("/").at(-1) + "/manifest.yaml",
          manifest_sha256: "0".repeat(64),
          documentation: "servers/example/README.md",
          documentation_sha256: "0".repeat(64),
        },
      ],
    })
    expect(await failure(client(fixture).apps())).toMatchObject({ reason: "invalid-manifest" })
  })

  test("rejects an app that is not an approved release", async () => {
    const app = baseApp()
    app.review = { status: "manifest-approved" }
    const fixture = await createIndex({ app })
    expect(await failure(client(fixture).apps())).toMatchObject({ reason: "invalid-manifest" })
  })

  test("rejects an approved release that does not match the app version", async () => {
    const app = baseApp()
    app.review = { status: "approved", approved_release: "9.9.9" }
    const fixture = await createIndex({ app })
    expect(await failure(client(fixture).apps())).toMatchObject({ reason: "invalid-manifest" })
  })

  test("rejects an app that does not support positronic or linux/amd64", async () => {
    const unsupported = baseApp()
    unsupported.compatibility = { products: ["percival"], platforms: ["linux/amd64"] }
    expect(await failure(client(await createIndex({ app: unsupported })).apps())).toMatchObject({ reason: "invalid-manifest" })

    const noAmd64 = baseApp()
    noAmd64.compatibility = { products: ["positronic"], platforms: ["linux/arm64"] }
    expect(await failure(client(await createIndex({ app: noAmd64 })).apps())).toMatchObject({ reason: "invalid-manifest" })
  })

  test("rejects a server.json that does not declare exactly one OCI package", async () => {
    const twoPackages = baseServer()
    twoPackages.packages = [
      { registryType: "oci", identifier: REPO_DIGEST, transport: { type: "stdio" } },
      { registryType: "oci", identifier: REPO_DIGEST, transport: { type: "stdio" } },
    ]
    expect(await failure(client(await createIndex({ server: twoPackages })).apps())).toMatchObject({ reason: "invalid-manifest" })

    const npmPackage = baseServer()
    npmPackage.packages = [{ registryType: "npm", identifier: "@example/server", transport: { type: "stdio" } }]
    expect(await failure(client(await createIndex({ server: npmPackage })).apps())).toMatchObject({ reason: "invalid-manifest" })
  })

  test("rejects a package identifier that is not an exact repository digest", async () => {
    const tagged = baseServer()
    tagged.packages = [{ registryType: "oci", identifier: "docker.io/pblabs/example-mcp:1.2.3", transport: { type: "stdio" } }]
    expect(await failure(client(await createIndex({ server: tagged })).apps())).toMatchObject({ reason: "invalid-manifest" })
  })

  test("rejects a package transport other than stdio", async () => {
    const http = baseServer()
    http.packages = [
      {
        registryType: "oci",
        identifier: REPO_DIGEST,
        transport: { type: "streamable-http", url: "https://example.invalid/mcp" },
      },
    ]
    expect(await failure(client(await createIndex({ server: http })).apps())).toMatchObject({ reason: "invalid-manifest" })
  })

  test("rejects invalid environment variable declarations", async () => {
    const badName = baseServer()
    badName.packages[0].environmentVariables = [{ name: "1API_KEY", isRequired: true, isSecret: true }]
    expect(await failure(client(await createIndex({ server: badName })).apps())).toMatchObject({ reason: "invalid-manifest" })

    const duplicate = baseServer()
    duplicate.packages[0].environmentVariables = [
      { name: "API_KEY", isRequired: true, isSecret: true },
      { name: "API_KEY", isRequired: false, isSecret: false },
    ]
    expect(await failure(client(await createIndex({ server: duplicate })).apps())).toMatchObject({ reason: "invalid-manifest" })

    const badFlag = baseServer()
    badFlag.packages[0].environmentVariables = [{ name: "API_KEY", isRequired: "yes", isSecret: true }]
    expect(await failure(client(await createIndex({ server: badFlag })).apps())).toMatchObject({ reason: "invalid-manifest" })

    const badFormat = baseServer()
    badFormat.packages[0].environmentVariables = [{ name: "API_KEY", isRequired: true, isSecret: true, format: "secret" }]
    expect(await failure(client(await createIndex({ server: badFormat })).apps())).toMatchObject({ reason: "invalid-manifest" })

    const embedded = baseServer()
    embedded.packages[0].environmentVariables = [{ name: "API_KEY", isRequired: true, isSecret: true, value: "leaked" }]
    expect(await failure(client(await createIndex({ server: embedded })).apps())).toMatchObject({ reason: "invalid-manifest" })
  })

  test("treats absent environment flags as false", async () => {
    const app = baseApp()
    app.configuration = { required_secrets: [], writable_data: true }
    const server = baseServer()
    server.packages[0].environmentVariables = [{ name: "API_KEY" }]
    const fixture = await createIndex({ app, server })
    const apps = await Effect.runPromise(client(fixture).apps())
    expect(apps[0].environmentVariables).toEqual([{ name: "API_KEY", required: false, secret: false }])
  })

  test("requires exact equality between required secrets and declared secret inputs", async () => {
    const missing = baseApp()
    missing.configuration = { required_secrets: ["OTHER_KEY"], writable_data: true }
    expect(await failure(client(await createIndex({ app: missing })).apps())).toMatchObject({ reason: "invalid-manifest" })

    const notRequired = baseServer()
    notRequired.packages[0].environmentVariables = [{ name: "API_KEY", isRequired: false, isSecret: true }]
    expect(await failure(client(await createIndex({ server: notRequired })).apps())).toMatchObject({ reason: "invalid-manifest" })
  })

  test("approves metadata on indexVerify without acquiring any artifact", async () => {
    const fixture = await createIndex()
    const index = client(fixture)

    expect(await Effect.runPromise(index.verify(APP_ID, fixture.manifestSha256))).toMatchObject({ id: APP_ID })
    expect(await failure(index.verify(APP_ID, "b".repeat(64)))).toMatchObject({ reason: "invalid-manifest" })
    expect(await failure(index.verify(APP_ID, "not-a-sha256"))).toMatchObject({ reason: "invalid-manifest" })
    expect(await failure(index.verify("pblabs.absent", fixture.manifestSha256))).toMatchObject({ reason: "not-found" })
  })

  test("reads the root and the pin from the documented environment contract", () => {
    const options = optionsFromEnv({
      [INDEX_ROOT_ENV]: "/srv/pblabs/mcp-index",
      [INDEX_SHA256_ENV]: "c".repeat(64),
    } as NodeJS.ProcessEnv)
    expect(options).toEqual({ root: "/srv/pblabs/mcp-index", snapshotSha256: "c".repeat(64) })
    expect(optionsFromEnv({} as NodeJS.ProcessEnv)).toEqual({ root: "", snapshotSha256: "" })
  })
})

describe("MCP docker service", () => {
  test("exposes the pinned index through the service contract", async () => {
    const fixture = await createIndex()
    const root = await mkdtemp(join(tmpdir(), "positronic-mcp-service-"))
    const paths = Paths.resolvePositronicPaths({
      HOME: root,
      POSITRONIC_HOME: join(root, "home"),
      POSITRONIC_PROJECTS: join(root, "projects"),
    })
    const service = make(paths, { root: fixture.root, snapshotSha256: fixture.snapshotSha256 })

    expect(await Effect.runPromise(service.indexApps())).toHaveLength(1)
    expect(await Effect.runPromise(service.indexApp(APP_ID))).toMatchObject({ id: APP_ID })
    expect(await Effect.runPromise(service.indexVerify(APP_ID, fixture.manifestSha256))).toMatchObject({ id: APP_ID })
    expect(await Effect.runPromise(service.indexSnapshot())).toMatchObject({ schemaVersion: "1.0" })
  })
})

describe("R-06 architectural invariant", () => {
  test("the package never invokes the Docker MCP Catalog", async () => {
    const source = join(import.meta.dir, "..", "src")
    const files = await readdir(source)
    for (const name of files) {
      const content = await readFile(join(source, name), "utf8")
      expect(content).not.toContain('"mcp", "catalog"')
      expect(content).not.toContain('"mcp", "server"')
      expect(content).not.toContain('"mcp", "profile"')
    }
  })
})
