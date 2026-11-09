import { expect, test } from "bun:test"
import { Effect, Schema } from "effect"
import { generateKeyPairSync } from "node:crypto"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { startExecutor } from "@positronic/mcp-docker/executor"
import { RuntimePolicySchema } from "@positronic/mcp-docker/runtime-policy-schema"
import { RuntimePolicyAuthorization } from "@positronic/mcp-docker/runtime-policy-authorization"
import { RuntimeClient } from "@positronic/mcp-docker/runtime-client"
import { MaintenanceJobs } from "@positronic/mcp-docker/maintenance"
import { RuntimeAccess } from "../src/positronic/runtime/access"
import { RuntimeContracts } from "../src/positronic/runtime/contracts"
import { ScheduleAuthorization } from "../src/schedule/authorization-context"

test("native policy calls authorize durable scoped payloads, share CLI envelopes and recover lost responses", async () => {
  const directory = await mkdtemp(join(tmpdir(), "native-runtime-policy-"))
  const home = join(directory, "home")
  await mkdir(home)
  const file = join(directory, "maintenance.json")
  const policy: MaintenanceJobs.Policy = {
    stateDirectory: join(directory, "jobs"),
    recipes: [
      {
        project: "notes",
        id: "canonical",
        hostRoot: join(directory, "source"),
        agentRoot: "/workspace/notes",
        dockerfile: "Dockerfile",
        platform: "linux/amd64",
        network: "none",
        timeoutMs: 1000,
        maxFiles: 100,
        maxBytes: 100000,
        rejectSeverities: ["HIGH"],
        buildArgs: {},
      },
    ],
  }
  await writeFile(file, JSON.stringify(policy), { mode: 0o600 })
  const keys = generateKeyPairSync("ed25519")
  const socket = join(directory, "executor.sock")
  const tokenFile = join(directory, "token")
  const token = crypto.randomUUID()
  await writeFile(tokenFile, token, { mode: 0o600 })
  const executor = await startExecutor({
    socket,
    token,
    commands: [],
    paths: { home, projects: directory, source: { home: "env", projects: "env" } },
    maintenance: policy,
    maintenanceRefresh: () => MaintenanceJobs.loadPolicy(file, home),
    policyAdministration: { directory: join(directory, "admin"), publicKey: keys.publicKey, maintenanceFile: file },
  })
  const oldSocket = process.env.POSITRONIC_MCP_EXECUTOR_SOCKET
  const oldToken = process.env.POSITRONIC_MCP_EXECUTOR_TOKEN_FILE
  process.env.POSITRONIC_MCP_EXECUTOR_SOCKET = socket
  process.env.POSITRONIC_MCP_EXECUTOR_TOKEN_FILE = tokenFile
  const decisions: { permission: string; pattern: string; projectPath?: string }[] = []
  const asks: string[] = []
  const runtime = RuntimeAccess.make(
    (input) =>
      Effect.sync(() => {
        decisions.push(input)
        return { action: "allow", scope: "session", trust: "full" } as const
      }),
    (project) => Effect.succeed(project === "notes" ? join(directory, "source") : undefined),
    (action, input, context) => RuntimePolicyAuthorization.issue(keys.privateKey, action, input, context),
  )
  const calls: RuntimeContracts.Call[] = []
  const actor: RuntimeAccess.Actor = {
    sessionID: "ses_policy",
    directory: home,
    rules: [],
    calls,
    ask: (permission) =>
      Effect.sync(() => {
        asks.push(permission)
      }),
  }
  const selection = {
    version: 1 as const,
    family: "maintenance" as const,
    scope: "project" as const,
    project: "notes",
    target: "canonical",
  }
  const run = (name: RuntimeContracts.Name, input: unknown) => Effect.runPromise(runtime.execute(name, input, actor))
  const admit = (input: unknown) => {
    const call = {
      messageID: `msg_${calls.length}`,
      callID: `call_${calls.length}`,
      name: "runtime_policy_update",
      input,
      completed: false,
    }
    calls.push(call)
    actor.messageID = call.messageID
    actor.callID = call.callID
    return RuntimeContracts.requestId(actor.sessionID, call)
  }
  await (async () => {
    const before = Schema.decodeUnknownSync(RuntimePolicySchema.View)(await run("runtime_policy_get", selection))
    const input = { ...selection, expectedRevision: before.persistedRevision, set: { network: "default" }, reset: [] }
    await expect(run("runtime_policy_update", input)).rejects.toMatchObject({ code: "durable-call-required" })
    const requestId = admit(input)
    expect(await run("runtime_policy_update", input)).toMatchObject({ requestId, result: { state: "applied" } })
    expect(decisions.at(-1)).toMatchObject({
      permission: "runtime_policy_update",
      pattern: "notes/maintenance/canonical",
      projectPath: join(directory, "source"),
    })
    expect(asks.filter((permission) => permission === "runtime_policy_update")).toHaveLength(2)
    // Simulate losing the first response: the durable call remains running.
    expect(await run("runtime_policy_operation", { requestId })).toMatchObject({
      requestId,
      resubmitted: false,
      result: { state: "applied" },
    })
    const discovered = await Effect.runPromise(runtime.capabilities(actor, true))
    expect(discovered.requests.some((entry) => entry.requestId === requestId)).toBe(true)
    const current = Schema.decodeUnknownSync(RuntimePolicySchema.View)(await run("runtime_policy_get", selection))
    expect(current.values.network).toBe("default")
    calls[0].completed = true
    const cliInput = {
      ...input,
      expectedRevision: current.persistedRevision,
      set: { network: "none" },
      delivery: "cli",
    }
    const cliId = admit(cliInput)
    const prepared = (await run("runtime_policy_update", cliInput)) as {
      envelope: typeof RuntimePolicySchema.Envelope.Type
      submitted: boolean
    }
    expect(prepared.submitted).toBe(false)
    const cli = await RuntimeClient.call("policy-update", [prepared.envelope], RuntimePolicySchema.Receipt)
    expect(cli).toMatchObject({ requestId: cliId, state: "applied" })
    const bytes = await readFile(file)
    expect(await RuntimeClient.call("policy-update", [prepared.envelope], RuntimePolicySchema.Receipt)).toEqual(cli)
    expect(await readFile(file)).toEqual(bytes)
    const forged = { ...prepared.envelope, input: { ...(prepared.envelope.input as object), scope: "defaults" } }
    await expect(RuntimeClient.call("policy-update", [forged], RuntimePolicySchema.Receipt)).rejects.toThrow(
      "policy-denied",
    )
    await expect(
      Effect.runPromise(
        runtime.execute("runtime_policy_operation", { requestId }, { ...actor, sessionID: "ses_other", calls: [] }),
      ),
    ).rejects.toMatchObject({ code: "request-not-found" })
    const denied = RuntimeAccess.make(
      () => Effect.succeed({ action: "deny", scope: "session", trust: "full" }),
      () => Effect.succeed(home),
    )
    await expect(Effect.runPromise(denied.execute("runtime_policy_get", selection, actor))).rejects.toMatchObject({
      code: "permission-denied",
    })
    const missing = RuntimeAccess.make(
      () => Effect.succeed({ action: "allow", scope: "session", trust: "full" }),
      () => Effect.succeed(home),
    )
    await expect(Effect.runPromise(missing.execute("runtime_policy_get", selection, actor))).rejects.toMatchObject({
      code: "policy-unavailable",
    })
    // Global configuration evaluates global policy rather than inheriting a project's path.
    await expect(
      run("runtime_policy_get", { version: 1, family: "maintenance", scope: "defaults" }),
    ).resolves.toMatchObject({ selection: { scope: "defaults" } })
    expect(decisions.at(-1)?.projectPath).toBeUndefined()
    const namedDefaults = RuntimeAccess.make(
      (input) =>
        Effect.sync(() => {
          decisions.push(input)
          return { action: "allow", scope: "session", trust: "full" } as const
        }),
      () => Effect.succeed("/project-named-defaults"),
    )
    await expect(
      Effect.runPromise(namedDefaults.execute("runtime_policy_get", { ...selection, project: "defaults" }, actor)),
    ).rejects.toMatchObject({ code: "policy-unavailable" })
    expect(decisions.at(-1)?.projectPath).toBe("/project-named-defaults")
    const state = { hadAuthorizedTool: false, blocked: undefined }
    const scheduled = RuntimeAccess.make(
      () => Effect.succeed({ action: "ask", scope: "schedule", trust: "full" }),
      () => Effect.succeed(home),
    )
    const deniedSchedule = scheduled
      .execute("runtime_policy_get", selection, actor)
      .pipe(Effect.provideService(ScheduleAuthorization, { scheduleID: "schedule", runID: "run", grants: [], state }))
    await expect(Effect.runPromise(deniedSchedule)).rejects.toMatchObject({ code: "permission-denied" })
  })().finally(async () => {
    if (oldSocket === undefined) delete process.env.POSITRONIC_MCP_EXECUTOR_SOCKET
    else process.env.POSITRONIC_MCP_EXECUTOR_SOCKET = oldSocket
    if (oldToken === undefined) delete process.env.POSITRONIC_MCP_EXECUTOR_TOKEN_FILE
    else process.env.POSITRONIC_MCP_EXECUTOR_TOKEN_FILE = oldToken
    await executor.close()
    await rm(directory, { recursive: true, force: true })
  })
}, 30000)

test("policy capacity before admission can be corrected without hiding admitted VCS dry-runs", () => {
  const error = JSON.stringify({ code: "capacity" })
  expect(RuntimeContracts.safeFailure(error, "runtime_policy_update")).toBe(true)
  expect(RuntimeContracts.safeFailure(error, "vcs_publish")).toBe(false)
  expect(RuntimeContracts.safeFailure(error)).toBe(false)
  expect(RuntimeContracts.safeFailure(JSON.stringify({ code: "policy-denied", admitted: true }), "vcs_publish")).toBe(
    false,
  )
})
