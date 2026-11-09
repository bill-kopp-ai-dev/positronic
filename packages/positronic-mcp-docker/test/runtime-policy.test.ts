import { expect, test } from "bun:test"
import { generateKeyPairSync } from "node:crypto"
import { chmod, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { RuntimePolicy } from "../src/runtime-policy"
import { RuntimePolicySchema } from "../src/runtime-policy-schema"
import { RuntimePolicyAuthorization } from "../src/runtime-policy-authorization"
import { MaintenanceJobs } from "../src/maintenance"
import { Effect, Schema } from "effect"
import { Capsule } from "@positronic/projects"
import { FSUtil } from "@positronic/opencode-core/fs-util"
import { LayerNode } from "@positronic/runtime/layer-node"

async function fixture() {
  const directory = await mkdtemp(join(tmpdir(), "runtime-policy-"))
  const home = join(directory, "home")
  await mkdir(home)
  const file = join(directory, "maintenance.json")
  const recipe = {
    project: "notes",
    id: "canonical",
    hostRoot: join(directory, "source"),
    agentRoot: "/projects/notes",
    dockerfile: "Dockerfile",
    platform: "linux/amd64" as const,
    network: "none" as const,
    timeoutMs: 1000,
    maxFiles: 100,
    maxBytes: 100000,
    buildArgs: { PRIVATE: "synthetic-secret" },
    rejectSeverities: ["HIGH" as const],
  }
  const policy = { stateDirectory: join(directory, "jobs"), recipes: [recipe, { ...recipe, project: "neighbor" }] }
  await writeFile(file, JSON.stringify(policy), { mode: 0o600 })
  const keys = generateKeyPairSync("ed25519")
  let rejectReload = false
  let reloads = 0
  const options = {
    directory: join(directory, "admin"),
    publicKey: keys.publicKey,
    maintenance: {
      file,
      load: async (file: string) => {
        const loaded = await MaintenanceJobs.loadPolicy(file, home, {
          home,
          projects: directory,
          source: { home: "env", projects: "env" },
        })
        await MaintenanceJobs.validatePolicy(loaded, home)
        return {
          stateDirectory: loaded.stateDirectory,
          targets: loaded.recipes.map((recipe) => ({
            project: recipe.project,
            target: recipe.id,
            values: {
              ...MaintenanceJobs.effectiveRecipe(recipe),
              projectConfigurationFields: recipe.projectConfigurationFields,
            },
          })),
        }
      },
      reload: async () => {
        reloads++
        if (rejectReload) throw new Error("reload")
        return {}
      },
    },
  }
  const store = await RuntimePolicy.Store.open(options)
  const selection = {
    version: 1 as const,
    family: "maintenance" as const,
    scope: "project" as const,
    project: "notes",
    target: "canonical",
  }
  const envelope = (action: "get" | "update" | "status", input: unknown, request = "one", sessionID = "ses_fixture") =>
    RuntimePolicyAuthorization.issue(keys.privateKey, action, input, {
      sessionID,
      requestId: RuntimePolicyAuthorization.hash(request),
      selection,
    })
  const get = async () =>
    Schema.decodeUnknownSync(RuntimePolicySchema.View)(await store.execute("get", envelope("get", selection)))
  return {
    directory,
    file,
    options,
    store,
    selection,
    envelope,
    get,
    policy,
    keys,
    rejectReload: (value: boolean) => {
      rejectReload = value
    },
    reloads: () => reloads,
    async [Symbol.asyncDispose]() {
      await rm(directory, { recursive: true, force: true })
    },
  }
}

test("signed scope and payload required; bridge identity and session flags cannot authorize", async () => {
  await using f = await fixture()
  await expect(
    f.store.execute("get", { input: f.selection, sessionID: "ses_fixture", userApproved: true }),
  ).rejects.toMatchObject({ code: "policy-denied" })
  const forged = f.envelope("get", f.selection)
  await expect(
    f.store.execute("get", { ...forged, input: { ...f.selection, project: "neighbor" } }),
  ).rejects.toMatchObject({ code: "policy-denied" })
  const other = generateKeyPairSync("ed25519")
  await expect(
    f.store.execute(
      "get",
      RuntimePolicyAuthorization.issue(other.privateKey, "get", f.selection, {
        sessionID: "ses_fixture",
        requestId: RuntimePolicyAuthorization.hash("bad"),
        selection: f.selection,
      }),
    ),
  ).rejects.toMatchObject({ code: "policy-denied" })
  expect(JSON.stringify(await f.get())).not.toContain("synthetic-secret")
  expect(JSON.stringify(await f.get())).not.toContain(f.directory)
})

test("atomic scoped update, stale CAS, exact retry, conflict, restart query and rollback", async () => {
  await using f = await fixture()
  const before = await f.get()
  const input = { ...f.selection, expectedRevision: before.persistedRevision, set: { network: "default" }, reset: [] }
  const envelope = f.envelope("update", input)
  const result = Schema.decodeUnknownSync(RuntimePolicySchema.Receipt)(await f.store.execute("update", envelope))
  expect(result.state).toBe("applied")
  expect((await f.get()).values.network).toBe("default")
  const saved = await Bun.file(f.file).json()
  expect(saved.recipes[1]).toEqual(f.policy.recipes[1])
  expect(saved.recipes[0].buildArgs.PRIVATE).toBe("synthetic-secret")
  expect(await f.store.execute("update", envelope)).toEqual(result)
  await expect(
    f.store.execute("update", f.envelope("update", { ...input, set: { network: "none" } })),
  ).rejects.toMatchObject({ code: "request-conflict" })
  await expect(f.store.execute("update", f.envelope("update", input, "new"))).rejects.toMatchObject({
    code: "revision-conflict",
  })
  const reopened = await RuntimePolicy.Store.open(f.options)
  const status = { ...f.selection, requestId: result.requestId }
  expect(await reopened.execute("status", f.envelope("status", status))).toEqual(result)
  await expect(reopened.execute("status", f.envelope("status", status, "status", "ses_other"))).rejects.toMatchObject({
    code: "policy-denied",
  })
  const rollback = { ...input, expectedRevision: result.after, set: {}, rollbackOf: result.requestId }
  expect(((await reopened.execute("update", f.envelope("update", rollback, "rollback"))) as typeof result).state).toBe(
    "applied",
  )
  expect((await f.get()).values.network).toBe("none")
})

test("reload failure is durable and recoverable; status never rewrites policy", async () => {
  await using f = await fixture()
  const before = await f.get()
  f.rejectReload(true)
  const result = Schema.decodeUnknownSync(RuntimePolicySchema.Receipt)(
    await f.store.execute(
      "update",
      f.envelope("update", {
        ...f.selection,
        expectedRevision: before.persistedRevision,
        set: { timeoutMs: 1500 },
        reset: [],
      }),
    ),
  )
  expect(result.state).toBe("recovery-pending")
  const bytes = await readFile(f.file)
  f.rejectReload(false)
  const reopened = await RuntimePolicy.Store.open(f.options)
  const status = await reopened.execute("status", f.envelope("status", { ...f.selection, requestId: result.requestId }))
  expect(status).toMatchObject({ state: "applied", after: result.after })
  expect(await readFile(f.file)).toEqual(bytes)
})

test("rejects forbidden fields and unsafe files before any write", async () => {
  await using f = await fixture()
  const before = await f.get()
  for (const set of [{ stateDirectory: "/tmp/escape" }, { buildArgs: { SECRET: "value" } }, { checksProfile: "none" }])
    await expect(
      f.store.execute(
        "update",
        f.envelope("update", { ...f.selection, expectedRevision: before.persistedRevision, set, reset: [] }),
      ),
    ).rejects.toMatchObject({ code: "invalid-request" })
  await chmod(f.file, 0o644)
  await expect(f.get()).rejects.toMatchObject({ code: "policy-denied" })
  await chmod(f.file, 0o600)
  const link = join(f.directory, "link")
  await symlink(f.file, link)
  const unsafe = await RuntimePolicy.Store.open({ ...f.options, maintenance: { ...f.options.maintenance, file: link } })
  await expect(unsafe.execute("get", f.envelope("get", f.selection))).rejects.toMatchObject({ code: "policy-denied" })
})

test("OS writer lock excludes another process and concurrent stale writers cannot both commit", async () => {
  await using f = await fixture()
  const before = await f.get()
  const owner = Bun.spawn(["/usr/bin/flock", join(f.options.directory, "writer.lock"), "/usr/bin/cat"], {
    stdin: "pipe",
    stdout: "pipe",
    stderr: "ignore",
  })
  const reader = owner.stdout.getReader()
  owner.stdin.write("ready\n")
  expect((await reader.read()).done).toBe(false)
  reader.releaseLock()
  await expect(f.get()).rejects.toMatchObject({ code: "capacity" })
  owner.stdin.end()
  await owner.exited
  const second = await RuntimePolicy.Store.open(f.options)
  const input = { ...f.selection, expectedRevision: before.persistedRevision, set: { network: "default" }, reset: [] }
  const results = await Promise.allSettled([
    f.store.execute("update", f.envelope("update", input, "writer-one")),
    second.execute("update", f.envelope("update", input, "writer-two")),
  ])
  expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1)
  expect((await f.get()).values.network).toBe("default")
})

