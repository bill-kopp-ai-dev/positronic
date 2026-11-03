import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { Client } from "../../../packages/opencode/node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js"
import { managedStdio } from "../../../packages/opencode/src/mcp/managed-stdio"
import { assertFixtureClean } from "./lifecycle"
import { Paths } from "../../../packages/positronic-projects/src/index"
import { ManagedServers } from "../../../packages/positronic-mcp-docker/src/managed"
import { homeIdentity } from "../../../packages/positronic-mcp-docker/src/execution"
import { make } from "../../../packages/positronic-mcp-docker/src/service"
import { Effect } from "../../../packages/opencode/node_modules/effect/dist/index.js"

async function docker(args: string[]): Promise<string> {
  const process = Bun.spawn(["docker", ...args], { stdout: "pipe", stderr: "pipe" })
  const [stdout, stderr, status] = await Promise.all([
    new Response(process.stdout).text(),
    new Response(process.stderr).text(),
    process.exited,
  ])
  if (status !== 0) throw new Error(stderr.trim() || `docker ${args[0]} failed`)
  return stdout.trim()
}

const directory = dirname(import.meta.path)
await docker(["build", "--pull=false", "-t", "positronic-mcp-local-smoke:latest", directory])
const imageId = await docker(["image", "inspect", "positronic-mcp-local-smoke:latest", "--format", "{{.Id}}"])
const root = await mkdtemp(join(tmpdir(), "positronic-mcp-local-smoke-"))
const home = join(root, "home")
const projects = [join(root, "Projects", "first"), join(root, "Projects", "second")]
for (const project of projects) {
  await mkdir(join(project, ".positronic"), { recursive: true })
  await writeFile(join(project, ".positronic", "project.json"), "{}")
}
const paths = Paths.resolvePositronicPaths({ HOME: root, POSITRONIC_HOME: home, POSITRONIC_PROJECTS: root })
const managed = new ManagedServers(paths)
await managed.authorizeLocalImage(imageId, 0)
const installed = await managed.install({
  id: "local_smoke",
  displayName: "Local smoke",
  description: "",
  version: "1",
  scope: "local",
  source: { type: "local-image", imageId },
})
if (installed.activated || Object.keys(await managed.effective(projects[0]!)).length)
  throw new Error("new installation was available before activation")
const preview = await managed.previewTransition({
  id: installed.id,
  targetScope: "local",
  expectedServerRevision: installed.revision,
  projects: [{ projectKey: Paths.projectKeyForPath(projects[0]!), projectRoot: projects[0]! }],
  activateWhenReady: false,
  saveDisabledDraft: true,
})
if (preview.blockers.length) throw new Error(preview.blockers.join("; "))
const allowed = (await managed.applyTransition(preview.proposal, preview.previewToken, crypto.randomUUID())).server
await managed.saveConfig(installed.id, projects[0], { network: "none", mounts: [], allowedTools: ["ping"],
  resources: { memoryMiB: 64, cpus: 0.5, cpuShares: 256, pidsLimit: 64, readOnly: true } }, 0)
await managed.activate(installed.id, true, allowed.revision)
if (Object.keys(await managed.effective(projects[1]!)).length)
  throw new Error("local server leaked into unassigned project")
const command = (await Effect.runPromise(make(paths).activeConfigs(projects[0]!))).local_smoke?.command
if (!command || !command.includes("--pull=never") || command.at(-1) !== imageId)
  throw new Error("local image command is not pinned")
const client = new Client({ name: "positronic-smoke", version: "1" })
const transport = managedStdio({ command: command[0]!, args: [...command.slice(1)] }, managed)
try {
  await client.connect(transport)
  const listed = await client.listTools()
  if (listed.tools.map((tool) => tool.name).join(",") !== "ping") throw new Error("tool discovery failed")
  await managed.authorize(projects[0]!, installed.id, "ping")
  const result = await client.callTool({ name: "ping", arguments: {} })
  if (result.content[0]?.type !== "text" || result.content[0].text !== "pong") throw new Error("tool call failed")
  const container = await docker(["ps", "-q", "--filter", `label=io.positronic.home=${homeIdentity(home)}`])
  if (!container || container.includes("\n")) throw new Error("fixture must own exactly one container")
  const effective = JSON.parse(await docker(["inspect", "--format", "{{json .HostConfig}}", container]))
  if (effective.Memory !== 64 * 1024 * 1024 || effective.MemorySwap !== effective.Memory ||
    effective.NanoCpus !== 500_000_000 || effective.CpuShares !== 256 || effective.PidsLimit !== 64 ||
    !effective.ReadonlyRootfs || !effective.Init || !effective.CapDrop.includes("ALL") ||
    !effective.SecurityOpt.includes("no-new-privileges:true") || effective.NetworkMode !== "none") {
    throw new Error("effective container resource/hardening profile differs")
  }
  await managed.revokeLocalImage(imageId, 1)
  const denied = await managed.authorize(projects[0]!, installed.id, "ping").then(() => false, () => true)
  if (!denied || Object.keys(await managed.effective(projects[0]!)).length) throw new Error("image revocation did not block connected server")
  await managed.authorizeLocalImage(imageId, 2)
  await managed.authorize(projects[0]!, installed.id, "ping")
  const current = await managed.inspect(installed.id)
  await managed.activate(installed.id, false, current.revision)
  try {
    await managed.authorize(projects[0]!, installed.id, "ping")
    throw new Error("deactivation did not revoke a connected client")
  } catch (cause) {
    if (cause instanceof Error && cause.message === "deactivation did not revoke a connected client") throw cause
  }
  console.log(
    JSON.stringify({ imageId, initialized: true, tools: ["ping"], result: "pong", deniedAfterDeactivation: true,
      deniedAfterImageRevocation: true, memoryMiB: 64, cpus: 0.5, cpuShares: 256, pidsLimit: 64, readOnly: true }),
  )
} finally {
  await client.close().finally(() => transport.close())
  const current = await managed.inspect(installed.id)
  await managed.delete(installed.id, current.revision, installed.id)
  console.log(JSON.stringify({ cleanup: await assertFixtureClean(managed, home) }))
}
