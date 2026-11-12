import { expect, test } from "bun:test"
import { Effect, Schema } from "effect"
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { startExecutor } from "@positronic/mcp-docker/executor"
import { MaintenanceJobs } from "@positronic/mcp-docker/maintenance"
import { Policy } from "@positronic/policy-hierarchy"
import { RuntimeAccess } from "../src/positronic/runtime/access"
import { RuntimeContracts } from "../src/positronic/runtime/contracts"
import { ScheduleAuthorization } from "../src/schedule/authorization-context"

test("Docker discovery reports direct endpoint configuration without probing Engine or plugins", () => {
  expect(RuntimeAccess.dockerCapabilities({}, true)).toMatchObject({
    state: "unconfigured",
    client: "present",
    engine: "not-probed",
    buildx: "not-probed",
    compose: "not-probed",
  })
  expect(RuntimeAccess.dockerCapabilities({ DOCKER_HOST: "unix:///var/run/docker.sock" }, true)).toMatchObject({
    state: "configured",
    endpoint: "unix-socket",
  })
  for (const environment of [
    { DOCKER_HOST: "tcp://remote:2375" },
    { DOCKER_HOST: "unix://relative.sock" },
    { DOCKER_HOST: "unix:///var/run/docker.sock", DOCKER_CONTEXT: "other" },
    { DOCKER_HOST: "unix:///var/run/docker.sock", DOCKER_TLS_VERIFY: "1" },
  ]) {
    expect(RuntimeAccess.dockerCapabilities(environment, true).state).toBe("conflict")
  }
})

async function git(directory: string, ...args: string[]) {
  const child = Bun.spawn(["git", "-C", directory, ...args], {
    env: {
      PATH: process.env.PATH,
      HOME: directory,
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_AUTHOR_NAME: "fixture",
      GIT_AUTHOR_EMAIL: "fixture@example.invalid",
      GIT_COMMITTER_NAME: "fixture",
      GIT_COMMITTER_EMAIL: "fixture@example.invalid",
    },
    stdout: "pipe",
    stderr: "pipe",
  })
  const [out, err, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ])
  if (code) throw new Error(err)
  return out.trim()
}

