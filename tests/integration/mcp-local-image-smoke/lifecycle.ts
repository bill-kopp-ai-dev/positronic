import { readdir } from "node:fs/promises"
import { join } from "node:path"
import { homeIdentity } from "../../../packages/positronic-mcp-docker/src/execution"
import type { ManagedServers } from "../../../packages/positronic-mcp-docker/src/managed"

export async function assertFixtureClean(managed: ManagedServers, home: string) {
  await managed.recoverExecutions()
  const child = Bun.spawn(
    ["docker", "ps", "--all", "--quiet", "--filter", `label=io.positronic.home=${homeIdentity(home)}`],
    {
      stdout: "pipe",
      stderr: "ignore",
      timeout: 10_000,
    },
  )
  const [output, code] = await Promise.all([new Response(child.stdout).text(), child.exited])
  if (code !== 0 || output.trim())
    throw new Error("Fixture cleanup failed: owned containers remain or Engine unavailable")
  if ((await readdir(join(home, "mcp", "executions")).catch(() => [])).length)
    throw new Error("Fixture has pending execution records; retain HOME for diagnosis")
  return { containers: 0, pendingExecutions: 0 }
}
