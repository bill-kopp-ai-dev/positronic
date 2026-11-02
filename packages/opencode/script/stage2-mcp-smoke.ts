import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { LoggingMessageNotificationSchema } from "@modelcontextprotocol/sdk/types.js"
import { Paths } from "@positronic/projects"
import { homeIdentity } from "@positronic/mcp-docker/execution"
import { ManagedServers } from "@positronic/mcp-docker/managed"
import { ManagedStdioTransport } from "@/mcp/managed-stdio"
import { McpCatalog } from "@/mcp/catalog"

// Build an offline synthetic fixture on a pinned, already-local base. The test uses
// its own HOME and registry; no production MCPs or credentials are used.
const root = await mkdtemp(join(tmpdir(), "positronic-stage2-mcp-"))
const reference = "oven/bun@sha256:621f249399228db47cf34611ee662585e77e015250ed29d5d0932b2d3282f0b0"
const manager = new ManagedServers(Paths.resolvePositronicPaths({ HOME: root, POSITRONIC_HOME: join(root, "home") }))
const built = await Bun.build({ entrypoints: ["test/fixture/mcp-cancellation.ts"], target: "bun", outdir: root })
if (!built.success) throw new Error("MCP fixture bundle failed")
await Bun.write(join(root, "Dockerfile"), `FROM oven/bun:1.3.14-slim@sha256:621f249399228db47cf34611ee662585e77e015250ed29d5d0932b2d3282f0b0
COPY mcp-cancellation.js /fixture/server.js
ENTRYPOINT ["/usr/local/bin/bun", "/fixture/server.js"]
`)
const build = Bun.spawn(["docker", "build", "--network=none", "--pull=false", "--quiet", root], { stdout: "pipe", stderr: "pipe" })
const imageId = (await new Response(build.stdout).text()).trim()
if (await build.exited !== 0 || !/^sha256:[a-f0-9]{64}$/.test(imageId)) throw new Error(await new Response(build.stderr).text())
const server = await manager.install({ id: "stage2-fixture", displayName: "Stage-2 fixture", description: "synthetic", version: "1",
  scope: "global", source: { type: "local-image", imageId } })
const profile = await manager.saveConfig(server.id, undefined, { network: "none", mounts: [], allowedTools: ["slow", "fast"] }, 0)
await manager.activate(server.id, true, server.revision)
const command = manager.command(server, profile)
const transport = new ManagedStdioTransport({ command: command[0]!, args: command.slice(1), cwd: root }, manager)
const client = new Client({ name: "stage2", version: "1" })
const started = Promise.withResolvers<void>()
const cancelled = Promise.withResolvers<void>()
client.setNotificationHandler(LoggingMessageNotificationSchema, (message) => {
  if (message.params.data === "started") started.resolve()
  if (message.params.data === "cancelled") cancelled.resolve()
})
try {
  await client.connect(transport)
  transport.initialized()
  await transport.ready()
  const before = await client.callTool({ name: "fast" })
  const controller = new AbortController()
  const call = McpCatalog.callTool({ name: "slow", inputSchema: { type: "object" } }, client, {}, controller.signal,
    { idleMs: 10_000, totalMs: 20_000 }, (result) => manager.recordCallResult(root, server.id, "slow", result))
  await started.promise
  controller.abort()
  const result = await call.then(() => "unexpected-success", () => "uncertain")
  if (result !== "uncertain") throw new Error("Cancellation unexpectedly succeeded")
  await cancelled.promise
  if (JSON.stringify(await client.callTool({ name: "fast" })) !== JSON.stringify(before)) throw new Error("MCP process changed after cancellation")
  const list = Bun.spawn(["docker", "ps", "--filter", `label=io.positronic.home=${homeIdentity(join(root, "home"))}`, "--format", "{{.ID}}"], { stdout: "pipe", stderr: "ignore" })
  const cid = (await new Response(list.stdout).text()).trim()
  if (await list.exited !== 0 || !cid) throw new Error("Fixture container identity missing")
  const inspect = Bun.spawn(["docker", "inspect", "--format", "{{json .HostConfig}}", cid], { stdout: "pipe", stderr: "ignore" })
  const config = JSON.parse(await new Response(inspect.stdout).text())
  if (await inspect.exited !== 0 || !config.CapDrop?.includes("ALL") ||
    !config.SecurityOpt?.includes("no-new-privileges:true") || config.NetworkMode !== "none" || !config.Init) {
    throw new Error("Effective Docker hardening differs from the managed command")
  }
  console.log(JSON.stringify({ fixtureHome: join(root, "home"), fixtureBase: reference, imageId,
    handshake: true, cooperativeCancellation: true, connectionReused: true,
    capDrop: config.CapDrop, securityOpt: config.SecurityOpt, network: config.NetworkMode, init: config.Init }))
} finally {
  await client.close()
  await transport.close()
  const recovery = await manager.recoverExecutions()
  console.log(JSON.stringify({ recovery }))
  if (recovery.length) throw new Error("Fixture ownership records remain; preserve HOME for recovery")
  const remove = Bun.spawn(["docker", "image", "rm", "--no-prune", imageId], { stdout: "ignore", stderr: "ignore" })
  if (await remove.exited !== 0) throw new Error("Fixture image remains")
  await rm(root, { recursive: true, force: true })
}