test("crash recovery distinguishes before write, after write and a later unrelated revision", async () => {
  await using f = await fixture()
  const before = await f.get()
  const result = Schema.decodeUnknownSync(RuntimePolicySchema.Receipt)(
    await f.store.execute(
      "update",
      f.envelope("update", {
        ...f.selection,
        expectedRevision: before.persistedRevision,
        set: { network: "default" },
        reset: [],
      }),
    ),
  )
  const record = join(f.options.directory, `${result.requestId}.json`)
  // Durable boundary fixture: admission survives but completion did not reach disk.
  await writeFile(record, JSON.stringify({ ...result, state: "admitted" }), { mode: 0o600 })
  const reopened = await RuntimePolicy.Store.open(f.options)
  const status = () => reopened.execute("status", f.envelope("status", { ...f.selection, requestId: result.requestId }))
  expect(await status()).toMatchObject({ state: "applied" })
  await writeFile(f.file, await readFile(join(f.options.directory, `${result.requestId}.backup`)), { mode: 0o600 })
  await writeFile(record, JSON.stringify({ ...result, state: "admitted" }), { mode: 0o600 })
  expect(await status()).toMatchObject({ state: "rejected", code: "interrupted-before-write" })
  await writeFile(
    f.file,
    JSON.stringify({ ...f.policy, recipes: f.policy.recipes.map((recipe) => ({ ...recipe, timeoutMs: 1234 })) }),
    { mode: 0o600 },
  )
  const bytes = await readFile(f.file)
  await writeFile(record, JSON.stringify({ ...result, state: "persisted" }), { mode: 0o600 })
  expect(await status()).toMatchObject({ state: "recovery-pending", code: "revision-conflict" })
  expect(await readFile(f.file)).toEqual(bytes)
})

