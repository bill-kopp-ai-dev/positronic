import { expect, test } from "bun:test"
import { generateKeyPairSync } from "node:crypto"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { connect } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DeploymentAuthorization } from "../src/deployment-authorization"
import { DeploymentTransport } from "../src/deployment-transport"
import { startExecutor } from "../src/executor"

test("deployment bridge requires scoped signatures and durably reconciles the same request", async () => {
  const directory = await mkdtemp(join(tmpdir(), "deployment-transport-"))
  const socket = join(directory, "executor.sock")
  const key = generateKeyPairSync("ed25519")
  const token = crypto.randomUUID()
  const tokenFile = join(directory, "token")
  await writeFile(tokenFile, token, { mode: 0o600 })
  let wakes = 0
  const executor = await startExecutor({
    socket, token, commands: [],
    paths: { home: join(directory, "home"), projects: directory, source: { home: "env", projects: "env" } },
    deployment: new DeploymentTransport.Service(join(directory, "private"), key.publicKey, async () => { wakes++ }),
  })
  const call = (operation: string, args: unknown[]) => new Promise<unknown>((resolve, reject) => {
    const client = connect(socket)
    const chunks: Buffer[] = []
    client.on("error", reject)
    client.on("connect", () => client.write(JSON.stringify({ version: 1, token, operation, args }) + "\n"))
    client.on("data", (chunk) => chunks.push(chunk))
    client.on("end", () => resolve(JSON.parse(Buffer.concat(chunks).toString())))
  })
  const digest = (value: string) => `sha256:${value.repeat(64)}`
  const request = {
    id: "request", sessionID: "session", target: "agent" as const,
    candidate: { imageId: digest("a"), buildRecord: digest("b"), version: "test" },
    previous: { release: digest("c"), config: digest("d") },
  }
  const context = { requestId: request.id, sessionID: request.sessionID, target: request.target }
  const submit = DeploymentAuthorization.issue(key.privateKey, "submit", request, context)
  const lookup = DeploymentAuthorization.issue(key.privateKey, "status", context, context)
  const reconcile = DeploymentAuthorization.issue(key.privateKey, "reconcile", context, context)
  try {
    expect(await call("deployment-submit", [request])).toEqual({ ok: false, code: "deployment-denied" })
    const script = `import { RuntimeClient } from ${JSON.stringify(join(import.meta.dir, "../src/runtime-client.ts"))};
      try { await RuntimeClient.deployment('submit', {}); } catch (error) { console.log(RuntimeClient.errorCode(error)); }`
    const client = Bun.spawn([process.execPath, "-e", script], { env: { ...process.env,
      POSITRONIC_MCP_EXECUTOR_SOCKET: socket, POSITRONIC_MCP_EXECUTOR_TOKEN_FILE: tokenFile }, stdout: "pipe", stderr: "pipe" })
    const [exit, output] = await Promise.all([client.exited, new Response(client.stdout).text()])
    expect(exit).toBe(0)
    expect(output.trim()).toBe("deployment-denied")
    expect(await call("deployment-switch", [submit])).toEqual({ ok: false, code: "deployment-invalid-request" })
    expect(await call("deployment-submit", [submit])).toMatchObject({ ok: true, value: { requestId: request.id, state: "awaiting-barrier" } })
    expect(await call("deployment-submit", [submit])).toMatchObject({ ok: true, value: { requestId: request.id } })
    expect(await call("deployment-status", [lookup])).toMatchObject({ ok: true, value: { requestId: request.id } })
    expect(await call("deployment-status", [reconcile])).toEqual({ ok: false, code: "deployment-denied" })
    const other = { ...context, sessionID: "other" }
    expect(await call("deployment-status", [DeploymentAuthorization.issue(key.privateKey, "status", other, other)])).toEqual({ ok: false, code: "deployment-denied" })
    expect(await call("deployment-reconcile", [reconcile])).toMatchObject({ ok: true, value: { requestId: request.id } })
    expect(wakes).toBe(3)
  } finally {
    await executor.close()
    await rm(directory, { recursive: true, force: true })
  }
})

test("a lost wake preserves the signed request and retry only signals the controller", async () => {
  const directory = await mkdtemp(join(tmpdir(), "deployment-transport-retry-"))
  try {
    const key = generateKeyPairSync("ed25519")
    let wakes = 0
    const service = new DeploymentTransport.Service(directory, key.publicKey, async () => {
      if (++wakes === 1) throw new Error("notification unavailable")
    })
    const request = {
      id: "request", sessionID: "session", target: "agent" as const,
      candidate: { imageId: `sha256:${"a".repeat(64)}`, buildRecord: `sha256:${"b".repeat(64)}`, version: "test" },
      previous: { release: `sha256:${"c".repeat(64)}`, config: `sha256:${"d".repeat(64)}` },
    }
    const context = { requestId: request.id, sessionID: request.sessionID, target: request.target }
    const submit = DeploymentAuthorization.issue(key.privateKey, "submit", request, context)
    await expect(service.execute("submit", submit)).rejects.toThrow("notification unavailable")
    const restarted = new DeploymentTransport.Service(directory, key.publicKey, async () => { wakes++ })
    expect(await restarted.execute("status", DeploymentAuthorization.issue(key.privateKey, "status", context, context))).toMatchObject({ state: "awaiting-barrier" })
    expect(await restarted.execute("submit", submit)).toMatchObject({ state: "awaiting-barrier" })
    expect(wakes).toBe(2)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
