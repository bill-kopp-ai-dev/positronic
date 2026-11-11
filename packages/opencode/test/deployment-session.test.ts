import { expect, test } from "bun:test"
import { Effect } from "effect"
import { generateKeyPairSync } from "node:crypto"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { startExecutor } from "@positronic/mcp-docker/executor"
import { DeploymentTransport } from "@positronic/mcp-docker/deployment-transport"
import { DeploymentAuthorization } from "@positronic/mcp-docker/deployment-authorization"
import { RuntimeAccess } from "../src/positronic/runtime/access"
import { RuntimeContracts } from "../src/positronic/runtime/contracts"

test("deployment session authorizes the persisted call and binds its session to the signed request", async () => {
  const root = await mkdtemp(join(tmpdir(), "positronic-deployment-session-"))
  const socket = join(root, "executor.sock")
  const token = crypto.randomUUID()
  const tokenFile = join(root, "token")
  await writeFile(tokenFile, token, { mode: 0o600 })
  const keys = generateKeyPairSync("ed25519")
  const executor = await startExecutor({ socket, token, commands: [],
    paths: { home: root, projects: root, source: { home: "env", projects: "env" } },
    deployment: new DeploymentTransport.Service(join(root, "ledger"), keys.publicKey, async () => {}) })
  const oldSocket = process.env.POSITRONIC_MCP_EXECUTOR_SOCKET
  const oldToken = process.env.POSITRONIC_MCP_EXECUTOR_TOKEN_FILE
  process.env.POSITRONIC_MCP_EXECUTOR_SOCKET = socket
  process.env.POSITRONIC_MCP_EXECUTOR_TOKEN_FILE = tokenFile
  const input = { target: "agent" as const, candidate: { imageId: `sha256:${"a".repeat(64)}`, buildRecord: `sha256:${"b".repeat(64)}`, version: "test" },
    previous: { release: `sha256:${"c".repeat(64)}`, config: `sha256:${"d".repeat(64)}` } }
  const call = { name: "deployment_submit", messageID: "message", callID: "call", input, completed: false }
  const actor: RuntimeAccess.Actor = { sessionID: "session", directory: root, rules: [], calls: [call], messageID: call.messageID, callID: call.callID }
  const runtime = RuntimeAccess.make(() => Effect.succeed({ action: "allow", scope: "session", trust: "full" }),
    () => Effect.succeed(root), undefined, (action, payload, context) => DeploymentAuthorization.issue(keys.privateKey, action, payload, context))
  try {
    const requestId = RuntimeContracts.requestId(actor.sessionID, call)
    expect(await Effect.runPromise(runtime.deploymentSubmit(actor, input))).toMatchObject({ requestId, state: "awaiting-barrier", request: { sessionID: actor.sessionID } })
    expect(await Effect.runPromise(runtime.deploymentStatus(actor, requestId, "status"))).toMatchObject({ requestId, state: "awaiting-barrier" })
    await expect(Effect.runPromise(runtime.deploymentStatus({ ...actor, sessionID: "other" }, requestId, "status"))).rejects.toMatchObject({ code: "request-not-found" })
    await expect(Effect.runPromise(runtime.deploymentSubmit({ ...actor, calls: [] }, input))).rejects.toMatchObject({ code: "durable-call-required" })
    await expect(Effect.runPromise(runtime.deploymentSubmit(actor, { ...input, target: "executor" }))).rejects.toMatchObject({ code: "request-conflict" })
    const denied = RuntimeAccess.make(() => Effect.succeed({ action: "deny", scope: "session", trust: "full" }), () => Effect.succeed(root), undefined,
      (action, payload, context) => DeploymentAuthorization.issue(keys.privateKey, action, payload, context))
    await expect(Effect.runPromise(denied.deploymentSubmit(actor, input))).rejects.toMatchObject({ code: "permission-denied" })
  } finally {
    if (oldSocket === undefined) delete process.env.POSITRONIC_MCP_EXECUTOR_SOCKET
    else process.env.POSITRONIC_MCP_EXECUTOR_SOCKET = oldSocket
    if (oldToken === undefined) delete process.env.POSITRONIC_MCP_EXECUTOR_TOKEN_FILE
    else process.env.POSITRONIC_MCP_EXECUTOR_TOKEN_FILE = oldToken
    await executor.close()
    await rm(root, { recursive: true, force: true })
  }
})