test("project overrides, global defaults and reset preserve inheritance and project-owned platform", async () => {
  await using f = await fixture()
  const root = join(f.directory, "Projects", "dynamic")
  await Effect.runPromise(
    Capsule.createCapsule({ projectRoot: root }).pipe(Effect.provide(LayerNode.compile(FSUtil.node))),
  )
  await writeFile(join(root, "Dockerfile"), "FROM scratch\n")
  await writeFile(join(root, ".dockerignore"), "")
  const defaults = {
    versionFile: "version.toml",
    dockerfile: "Dockerfile",
    platform: "linux/amd64",
    network: "none",
    timeoutMs: 1000,
    maxFiles: 100,
    maxBytes: 100000,
    buildArgs: {},
    rejectSeverities: ["HIGH"],
  }
  await writeFile(f.file, JSON.stringify({ ...f.policy, registeredProjects: defaults }), { mode: 0o600 })
  const project = { ...f.selection, project: "dynamic" }
  const global = { version: 1 as const, family: "maintenance" as const, scope: "defaults" as const }
  const envelope = (
    action: "get" | "update",
    selection: typeof RuntimePolicySchema.Selection.Type,
    input: unknown,
    id: string,
  ) =>
    RuntimePolicyAuthorization.issue(f.keys.privateKey, action, input, {
      selection,
      sessionID: "ses_fixture",
      requestId: RuntimePolicyAuthorization.hash(id),
    })
  const get = async (selection: typeof RuntimePolicySchema.Selection.Type) =>
    Schema.decodeUnknownSync(RuntimePolicySchema.View)(
      await f.store.execute("get", envelope("get", selection, selection, "read")),
    )
  const change = async (
    selection: typeof RuntimePolicySchema.Selection.Type,
    set: object,
    reset: string[],
    id: string,
  ) => {
    const current = await get(selection)
    return f.store.execute(
      "update",
      envelope("update", selection, { ...selection, expectedRevision: current.persistedRevision, set, reset }, id),
    )
  }
  expect((await get(project)).origins.network).toBe("host-default")
  await change(project, { network: "default" }, [], "override")
  expect((await get(project)).origins.network).toBe("host-project-override")
  await change(project, {}, ["network"], "inherit")
  expect((await get(project)).values.network).toBe("none")
  await change(global, { network: "default" }, [], "default")
  expect((await get(project)).values.network).toBe("default")
  expect((await get(f.selection)).values.network).toBe("none")
  await change(f.selection, {}, ["network"], "inherit-static")
  expect((await get(f.selection)).origins.network).toBe("host-default")
  await change(global, { network: "none" }, [], "default-again")
  expect((await get(f.selection)).values.network).toBe("none")
  const config = join(root, ".positronic/project.json")
  const current = await Bun.file(config).json()
  await writeFile(
    config,
    JSON.stringify({ ...current, operations: { schemaVersion: 1, image: { platform: "linux/arm64" } } }),
  )
  const view = await get(project)
  expect(view.origins.platform).toBe("project-configuration")
  expect(view.editableFields).not.toContain("platform")
  await expect(change(project, { platform: "linux/amd64" }, [], "hidden-override")).rejects.toMatchObject({
    code: "policy-denied",
  })
})

