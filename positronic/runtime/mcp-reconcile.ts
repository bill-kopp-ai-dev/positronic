// Compose companion: establish desired MCP contexts before any TUI/tool call.
import { join } from "node:path"
import { password } from "./common"

const root = process.env.POSITRONIC_HOME!
const endpoint = process.env.POSITRONIC_AGENT_URL ?? "http://agent:4096"
const reconnectAttempts = new Map<string, number>()
async function reconcile() {
  const registry = await Bun.file(join(root, "mcp/registry.json")).json() as {
    servers: { id: string; activated: boolean; scope: "global" | "local"; allowedProjects: { projectRoot: string }[] }[]
  }
  const token = (await Bun.file(join(root, "mcp/operator.token")).text()).trim()
  const headers = {
    Authorization: `Basic ${Buffer.from(`opencode:${password()}`).toString("base64")}`,
    "x-positronic-operator": token,
    "Content-Type": "application/json",
  }
  const contexts = [...new Set([root, ...registry.servers.filter((server) => server.activated && server.scope === "local").flatMap((server) => server.allowedProjects.map((project) => project.projectRoot))])]
  for (const directory of contexts) {
    const query = `?directory=${encodeURIComponent(directory)}`
    const response = await fetch(`${endpoint}/experimental/positronic/mcp/installed${query}`, { headers, signal: AbortSignal.timeout(120_000) })
    if (!response.ok) throw new Error("MCP observation unavailable")
    const observed = await response.json() as { runtime: Record<string, { status: string }> }
    const desired = registry.servers.filter((server) => server.activated && (server.scope === "global" || server.allowedProjects.some((project) => project.projectRoot === directory)))
    for (const server of desired) {
      const key = JSON.stringify([directory, server.id])
      if (observed.runtime[server.id]?.status === "ready") {
        reconnectAttempts.delete(key)
        continue
      }
      const attempts = reconnectAttempts.get(key) ?? 0
      if (attempts >= 3) continue
      reconnectAttempts.set(key, attempts + 1)
      const result = await fetch(`${endpoint}/experimental/positronic/mcp/managed/command${query}`, {
        method: "POST", headers, body: JSON.stringify({ action: "reconnect", id: server.id }), signal: AbortSignal.timeout(120_000),
      })
      if (!result.ok) throw new Error("MCP reconciliation failed")
    }
  }
}

for (;;) {
  await reconcile().catch(() => console.error("MCP availability: reconciliation incomplete; retrying"))
  await Bun.sleep(15_000)
}
