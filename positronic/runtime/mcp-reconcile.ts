// Establish desired MCP Locations through the same operator commands as the TUI.
import { join } from "node:path"
import { randomBytes } from "node:crypto"
import { lstat, writeFile } from "node:fs/promises"
import { password, secret } from "./common"

const root = process.env.POSITRONIC_HOME!
const endpoint = process.env.POSITRONIC_AGENT_URL ?? "http://agent:4096"
const mode = process.env.POSITRONIC_MCP_RECONCILE_MODE ?? "continuous"
const bootDeadline = performance.now() + 40_000
const reconnectAttempts = new Map<string, number>()
type Server = { id: string; activated: boolean; scope: "global" | "local"; allowedProjects: { projectRoot: string }[] }

function signal() {
  return AbortSignal.timeout(mode === "boot" ? Math.max(1, Math.floor(bootDeadline - performance.now())) : 120_000)
}

async function reconcile() {
  const file = Bun.file(join(root, "mcp/registry.json"))
  const registry = await file.exists() ? await file.json() as { servers: Server[] } : { servers: [] }
  const active = registry.servers.filter((server) => server.activated)
  if (!active.length) return { status: "not-configured", contexts: [] }
  const credential = join(root, "mcp/operator.token")
  if (mode === "boot" && !(await Bun.file(credential).exists())) {
    await writeFile(credential, randomBytes(32).toString("hex") + "\n", { mode: 0o600, flag: "wx" })
      .catch((cause: NodeJS.ErrnoException) => {
        if (cause.code !== "EEXIST") throw cause
      })
  }
  const info = mode === "observe" ? undefined : await lstat(credential)
  if (info && (!info.isFile() || info.uid !== process.getuid?.() || (info.mode & 0o077) !== 0))
    throw new Error("Invalid MCP operator credential")
  const token = info ? secret("POSITRONIC_MCP_OPERATOR_TOKEN", credential) : undefined
  if (info && !/^[a-f0-9]{64}$/.test(token ?? "")) throw new Error("Invalid MCP operator credential")
  const headers = {
    Authorization: `Basic ${Buffer.from(`${process.env.OPENCODE_SERVER_USERNAME ?? "opencode"}:${password()}`).toString("base64")}`,
    ...(token ? { "x-positronic-operator": token } : {}),
    "Content-Type": "application/json",
  }
  const contexts = []
  const directories = new Set([root, ...active.filter((server) => server.scope === "local").flatMap((server) => server.allowedProjects.map((project) => project.projectRoot))])
  for (const directory of directories) {
    const query = `?directory=${encodeURIComponent(directory)}`
    const desired = active.filter((server) => server.scope === "global" ||
      server.allowedProjects.some((project) => project.projectRoot === directory))
    const response = await fetch(`${endpoint}/experimental/positronic/mcp/installed${query}`, { headers, signal: signal() })
    if (!response.ok) throw new Error("MCP observation unavailable")
    const observed = await response.json() as { runtime: Record<string, { status: string }> }
    const servers = []
    for (const server of desired) {
      const key = JSON.stringify([directory, server.id])
      const status = observed.runtime[server.id]?.status ?? "not-ready"
      servers.push({ id: server.id, status })
      if (status === "ready") reconnectAttempts.delete(key)
      const attempts = reconnectAttempts.get(key) ?? 0
      if (status === "ready" || mode === "observe" || attempts >= 3) continue
      reconnectAttempts.set(key, attempts + 1)
      await fetch(`${endpoint}/experimental/positronic/mcp/managed/command${query}`, {
        method: "POST", headers, body: JSON.stringify({ action: "reconnect", id: server.id }), signal: signal(),
      }).catch(() => undefined)
    }
    contexts.push({ directory, servers })
  }
  return { status: contexts.every((context) => context.servers.every((server) => server.status === "ready")) ? "ready" : "degraded", contexts }
}

for (let cycle = 0;; cycle++) {
  const result = await reconcile().catch(() => ({ status: "observation-unavailable" }))
  if (mode === "observe" || (mode === "boot" && (result.status === "ready" || result.status === "not-configured" ||
      cycle >= 3 || performance.now() + 1000 >= bootDeadline))) {
    console.log(JSON.stringify(result))
    break
  }
  if (mode === "continuous" && result.status === "observation-unavailable")
    console.error("MCP availability: observation unavailable; retrying")
  await Bun.sleep(mode === "boot" ? 1000 : 15_000)
}
