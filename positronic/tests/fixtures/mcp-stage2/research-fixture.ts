import { mkdir, chmod } from "node:fs/promises"
import { join } from "node:path"

export async function startResearchFixture(root: string, image: string) {
  await mkdir(join(root, "upstream"))
  await chmod(join(root, "upstream"), 0o777)
  const started = Bun.spawnSync(["docker", "run", "--rm", "-d", "--network", "bridge", "--read-only", "--cap-drop", "ALL",
    "--security-opt", "no-new-privileges", "--memory", "128m", "--pids-limit", "32", "--user", "10001:10001",
    "--label", "io.positronic.fixture=stage2-synthetic-upstream", "--mount", `type=bind,src=${join(root, "upstream")},dst=/state`,
    "--mount", `type=bind,src=${join(import.meta.dir, "research-upstream.py")},dst=/upstream.py,readonly`,
    "--entrypoint", "python", image, "/upstream.py"])
  if (started.exitCode !== 0) throw new Error("Cannot start synthetic upstream")
  const id = started.stdout.toString().trim()
  const state = { closed: false }
  const close = () => {
    if (state.closed) return
    const stopped = Bun.spawnSync(["docker", "stop", "--time", "1", id])
    if (stopped.exitCode !== 0) throw new Error("Synthetic upstream cleanup failed")
    state.closed = true
  }
  try {
    for (const attempt of Array.from({ length: 50 }, (_, index) => index)) {
      if (await Bun.file(join(root, "upstream", "ready")).exists()) break
      if (attempt === 49) throw new Error("Synthetic upstream did not become ready")
      await Bun.sleep(100)
    }
    const inspect = Bun.spawnSync(["docker", "inspect", id])
    if (inspect.exitCode !== 0) throw new Error("Cannot inspect synthetic upstream")
    const container = JSON.parse(inspect.stdout.toString())[0]
    if (container.Image !== image || container.Config.Labels["io.positronic.fixture"] !== "stage2-synthetic-upstream") throw new Error("Synthetic upstream identity mismatch")
    // Setup failures before the MCP harness enters its try/finally must also
    // release this separate, owned HTTP fixture.
    process.once("exit", close)
    return {
      baseURL: `http://${container.NetworkSettings.Networks.bridge.IPAddress}:8123`, close,
      calls: () => Bun.file(join(root, "upstream", "requests.json")).json() as Promise<{ method: string; path: string; elapsedMs: number }[]>,
    }
  } catch (cause) {
    close()
    throw cause
  }
}
