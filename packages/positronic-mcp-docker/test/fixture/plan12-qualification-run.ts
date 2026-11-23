import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { Executions, homeIdentity } from "../../src/execution"

const home = process.env.POSITRONIC_STAGE5_HOME!
const image = process.env.POSITRONIC_STAGE5_IMAGE!
const mark = process.env.POSITRONIC_STAGE5_MARK!
const host = ["docker", "--host", process.env.DOCKER_HOST!]

const command = (server: string, config?: string) => [
  "docker", "run",
  "--label", "io.positronic.managed=mcp",
  "--label", "io.positronic.home=" + homeIdentity(home),
  "--label", `io.positronic.server=${server}`,
  "--label", "io.positronic.server-name=stage5",
  "--label", `io.positronic.fixture=${mark}`,
  ...(config ? ["--label", `io.positronic.config=${config}`] : []),
  image,
]

const executions = new Executions(home)
const globalCommand = command("fixture-global")
const first = await executions.acquire(globalCommand, "/fixture/home-client", { share: true })
const second = await executions.acquire(globalCommand, "/fixture/project-client", { share: true })
try {
  if (first.run !== second.run || first.container !== second.container || !second.joined) throw new Error("global acquire did not join")
  if (second.contexts.length !== 2) throw new Error("contexts missing")
  await first.close()
  const record = JSON.parse(await readFile(join(home, "mcp/executions", first.run, "owner.json"), "utf8"))
  const running = (await docker(["ps", "--no-trunc", "--quiet", "--filter", `label=io.positronic.fixture=${mark}`])).trim()
  if (record.state !== "acquired" || record.holders.length !== 1 || running !== first.container) throw new Error("shared container was not kept")
  await second.close()
  if (await Bun.file(join(home, "mcp/executions", first.run, "owner.json")).exists()) throw new Error("owner record remained")
  if ((await docker(["ps", "--all", "--quiet", "--filter", `label=io.positronic.fixture=${mark}`])).trim()) throw new Error("fixture container remained")

  const localA = await executions.acquire(command("fixture-local", "config-project-a"), "/fixture/project-a")
  const localB = await executions.acquire(command("fixture-local", "config-project-b"), "/fixture/project-b")
  try {
    if (localA.run === localB.run || localA.container === localB.container) throw new Error("local acquires joined")
    const records = await Promise.all([localA, localB].map(async (opened) => JSON.parse(await readFile(join(home, "mcp/executions", opened.run, "owner.json"), "utf8"))))
    console.log(JSON.stringify({
      joined: true,
      contexts: second.contexts.length,
      kept: true,
      removed: true,
      localRuns: [localA.run, localB.run],
      localContainers: [localA.container, localB.container],
      localContexts: records.map((item) => item.context),
      expectedContexts: [homeIdentity("/fixture/project-a"), homeIdentity("/fixture/project-b")],
    }))
  } finally {
    await localA.close()
    await localB.close()
  }
} catch (error) {
  await first.close().catch(() => {})
  await second.close().catch(() => {})
  throw error
}

async function docker(args: string[]) {
  const child = Bun.spawn([...host, ...args], { stdout: "pipe", stderr: "pipe" })
  const [stdout, stderr, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited])
  if (code !== 0) throw new Error(stderr.trim() || `docker ${args[0]} failed`)
  return stdout
}