test("native runtime facade uses real authenticated executor, Git CAS, durable recovery and existing image jobs", async () => {
  const directory = await mkdtemp(join(tmpdir(), "positronic-native-runtime-"))
  const home = join(directory, "home"),
    source = join(directory, "source"),
    remote = join(directory, "remote.git")
  await Promise.all([mkdir(home), mkdir(source)])
  await git(source, "init", "-q", "-b", "main")
  await git(source, "commit", "--allow-empty", "-qm", "base")
  const base = await git(source, "rev-parse", "HEAD")
  await git(directory, "clone", "-q", "--bare", source, remote)
  await git(source, "commit", "--allow-empty", "-qm", "target")
  const target = await git(source, "rev-parse", "HEAD")
  const socket = join(directory, "executor.sock"),
    token = "fixture-secret-" + crypto.randomUUID()
  const tokenFile = join(directory, "token")
  await writeFile(tokenFile, token, { mode: 0o600 })
  const paths = { home, projects: directory, source: { home: "env" as const, projects: "env" as const } }
  const policy = Policy.make(paths)
  const vcs = {
    stateDirectory: join(directory, "vcs"),
    maxReceipts: 32,
    repositories: Array.from({ length: 30 }, (_, index) => ({
      project: "fixture",
      repository: index === 0 ? "fixture" : `repo-${index}`,
      hostRoot: source,
      remote,
      refs: ["refs/heads/main"],
      objectFormat: "sha1" as const,
      authentication: { type: "local" as const },
      checks: index === 29
        ? { type: "hook" as const, hook: ".githooks/pre-push", bun: process.execPath, dependencies: ["node_modules"] }
        : { type: "none" as const },
      timeoutMs: 5000,
      maxBytes: 1_000_000,
      maxFiles: 100,
      maxCommits: 20,
    })),
  }
  const maintenance: MaintenanceJobs.Policy = {
    stateDirectory: join(directory, "images"),
    recipes: [
      {
        project: "fixture",
        id: "canonical",
        serverId: "fixture",
        hostRoot: source,
        agentRoot: source,
        dockerfile: "Dockerfile",
        platform: "linux/amd64",
        buildArgs: {},
        network: "none" as const,
        timeoutMs: 1000,
        maxFiles: 100,
        maxBytes: 1_000_000,
        rejectSeverities: ["HIGH", "CRITICAL"],
      },
    ],
  }
  const previous = {
    socket: process.env.POSITRONIC_MCP_EXECUTOR_SOCKET,
    token: process.env.POSITRONIC_MCP_EXECUTOR_TOKEN_FILE,
  }
  delete process.env.POSITRONIC_MCP_EXECUTOR_SOCKET
  const executor = await startExecutor({ socket, token, paths, commands: [], vcs, maintenance })
  process.env.POSITRONIC_MCP_EXECUTOR_SOCKET = socket
  process.env.POSITRONIC_MCP_EXECUTOR_TOKEN_FILE = tokenFile
  const access = RuntimeAccess.make(policy.authorize, (project) =>
    Effect.succeed(project === "fixture" ? source : undefined),
  )
  const actor: RuntimeAccess.Actor = {
    sessionID: "ses_fixture",
    directory: source,
    rules: [{ permission: "*", pattern: "*", action: "allow" }],
    ask: () => Effect.void,
    calls: [],
  }
  const calls: RuntimeContracts.Call[] = []
  const run = (name: RuntimeContracts.Name, input: unknown, state = access, current = actor) =>
    Effect.runPromise(state.execute(name, input, { ...current, calls }))
  const admit = (name: string, input: unknown, callID = crypto.randomUUID()) => {
    const call = {
      messageID: `msg_${calls.length}`,
      callID,
      name,
      input:
        typeof input === "object" && input !== null ? Object.fromEntries(Object.entries(input).toReversed()) : input,
      completed: false,
    }
    calls.push(call)
    actor.messageID = call.messageID
    actor.callID = call.callID
    return RuntimeContracts.requestId(actor.sessionID, call)
  }
  try {
    const capabilities = await Effect.runPromise(access.capabilities(actor))
    expect(capabilities.vcs.state).toBe("available")
    expect(capabilities.vcs.state === "available" && capabilities.vcs.grants.truncated).toBe(true)
    const projectCapabilities = await Effect.runPromise(access.capabilities(actor, false, "fixture"))
    expect(projectCapabilities.vcs.state === "available" && projectCapabilities.vcs.grants.repositories).toHaveLength(
      24,
    )
    expect(projectCapabilities.vcs.state === "available" && projectCapabilities.vcs.grants.truncated).toBe(true)
    const secondPage = await Effect.runPromise(access.capabilities(actor, false, "fixture", 24))
    expect(secondPage.vcs.state === "available" && secondPage.vcs.grants.repositories).toHaveLength(6)
    expect(secondPage.vcs.state === "available" && secondPage.vcs.grants.truncated).toBe(false)
    expect(capabilities.images.state).toBe("available")
    expect(JSON.stringify(capabilities)).not.toContain(token)
    expect(JSON.stringify(capabilities)).not.toContain(remote)
    expect(JSON.stringify(capabilities)).not.toContain(tokenFile)
    expect(await Effect.runPromise(access.summary(actor))).toContain("runtime_capabilities")
    const denied = {
      ...actor,
      rules: [{ permission: "bash", pattern: "positronic mcp vcs publish *", action: "deny" as const }],
    }
    const filtered = await Effect.runPromise(access.capabilities(denied))
    expect(filtered.vcs.state === "available" && filtered.vcs.grants.repositories[0].refs[0].publish).toBe("deny")
    const selection = { project: "fixture", repository: "fixture", ref: "refs/heads/main" }
    expect(await run("vcs_status", selection)).toMatchObject({ remoteOid: base, graph: "unavailable" })
    const input = { ...selection, expectedRemoteOid: base, targetOid: target }
    // A conversational sequence through the actual tools diagnoses both blockers
    // before any repair or policy decision, without admitting an effect.
    const diagnostic = await run("vcs_preflight", { ...input, repository: "repo-29" })
    expect(diagnostic).toMatchObject({ requirementsState: "blocked", counts: { blocked: 2 }, executesChecks: false })
    expect(diagnostic).toMatchObject({ requirements: expect.arrayContaining([
      expect.objectContaining({ id: "hook", state: "blocked", cause: "missing" }),
      expect.objectContaining({ id: "node_modules", state: "blocked", cause: "missing" }),
    ]) })
    expect(vcs.repositories[29].checks.type).toBe("hook")
    expect(await git(remote, "rev-parse", "refs/heads/main")).toBe(base)
    const preflight = await run("vcs_preflight", input, access, { ...actor, directory: home })
    expect(preflight).toMatchObject({ mode: "requirements-only", executesChecks: false, remoteHealth: "not-probed" })
    expect(await run("vcs_preflight", input, access, { ...actor, directory })).toEqual(
      expect.objectContaining({ targetOid: target, expectedRemoteOid: base }),
    )
    expect(
      projectCapabilities.vcs.state === "available" && projectCapabilities.vcs.grants.repositories[0].refs[0].preflight,
    ).toBe("allow")
    await expect(
      run("vcs_preflight", input, access, {
        ...actor,
        rules: [{ permission: "vcs_preflight", pattern: "*", action: "deny" }],
      }),
    ).rejects.toMatchObject({ code: "permission-denied" })
    const scheduleState: { hadAuthorizedTool: boolean; blocked?: { action: "ask" | "deny"; permission: string } } = {
      hadAuthorizedTool: false,
    }
    const scheduled = await Effect.runPromise(
      Effect.result(
        access
          .execute("vcs_preflight", input, actor)
          .pipe(
            Effect.provideService(ScheduleAuthorization, {
              scheduleID: "restricted",
              runID: "run",
              state: scheduleState,
              grants: [],
            }),
          ),
      ),
    )
    expect(scheduled._tag).toBe("Failure")
    expect(scheduleState.blocked?.permission).toBe("vcs_preflight")
    expect(calls).toHaveLength(0)
    await expect(run("vcs_publish", input)).rejects.toMatchObject({ code: "durable-call-required" })
    const requestId = admit("vcs_publish", input)
    const blocked = await Effect.runPromise(
      Effect.result(
        access.execute("vcs_publish", input, {
          ...denied,
          ...{ calls, messageID: actor.messageID, callID: actor.callID },
        }),
      ),
    )
    expect(blocked._tag).toBe("Failure")
    // Exact persisted input is required, not a caller-supplied session or rewritten payload.
    expect(
      (
        await Effect.runPromise(
          Effect.result(access.execute("vcs_publish", { ...input, targetOid: base }, { ...actor, calls })),
        )
      )._tag,
    ).toBe("Failure")
    const published = await run("vcs_publish", input)
    expect(published).toMatchObject({ requestId, result: { input: { sessionID: actor.sessionID, targetOid: target } } })
    const deadline = Date.now() + 10_000
    while ((await git(remote, "rev-parse", "refs/heads/main")) !== target) {
      if (Date.now() > deadline) throw new Error("publication did not complete")
      await Bun.sleep(10)
    }
    // Simulate loss before the first response and a process restart: history alone recovers the same ID.
    const restarted = RuntimeAccess.make(policy.authorize, () => Effect.succeed(source))
    const recovered = await Effect.runPromise(restarted.capabilities({ ...actor, calls }))
    expect(recovered.requests).toContainEqual(expect.objectContaining({ requestId, responseRecorded: false }))
    // Remote update precedes receipt installation; wait on the actual durable host state.
    while (
      Schema.decodeUnknownSync(Schema.Struct({ result: Schema.Struct({ state: Schema.String }) }))(
        await run("vcs_operation", { requestId, action: "status" }, restarted),
      ).result.state !== "succeeded"
    ) {
      if (Date.now() > deadline) throw new Error("receipt did not complete")
      await Bun.sleep(10)
    }
    expect(await run("vcs_operation", { requestId, action: "status" }, restarted)).toMatchObject({
      requestId,
      result: { state: "succeeded" },
    })
    const retryInput = { ...input, retryOf: requestId }
    admit("vcs_publish", retryInput)
    expect(await run("vcs_publish", retryInput, restarted)).toMatchObject({ requestId, resubmitted: false })
    const altered = { ...input, targetOid: base, retryOf: requestId }
    admit("vcs_publish", altered)
    expect(
      (await Effect.runPromise(Effect.result(restarted.execute("vcs_publish", altered, { ...actor, calls }))))._tag,
    ).toBe("Failure")
    // The same payload with a fresh call is held for inspection, rather than silently duplicated.
    admit("vcs_publish", input)
    expect(
      (await Effect.runPromise(Effect.result(restarted.execute("vcs_publish", input, { ...actor, calls }))))._tag,
    ).toBe("Failure")
    expect(await run("vcs_operation", { requestId, action: "reconcile" })).toMatchObject({
      result: { resubmitted: false },
    })
    const foreign = { ...actor, sessionID: "ses_foreign" }
    expect(
      (
        await Effect.runPromise(
          Effect.result(access.execute("vcs_operation", { requestId, action: "status" }, { ...foreign, calls })),
        )
      )._tag,
    ).toBe("Failure")
    // A post-admission policy rejection must retain the dry-run handle, including on legacy error projection.
    await git(source, "config", "core.hooksPath", ".githooks")
    const dryInput = { ...input, repository: "repo-1", expectedRemoteOid: target, targetOid: target, dryRun: true }
    const dryId = admit("vcs_publish", dryInput)
    const dryError = await run("vcs_publish", dryInput).then(
      () => undefined,
      (error) => error,
    )
    expect(dryError).toMatchObject({ code: "policy-denied", admitted: true, requestId: dryId })
    const dryCall = calls.at(-1)!
    dryCall.rejected = RuntimeContracts.safeFailure(
      JSON.stringify({ code: dryError.code, admitted: dryError.admitted }),
      "vcs_publish",
    )
    expect(dryCall.rejected).toBe(false)
    expect(await run("vcs_operation", { requestId: dryId, action: "status" })).toMatchObject({
      requestId: dryId,
      result: { state: "failed", operation: "dry-run", code: "policy-denied" },
    })
    await git(source, "config", "--unset", "core.hooksPath")
    // Missing Dockerfile fails at snapshot; real durable jobs are still admitted and recoverable.
    const build = { project: "fixture", recipe: "canonical" }
    const buildRequest = admit("image_build", build)
    expect(await run("image_build", build)).toMatchObject({ requestId: buildRequest })
    expect(await run("image_job", { requestId: buildRequest, action: "status" })).toMatchObject({
      requestId: buildRequest,
    })
    expect(await run("image_job", { requestId: buildRequest, action: "cancel" })).toMatchObject({
      requestId: buildRequest,
    })
    expect(
      (
        await Effect.runPromise(
          Effect.result(access.execute("image_authorize", { requestId: buildRequest }, { ...actor, calls })),
        )
      )._tag,
    ).toBe("Failure")
    expect(
      (
        await Effect.runPromise(
          Effect.result(access.execute("image_remove", { requestId: buildRequest }, { ...actor, calls })),
        )
      )._tag,
    ).toBe("Failure")
    const invalid = await Effect.runPromise(
      Effect.result(access.execute("image_build", { ...build, sessionID: "forged", argv: ["docker", "run"] }, actor)),
    )
    expect(invalid._tag).toBe("Failure")
    const deniedDiscovery = {
      ...actor,
      rules: [{ permission: "runtime_capabilities", pattern: "*", action: "deny" as const }],
    }
    expect(await Effect.runPromise(access.summary(deniedDiscovery))).toBeUndefined()
  } finally {
    delete process.env.POSITRONIC_MCP_EXECUTOR_SOCKET
    await executor.close()
    if (previous.socket !== undefined) process.env.POSITRONIC_MCP_EXECUTOR_SOCKET = previous.socket
    if (previous.token === undefined) delete process.env.POSITRONIC_MCP_EXECUTOR_TOKEN_FILE
    else process.env.POSITRONIC_MCP_EXECUTOR_TOKEN_FILE = previous.token
    await rm(directory, { recursive: true, force: true })
  }
}, 30_000)

