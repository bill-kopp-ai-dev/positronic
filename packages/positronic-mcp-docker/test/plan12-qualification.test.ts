import { expect, test } from "bun:test"
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

const socket = "unix:///var/run/docker.sock"

test("a disposable engine fixture shares one global container and keeps local executions apart", async () => {
  const run = crypto.randomUUID().slice(0, 12)
  const mark = `plan12-${run}`
  const root = await mkdtemp(join(tmpdir(), "positronic-plan12-stage5-"))
  const image = `positronic-plan12-stage5:${run}`
  const before = new Set(await ids(["--filter", "label=io.positronic.managed=mcp"]))
  await writeFile(join(root, "pause.c"), "#include <unistd.h>\nint main(void) { for (;;) pause(); }\n")
  await docker(["gcc", "-static", "-Os", "-o", join(root, "pause"), join(root, "pause.c")])
  await writeFile(join(root, "Dockerfile"), "FROM scratch\nCOPY pause /pause\nENTRYPOINT [\"/pause\"]\n")
  await docker(["docker", "build", "--quiet", "--tag", image, root])
  const home = join(root, "home")
  await mkdir(home, { mode: 0o700 })
  try {
    const child = Bun.spawn([process.execPath, join(import.meta.dir, "fixture/plan12-qualification-run.ts")], {
      stdout: "pipe",
      stderr: "pipe",
      env: {
        ...process.env,
        POSITRONIC_MCP_DOCKER_BACKEND: "direct",
        DOCKER_HOST: socket,
        DOCKER_CONTEXT: "",
        POSITRONIC_MCP_EXECUTOR_SOCKET: "",
        POSITRONIC_STAGE5_HOME: home,
        POSITRONIC_STAGE5_IMAGE: image,
        POSITRONIC_STAGE5_MARK: mark,
      },
    })
    const [stdout, stderr, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ])
    expect(code, stderr).toBe(0)
    const result = JSON.parse(stdout)
    expect(result.joined).toBe(true)
    expect(result.contexts).toBe(2)
    expect(result.kept).toBe(true)
    expect(result.removed).toBe(true)
    expect(result.localRuns[0]).not.toBe(result.localRuns[1])
    expect(result.localContainers[0]).not.toBe(result.localContainers[1])
    expect(result.localContexts).toEqual(result.expectedContexts)
    expect(await ids(["--filter", `label=io.positronic.fixture=${mark}`])).toEqual([])
    const after = await ids(["--filter", "label=io.positronic.managed=mcp"])
    for (const id of before) expect(after).toContain(id)
  } finally {
    const leftover = await ids(["--filter", `label=io.positronic.fixture=${mark}`])
    if (leftover.length) await docker(["docker", "--host", socket, "rm", "--force", ...leftover]).catch(() => {})
    await docker(["docker", "--host", socket, "rmi", "--force", image]).catch(() => {})
    await rm(root, { recursive: true, force: true })
  }
}, 120_000)

async function ids(filters: string[]) {
  const output = await docker(["docker", "--host", socket, "ps", "--all", "--no-trunc", "--quiet", ...filters])
  return output.trim().split("\n").filter(Boolean)
}

async function docker(command: string[]) {
  const child = Bun.spawn(command, { stdout: "pipe", stderr: "pipe" })
  const [stdout, stderr, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ])
  if (code !== 0) throw new Error(stderr.trim() || `${command[0]} failed`)
  return stdout
}
