// Private fixture control channel. Run from a package directory, never with an
// operator HOME. The Python driver owns the clients, manifest and finalizers.
import { Paths } from "../../../packages/positronic-projects/src/index"
import { ManagedServers } from "../../../packages/positronic-mcp-docker/src/managed"
import { Schema } from "../../../packages/positronic-mcp-docker/node_modules/effect/dist/index.js"
import { assertContextClean, contextInventory, disposeFixtureContext } from "./lifecycle"

const manifest = Schema.decodeUnknownSync(
  Schema.Struct({
    account: Schema.String,
    home: Schema.String,
    dockerContext: Schema.String,
    engine: Schema.String,
    image: Schema.String,
    endpoint: Schema.String,
    password: Schema.String,
    port: Schema.Number,
  }),
)(await Bun.file(process.argv[3]!).json())
const managed = new ManagedServers(
  Paths.resolvePositronicPaths({
    HOME: manifest.account,
    POSITRONIC_HOME: manifest.home,
    POSITRONIC_PROJECTS: manifest.account,
  }),
)
const docker = ["--context", manifest.dockerContext]

if (process.argv[2] === "setup") {
  await managed.authorizeLocalImage(manifest.image, 0)
  for (const index of [1, 2, 3, 4, 5, 6]) {
    const installed = await managed.install({
      id: `attach-fixture-${index}`,
      displayName: `Attach fixture ${index}`,
      description: "Issue 0016 synthetic MCP",
      version: "1",
      scope: "global",
      source: { type: "local-image", imageId: manifest.image },
    })
    await managed.saveConfig(
      installed.id,
      undefined,
      { network: "none", mounts: [], env: {}, allowedTools: ["ping"] },
      0,
    )
    await managed.activate(installed.id, true, installed.revision)
  }
  console.log(JSON.stringify({ installed: 6 }))
  process.exit(0)
}

if (process.argv[2] === "inventory") {
  console.log(JSON.stringify(await contextInventory(manifest.home, process.argv[4]!, docker, manifest.engine)))
  process.exit(0)
}

if (process.argv[2] === "clean") {
  console.log(JSON.stringify(await assertContextClean(manifest.home, process.argv[4]!, docker, manifest.engine, 500)))
  process.exit(0)
}

if (process.argv[2] === "dispose") {
  console.log(
    JSON.stringify(
      await disposeFixtureContext({
        endpoint: manifest.endpoint,
        headers: { Authorization: `Basic ${btoa(`opencode:${manifest.password}`)}` },
        home: manifest.home,
        directory: process.argv[4]!,
        docker,
        engine: manifest.engine,
      }),
    ),
  )
  process.exit(0)
}

if (process.argv[2] !== "serve") throw new Error("Unknown fixture action")

const { createInterface } = await import("node:readline")
const { Server } = await import("../../../packages/opencode/src/server/server")
const { AppRuntime } = await import("../../../packages/opencode/src/effect/app-runtime")
const { InstanceStore } = await import("../../../packages/opencode/src/project/instance-store")
const { MCP } = await import("../../../packages/opencode/src/mcp")

// Use the production web handler's memo map, shared with AppRuntime. A second
// Server.listen runtime would create another service graph solely for the
// private tool probe and invalidate the six-container assertion.
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: manifest.port,
  idleTimeout: 0,
  fetch: Server.Default().app.fetch,
})
const tools = await AppRuntime.runPromise(
  InstanceStore.Service.use((store) =>
    store.provide(
      { directory: manifest.home },
      MCP.Service.use((mcp) => mcp.tools()),
    ),
  ),
)
const tool = Object.values(tools)[0]
if (!tool) throw new Error("No persistent MCP tool")
console.log("@fixture " + JSON.stringify({ ready: true, port: server.port }))
for await (const command of createInterface({ input: process.stdin })) {
  if (command === "stop") break
  if (command !== "call") throw new Error("Unknown fixture control command")
  const result = await tool.client.callTool({ name: tool.def.name, arguments: {} })
  if (!JSON.stringify(result).includes("pong")) throw new Error("Persistent MCP call failed")
  console.log("@fixture " + JSON.stringify({ called: true }))
}
await server.stop(true)
// The driver has already disposed every instance and verified the Engine and
// execution store. End the fixture process, including its SSE response fibers.
process.exit(0)