test("native discovery preserves noninteractive schedule grants and does not inherit permissive interactive authority", async () => {
  const home = await mkdtemp(join(tmpdir(), "runtime-schedule-"))
  const policy = Policy.make({ home, projects: home, source: { home: "env", projects: "env" } })
  const access = RuntimeAccess.make(policy.authorize, () => Effect.succeed(home))
  const state: { hadAuthorizedTool: boolean; blocked?: { action: "ask" | "deny"; permission: string } } = {
    hadAuthorizedTool: false,
  }
  const actor: RuntimeAccess.Actor = {
    sessionID: "ses_schedule",
    directory: home,
    rules: [{ permission: "*", pattern: "*", action: "allow" }],
    ask: () => Effect.void,
  }
  const scope = { scheduleID: "schedule", runID: "run", state, grants: [] }
  try {
    const denied = await Effect.runPromise(
      Effect.result(
        access.execute("runtime_capabilities", {}, actor).pipe(Effect.provideService(ScheduleAuthorization, scope)),
      ),
    )
    expect(denied._tag).toBe("Failure")
    expect(state.blocked?.permission).toBe("runtime_capabilities")
    expect(state.hadAuthorizedTool).toBe(false)
    await Effect.runPromise(
      access.execute("runtime_capabilities", {}, actor).pipe(
        Effect.provideService(ScheduleAuthorization, {
          ...scope,
          grants: [{ permission: "runtime_capabilities", pattern: "*" }],
        }),
      ),
    )
    expect(state.hadAuthorizedTool).toBe(true)
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})