test("local base jobs are project-scoped settings with signed revision, readback and reset", async () => {
  await using f = await fixture()
  const before = await f.get()
  const input = {
    ...f.selection,
    expectedRevision: before.persistedRevision,
    set: { localBases: ["a".repeat(64)] },
    reset: [],
  }
  expect(await f.store.execute("update", f.envelope("update", input, "bases"))).toMatchObject({ state: "applied" })
  const after = await f.get()
  expect(after.values.localBases).toEqual(["a".repeat(64)])
  expect(after.origins.localBases).toBe("host-recipe")
  expect(
    await f.store.execute(
      "update",
      f.envelope(
        "update",
        { ...input, expectedRevision: after.persistedRevision, set: {}, reset: ["localBases"] },
        "reset-bases",
      ),
    ),
  ).toMatchObject({ state: "applied" })
  expect((await f.get()).values.localBases).toEqual([])
  const selection = { version: 1 as const, family: "maintenance" as const, scope: "defaults" as const }
  const global = {
    ...selection,
    expectedRevision: (await f.get()).persistedRevision,
    set: { localBases: ["a".repeat(64)] },
    reset: [],
  }
  await expect(
    f.store.execute(
      "update",
      RuntimePolicyAuthorization.issue(f.keys.privateKey, "update", global, {
        sessionID: "ses_fixture",
        requestId: RuntimePolicyAuthorization.hash("no-default-bases"),
        selection,
      }),
    ),
  ).rejects.toMatchObject({ code: "invalid-request" })
})
