import { expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, readdir, rename, rm, symlink, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { Effect, Layer, Schema } from "effect"
import { FSUtil } from "@positronic/opencode-core/fs-util"
import { Capsule, Paths } from "@positronic/projects"
import { LayerNode } from "@positronic/runtime/layer-node"
import { Vcs } from "../src/vcs"
import { createHash, generateKeyPairSync } from "node:crypto"
import { RuntimePolicy } from "../src/runtime-policy"
import { RuntimePolicySchema } from "../src/runtime-policy-schema"
import { RuntimePolicyAuthorization } from "../src/runtime-policy-authorization"

const filesystem: Layer.Layer<FSUtil.Service, never, never> = LayerNode.compile(FSUtil.node)

async function git(root: string, ...args: string[]) {
  const child = Bun.spawn(["/usr/bin/git", "-C", root, ...args], {
    stdout: "pipe",
    stderr: "pipe",
    env: {
      PATH: "/usr/bin:/bin",
      HOME: root,
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_AUTHOR_NAME: "fixture",
      GIT_AUTHOR_EMAIL: "fixture@example.invalid",
      GIT_COMMITTER_NAME: "fixture",
      GIT_COMMITTER_EMAIL: "fixture@example.invalid",
    },
  })
  const [out, err, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ])
  if (code !== 0) throw new Error(`git ${args[0]}: ${err}`)
  return out.trim()
}

async function fixture(hook = "#!/bin/sh\nexit 0\n") {
  const directory = await mkdtemp(join(tmpdir(), "positronic-vcs-"))
  const source = join(directory, "source"),
    home = join(directory, "home"),
    remote = join(directory, "remote.git")
  await Promise.all([mkdir(source), mkdir(home)])
  await git(source, "init", "-q", "-b", "main")
  await mkdir(join(source, ".githooks"))
  await writeFile(join(source, ".githooks/pre-push"), hook, { mode: 0o755 })
  await writeFile(join(source, "content"), "base\n")
  await git(source, "add", ".")
  await git(source, "commit", "-qm", "base")
  const base = await git(source, "rev-parse", "HEAD")
  await git(directory, "clone", "-q", "--bare", source, remote)
  await writeFile(join(source, "content"), "middle\n")
  await git(source, "commit", "-qam", "middle")
  const middle = await git(source, "rev-parse", "HEAD")
  await writeFile(join(source, "content"), "target\n")
  await git(source, "commit", "-qam", "target")
  const target = await git(source, "rev-parse", "HEAD")
  const policy: Vcs.Policy = {
    stateDirectory: join(directory, "private"),
    maxReceipts: 16,
    repositories: [
      {
        project: "fixture",
        repository: "fixture",
        hostRoot: source,
        remote,
        refs: ["refs/heads/main"],
        objectFormat: "sha1",
        authentication: { type: "local" },
        checks: { type: "hook", hook: ".githooks/pre-push", bun: process.execPath, dependencies: [] },
        timeoutMs: 10_000,
        maxBytes: 16 * 1024 * 1024,
        maxFiles: 1000,
        maxCommits: 20,
      },
    ],
  }
  const publisher = await Vcs.Publisher.open(policy, home)
  const input: Vcs.Publish = {
    version: 1,
    project: "fixture",
    repository: "fixture",
    ref: "refs/heads/main",
    expectedRemoteOid: base,
    targetOid: target,
    sessionID: "ses_fixture",
    requestId: "request-one",
  }
  return {
    directory,
    source,
    remote,
    home,
    policy,
    publisher,
    input,
    base,
    middle,
    target,
    async [Symbol.asyncDispose]() {
      await publisher.close()
      await rm(directory, { recursive: true, force: true })
    },
  }
}

test("registered projects receive refreshed VCS grants from the Projects owner registry", async () => {
  const directory = await mkdtemp(join(tmpdir(), "positronic-registered-vcs-"))
  const home = join(directory, "home")
  const projects = join(directory, "Projects")
  await Promise.all([mkdir(home), mkdir(projects)])
  const paths = Paths.resolvePositronicPaths({ HOME: directory, POSITRONIC_HOME: home, POSITRONIC_PROJECTS: directory })
  const createProject = async (name: string) => {
    const root = join(projects, name)
    await Effect.runPromise(Capsule.createCapsule({ projectRoot: root }).pipe(Effect.provide(filesystem)))
    await mkdir(root, { recursive: true })
    await git(root, "init", "-q", "-b", "main")
    await writeFile(join(root, "tracked.txt"), name)
    await git(root, "add", "tracked.txt")
    await git(root, "commit", "-qm", "initial")
    const base = await git(root, "rev-parse", "HEAD")
    const remote = join(directory, `${name}.git`)
    await git(directory, "clone", "-q", "--bare", root, remote)
    await git(root, "remote", "add", "origin", remote)
    await writeFile(join(root, "published.txt"), name)
    await git(root, "add", "published.txt")
    await git(root, "commit", "-qm", "authorized target")
    return { root, base, target: await git(root, "rev-parse", "HEAD") }
  }
  const firstProject = await createProject("first")
  const secondProject = await createProject("second")
  const policyFile = join(directory, "vcs-policy.json")
  const rawPolicy = {
    stateDirectory: join(directory, "vcs-state"),
    repositories: [],
    registeredProjects: {
      authentication: { type: "local" },
      checks: { type: "none" },
      timeoutMs: 10_000,
      maxBytes: 1_000_000,
      maxFiles: 1000,
      maxCommits: 20,
    },
    maxReceipts: 32,
  }
  await writeFile(policyFile, JSON.stringify(rawPolicy), { mode: 0o600 })
  const first = await Vcs.loadPolicy(policyFile, home, [projects], paths)
  const publisher = await Vcs.Publisher.open(first, home, () => Vcs.loadPolicy(policyFile, home, [projects], paths), [
    projects,
  ])
  try {
    expect((await publisher.capabilities()).repositories.map((repo) => repo.project).toSorted()).toEqual([
      "first",
      "second",
    ])
    const lateProject = await createProject("late")
    const refreshed = await publisher.capabilities()
    expect(refreshed.repositories.map((repo) => repo.project).toSorted()).toEqual(["first", "late", "second"])
    expect(refreshed.repositories.every((repo) => repo.refs.includes("refs/heads/main"))).toBe(true)
    for (const [project, value] of [
      ["first", firstProject],
      ["second", secondProject],
      ["late", lateProject],
    ] as const) {
      const admitted = await publisher.submit({
        version: 1,
        project,
        repository: project,
        ref: "refs/heads/main",
        expectedRemoteOid: value.base,
        targetOid: value.target,
        sessionID: "ses_registered_projects",
        requestId: `publish_${project}`,
      })
      expect((await settled(publisher, admitted.id)).state).toBe("succeeded")
    }
    expect(await git(join(directory, "first.git"), "rev-parse", "refs/heads/main")).toBe(firstProject.target)

    const renamedProject = await createProject("renamed")
    await rename(renamedProject.root, join(projects, "renamed-moved"))
    const afterRename = await publisher.capabilities()
    expect(afterRename.repositories.map((repo) => repo.project)).toContain("renamed-moved")
    expect(afterRename.repositories.map((repo) => repo.project)).not.toContain("renamed")
    await expect(
      publisher.submit({
        version: 1,
        project: "renamed",
        repository: "renamed",
        ref: "refs/heads/main",
        expectedRemoteOid: renamedProject.base,
        targetOid: renamedProject.target,
        sessionID: "ses_registered_projects",
        requestId: "publish_after_project_rename",
      }),
    ).rejects.toMatchObject({ code: "unknown-repository" })
    expect(await git(join(directory, "renamed.git"), "rev-parse", "refs/heads/main")).toBe(renamedProject.base)

    await rm(join(projects, "renamed-moved"), { recursive: true, force: true })
    const afterRemoval = await publisher.capabilities()
    expect(afterRemoval.repositories.map((repo) => repo.project)).not.toContain("renamed-moved")
    await expect(
      publisher.submit({
        version: 1,
        project: "renamed-moved",
        repository: "renamed-moved",
        ref: "refs/heads/main",
        expectedRemoteOid: renamedProject.base,
        targetOid: renamedProject.target,
        sessionID: "ses_registered_projects",
        requestId: "publish_after_project_removal",
      }),
    ).rejects.toMatchObject({ code: "unknown-repository" })
    expect(await git(join(directory, "renamed.git"), "rev-parse", "refs/heads/main")).toBe(renamedProject.base)

    await writeFile(join(firstProject.root, ".positronic", "project.json"), "{}")
    expect((await publisher.capabilities()).repositories.map((repo) => repo.project).toSorted()).toEqual([
      "late",
      "second",
    ])
    await expect(
      publisher.submit({
        version: 1,
        project: "first",
        repository: "first",
        ref: "refs/heads/main",
        expectedRemoteOid: firstProject.base,
        targetOid: firstProject.target,
        sessionID: "ses_registered_projects",
        requestId: "publish_after_registry_invalidation",
      }),
    ).rejects.toMatchObject({ code: "unknown-repository" })
    expect(await git(join(directory, "first.git"), "rev-parse", "refs/heads/main")).toBe(firstProject.target)
  } finally {
    await publisher.close()
    await rm(directory, { recursive: true, force: true })
  }
})

test("registered projects select versioned host authentication profiles by GitHub owner and project override", async () => {
  const directory = await mkdtemp(join(tmpdir(), "positronic-vcs-auth-profiles-"))
  const home = join(directory, "home")
  const projects = join(directory, "Projects")
  await Promise.all([mkdir(home), mkdir(projects)])
  const paths = Paths.resolvePositronicPaths({ HOME: directory, POSITRONIC_HOME: home, POSITRONIC_PROJECTS: directory })
  const createProject = async (name: string, owner: string) => {
    const root = join(projects, name)
    await Effect.runPromise(Capsule.createCapsule({ projectRoot: root }).pipe(Effect.provide(filesystem)))
    await mkdir(root, { recursive: true })
    await git(root, "init", "-q", "-b", "main")
    await writeFile(join(root, "tracked.txt"), name)
    await git(root, "add", "tracked.txt")
    await git(root, "commit", "-qm", "initial")
    await git(root, "remote", "add", "origin", `git@github.com:${owner}/${name}.git`)
  }
  await createProject("first", "bill-kopp-ai-dev")
  await createProject("second", "bill-kopp-ai-dev")
  await createProject("unmapped", "another-owner")
  const policyFile = join(directory, "vcs-policy.json")
  const policy = {
    stateDirectory: join(directory, "vcs-state"),
    repositories: [
      {
        project: "static",
        repository: "static",
        hostRoot: join(directory, "static"),
        remote: "git@github.com:bill-kopp-ai-dev/static.git",
        refs: ["refs/heads/main"],
        objectFormat: "sha1",
        authentication: { type: "profile", id: "github-bill-kopp-ai-dev" },
        checks: { type: "none" },
        timeoutMs: 10_000,
        maxBytes: 1_000_000,
        maxFiles: 1000,
        maxCommits: 20,
      },
    ],
    authenticationProfiles: [
      {
        id: "github-bill-kopp-ai-dev",
        revision: "key-r1",
        githubOwners: ["bill-kopp-ai-dev"],
        authentication: {
          type: "ssh",
          keyFile: join(directory, "ssh", "primary"),
          knownHostsFile: join(directory, "ssh", "known_hosts"),
        },
      },
      {
        id: "github-bill-kopp-ai-dev-secondary",
        revision: "key-r1",
        githubOwners: ["bill-kopp-ai-dev"],
        authentication: {
          type: "ssh",
          keyFile: join(directory, "ssh", "secondary"),
          knownHostsFile: join(directory, "ssh", "known_hosts"),
        },
      },
    ],
    registeredProjects: {
      authentication: { type: "profile", id: "github-bill-kopp-ai-dev" },
      authenticationByOwner: { "bill-kopp-ai-dev": "github-bill-kopp-ai-dev" },
      authenticationByProject: { second: "github-bill-kopp-ai-dev-secondary" },
      checks: { type: "none" },
      timeoutMs: 10_000,
      maxBytes: 1_000_000,
      maxFiles: 1000,
      maxCommits: 20,
    },
    maxReceipts: 32,
  }
  await writeFile(policyFile, JSON.stringify(policy), { mode: 0o600 })
  const first = await Vcs.loadPolicy(policyFile, home, [projects], paths)
  expect(first.repositories.map((repo) => repo.project).toSorted()).toEqual(["first", "second", "static"])
  expect(first.repositories.find((repo) => repo.project === "static")?.authenticationProfile).toBe(
    "github-bill-kopp-ai-dev",
  )
  expect(
    first.repositories
      .map((repo) => [repo.project, repo.authenticationProfile, repo.authenticationRevision])
      .toSorted((left, right) => String(left[0]).localeCompare(String(right[0]))),
  ).toEqual([
    ["first", "github-bill-kopp-ai-dev", "key-r1"],
    ["second", "github-bill-kopp-ai-dev-secondary", "key-r1"],
    ["static", "github-bill-kopp-ai-dev", "key-r1"],
  ])
  const publisher = await Vcs.Publisher.open(first, home)
  try {
    expect(JSON.stringify(await publisher.capabilities())).not.toContain(join(directory, "ssh"))
  } finally {
    await publisher.close()
  }
  const rotated = {
    ...policy,
    authenticationProfiles: policy.authenticationProfiles.map((profile) =>
      profile.id === "github-bill-kopp-ai-dev" ? { ...profile, revision: "key-r2" } : profile,
    ),
  }
  await writeFile(policyFile, JSON.stringify(rotated), { mode: 0o600 })
  const refreshed = await Vcs.loadPolicy(policyFile, home, [projects], paths)
  expect(refreshed.repositories.find((repo) => repo.project === "first")?.authenticationRevision).toBe("key-r2")
  await rm(directory, { recursive: true, force: true })
})

async function settled(publisher: Vcs.Publisher, id: string) {
  for (let i = 0; i < 1000; i++) {
    const job = await publisher.status(id)
    if (!["admitted", "validating", "publishing"].includes(job.state)) return job
    await Bun.sleep(10)
  }
  throw new Error("VCS job did not settle")
}

async function waitFile(file: string) {
  for (let i = 0; i < 1000; i++) {
    if (await Bun.file(file).exists()) return
    await Bun.sleep(10)
  }
  throw new Error(`gate did not appear: ${file}`)
}

test("policy and admission reject ungranted authority, unknown fields, unsafe refs, and concurrent host owners", async () => {
  await using f = await fixture()
  for (const input of [
    { ...f.input, argv: ["push", "--force"] },
    { ...f.input, targetOid: "HEAD" },
    { ...f.input, version: 2 },
    { ...f.input, expectedRemoteOid: "0".repeat(40) },
  ])
    await expect(f.publisher.submit(input)).rejects.toMatchObject({ code: "invalid-request" })
  await expect(f.publisher.submit({ ...f.input, repository: "unknown" })).rejects.toMatchObject({
    code: "unknown-repository",
  })
  for (const ref of ["refs/heads/main..evil", "refs/heads/other", "refs/heads/main.lock"])
    await expect(f.publisher.submit({ ...f.input, ref })).rejects.toMatchObject({ code: "policy-denied" })
  await expect(Vcs.Publisher.open(f.policy, f.home)).rejects.toMatchObject({ code: "capacity" })
  for (const stateDirectory of [join(f.home, "state"), join(f.source, "state")])
    await expect(Vcs.Publisher.open({ ...f.policy, stateDirectory }, f.home)).rejects.toMatchObject({
      code: "policy-denied",
    })
  expect(JSON.stringify(await f.publisher.capabilities())).not.toContain(f.source)
  expect(JSON.stringify(await f.publisher.capabilities())).not.toContain(f.remote)
})

test("dry-run freezes the exact commit, runs isolated checks, leaves dirty worktrees and refs untouched", async () => {
  await using f = await fixture(`#!/bin/sh
set -eu
test "$HOME" = /home/checks
test -z "\u0024{SSH_AUTH_SOCK-}"
test -z "\u0024{GIT_SSH_COMMAND-}"
test ! -e /home/bill/.ssh/id_ed25519
test ! -e /tmp/host-secret
test "$(cat content)" = target
test "$(git rev-parse HEAD)" != ""
exit 0
`)
  await writeFile(join(f.source, "content"), "dirty\n")
  await writeFile(join(f.source, "untracked"), "untracked\n")
  const before = await git(f.source, "status", "--porcelain=v1")
  const dry = await f.publisher.dryRun(f.input)
  expect(dry.commits).toEqual([f.middle, f.target])
  expect(dry.reservesRef).toBe(false)
  expect(await git(f.remote, "rev-parse", "refs/heads/main")).toBe(f.base)
  expect(await git(f.source, "status", "--porcelain=v1")).toBe(before)
  expect((await readdir(f.policy.stateDirectory)).filter((name) => /^[a-f0-9]{64}$/.test(name))).toEqual([dry.id])
  expect(await f.publisher.status(dry.id)).toMatchObject({ operation: "dry-run", state: "succeeded" })
  await expect(f.publisher.reconcile(dry.id)).rejects.toMatchObject({ code: "invalid-request" })
  expect(
    await f.publisher.observe({ version: 1, project: "fixture", repository: "fixture", ref: "refs/heads/main" }),
  ).toMatchObject({ remoteOid: f.base, graph: "unavailable", ahead: null })
}, 20_000)

test("failed hooks, non-fast-forward, incomplete source and object limits prevent publication", async () => {
  await using f = await fixture("#!/bin/sh\nexit 17\n")
  await expect(f.publisher.dryRun({ ...f.input, requestId: "new-dependency-check" })).rejects.toMatchObject({
    code: "checks-failed",
  })
  expect(await git(f.remote, "rev-parse", "refs/heads/main")).toBe(f.base)
  await expect(
    f.publisher.dryRun({ ...f.input, expectedRemoteOid: f.middle, requestId: "changed-remote" }),
  ).rejects.toMatchObject({
    code: "remote-ref-changed",
  })
  await git(f.source, "push", "-q", f.remote, `${f.target}:refs/heads/main`)
  await expect(
    f.publisher.dryRun({ ...f.input, expectedRemoteOid: f.target, targetOid: f.base, requestId: "non-ff" }),
  ).rejects.toMatchObject({ code: "non-fast-forward" })
  await writeFile(join(f.source, ".git/objects/info/alternates"), "/tmp/elsewhere\n")
  await expect(
    f.publisher.dryRun({ ...f.input, expectedRemoteOid: f.target, requestId: "invalid-source" }),
  ).rejects.toMatchObject({
    code: "source-invalid",
  })
})

test("source-controlled transport config and helpers cannot execute on the credential side", async () => {
  await using f = await fixture()
  const sentinel = join(f.directory, "host-code-executed")
  const malicious = join(f.directory, "malicious")
  await writeFile(malicious, `#!/bin/sh\ntouch '${sentinel}'\nexit 99\n`, { mode: 0o755 })
  for (const [key, value] of [
    ["core.hooksPath", f.directory],
    ["core.fsmonitor", malicious],
    ["core.sshCommand", malicious],
    ["credential.helper", `!${malicious}`],
    ["url.ext::malicious.insteadOf", f.remote],
    ["remote.origin.pushurl", "ext::malicious"],
  ])
    await git(f.source, "config", key, value)
  await f.publisher.dryRun(f.input)
  expect(await Bun.file(sentinel).exists()).toBe(false)
})

test("publication is FF-only, exact retry survives restart and receipts and audit remain immutable", async () => {
  await using f = await fixture()
  await writeFile(join(f.source, "content"), "dirty\n")
  const admitted = await f.publisher.submit(f.input)
  const receipt = await settled(f.publisher, admitted.id)
  expect(receipt.state).toBe("succeeded")
  expect(receipt.commits).toEqual([f.middle, f.target])
  expect(await git(f.remote, "rev-parse", "refs/heads/main")).toBe(f.target)
  expect(await readFile(join(f.source, "content"), "utf8")).toBe("dirty\n")
  const bytes = await readFile(join(f.policy.stateDirectory, admitted.id, "receipt.json"), "utf8")
  await expect(f.publisher.submit({ ...f.input, targetOid: f.middle })).rejects.toMatchObject({
    code: "request-conflict",
  })
  expect((await f.publisher.submit(f.input)).id).toBe(admitted.id)
  await f.publisher.close()
  const reopened = await Vcs.Publisher.open(f.policy, f.home)
  await (async () => {
    expect((await reopened.submit(f.input)).state).toBe("succeeded")
    expect(await readFile(join(f.policy.stateDirectory, admitted.id, "receipt.json"), "utf8")).toBe(bytes)
    const reconciliation = await reopened.reconcile(admitted.id)
    expect(reconciliation.attribution).toBe("not-established-by-observation")
    expect(reconciliation.resubmitted).toBe(false)
    const events = (await readFile(join(f.home, "logs/audit.jsonl"), "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line))
    expect(events.filter((event) => event.id === admitted.id)).toHaveLength(1)
    expect(events[0].receiptSha256).toBe("receiptSha256" in receipt ? receipt.receiptSha256 : undefined)
  })().finally(() => reopened.close())
})

test("remote already satisfied by another actor has no publication attribution", async () => {
  await using f = await fixture()
  await git(f.source, "push", "-q", f.remote, `${f.target}:refs/heads/main`)
  const receipt = await settled(f.publisher, (await f.publisher.submit(f.input)).id)
  expect(receipt.state).toBe("already-satisfied")
  expect(receipt.transportExitCode).toBeUndefined()
  expect(receipt.commits).toEqual([])
})

test("an external writer advancing to an ancestor of target after checks defeats the exact CAS", async () => {
  await using f = await fixture("#!/bin/sh\ntouch gate.ready\nwhile test ! -f gate.go; do sleep 0.01; done\n")
  const admitted = await f.publisher.submit(f.input)
  const checks = join(f.policy.stateDirectory, admitted.id, "checks")
  await waitFile(join(checks, "gate.ready"))
  await git(f.source, "push", "-q", f.remote, `${f.middle}:refs/heads/main`)
  await writeFile(join(checks, "gate.go"), "go")
  const receipt = await settled(f.publisher, admitted.id)
  expect(receipt).toMatchObject({ state: "failed", code: "remote-ref-changed" })
  expect(await git(f.remote, "rev-parse", "refs/heads/main")).toBe(f.middle)
})

test("server atomic old-OID validation detects a writer after push negotiation", async () => {
  await using f = await fixture()
  await git(f.source, "push", "-q", f.remote, `${f.middle}:refs/heads/unrelated`)
  const ready = join(f.directory, "receive.ready"),
    gate = join(f.directory, "receive.go")
  await writeFile(
    join(f.remote, "hooks/pre-receive"),
    `#!/bin/sh\ntouch '${ready}'\nwhile test ! -f '${gate}'; do sleep 0.01; done\n`,
    { mode: 0o755 },
  )
  const admitted = await f.publisher.submit(f.input)
  await waitFile(ready)
  // Middle is already available in the bare store. Advance the tested branch after negotiation.
  await git(f.remote, "update-ref", "refs/heads/main", f.middle, f.base)
  await writeFile(gate, "go")
  expect(await settled(f.publisher, admitted.id)).toMatchObject({ state: "failed", code: "remote-ref-changed" })
  expect(await git(f.remote, "rev-parse", "refs/heads/main")).toBe(f.middle)
})

test("revoking a grant while checks run prevents the effect", async () => {
  await using f = await fixture("#!/bin/sh\ntouch gate.ready\nwhile test ! -f gate.go; do sleep 0.01; done\n")
  await f.publisher.close()
  const policy = { value: f.policy }
  const publisher = await Vcs.Publisher.open(f.policy, f.home, async () => policy.value)
  await (async () => {
    const admitted = await publisher.submit(f.input)
    const checks = join(f.policy.stateDirectory, admitted.id, "checks")
    await waitFile(join(checks, "gate.ready"))
    policy.value = { ...f.policy, repositories: [] }
    await writeFile(join(checks, "gate.go"), "go")
    expect(await settled(publisher, admitted.id)).toMatchObject({ state: "failed", code: "unknown-repository" })
    expect(await git(f.remote, "rev-parse", "refs/heads/main")).toBe(f.base)
  })().finally(() => publisher.close())
})

test("rotating an authentication profile revision while checks run invalidates the admitted grant", async () => {
  await using f = await fixture("#!/bin/sh\ntouch gate.ready\nwhile test ! -f gate.go; do sleep 0.01; done\n")
  await f.publisher.close()
  const withRevision = (revision: string) => ({
    ...f.policy,
    repositories: f.policy.repositories.map((repo) => ({
      ...repo,
      authenticationProfile: "github-bill-kopp-ai-dev",
      authenticationRevision: revision,
    })),
  })
  const policy = { value: withRevision("key-r1") }
  const publisher = await Vcs.Publisher.open(policy.value, f.home, async () => policy.value)
  await (async () => {
    const admitted = await publisher.submit(f.input)
    const checks = join(f.policy.stateDirectory, admitted.id, "checks")
    await waitFile(join(checks, "gate.ready"))
    policy.value = withRevision("key-r2")
    await writeFile(join(checks, "gate.go"), "go")
    expect(await settled(publisher, admitted.id)).toMatchObject({ state: "failed", code: "policy-denied" })
    expect(await git(f.remote, "rev-parse", "refs/heads/main")).toBe(f.base)
  })().finally(() => publisher.close())
})

test("restart never replays admitted or uncertain effects and terminal receipts stay unchanged", async () => {
  await using f = await fixture()
  await f.publisher.close()
  const identity = (requestId: string) =>
    createHash("sha256")
      .update(JSON.stringify(["fixture", "fixture", "ses_fixture", requestId]))
      .digest("hex")
  const entries = ["admitted", "validating", "publishing"] as const
  for (const state of entries) {
    const id = identity(state)
    await mkdir(join(f.policy.stateDirectory, id), { mode: 0o700 })
    await writeFile(
      join(f.policy.stateDirectory, id, "job.json"),
      JSON.stringify({
        id,
        input: { ...f.input, requestId: state },
        policySha256: "old-policy",
        actor: { bridge: "authenticated-executor", uid: process.getuid!() },
        createdAt: new Date().toISOString(),
        state,
        commits: [],
      }),
    )
  }
  const reopened = await Vcs.Publisher.open(f.policy, f.home)
  await (async () => {
    for (const state of entries) {
      const receipt = await reopened.submit({ ...f.input, requestId: state })
      expect(receipt.state).toBe(state === "publishing" ? "uncertain" : "failed")
      expect(receipt.transportExitCode).toBeUndefined()
    }
    expect(await git(f.remote, "rev-parse", "refs/heads/main")).toBe(f.base)
    const file = join(f.policy.stateDirectory, identity("publishing"), "receipt.json")
    const before = await readFile(file, "utf8")
    expect((await reopened.reconcile(identity("publishing"))).safeToPublishFrom).toBeNull()
    await expect(reopened.dryRun({ ...f.input, requestId: "new-after-unknown" })).rejects.toMatchObject({
      code: "result-uncertain",
    })
    await git(f.source, "push", "-q", f.remote, `${f.middle}:refs/heads/main`)
    expect((await reopened.reconcile(identity("publishing"))).safeToPublishFrom).toBe(f.middle)
    expect(
      (await reopened.dryRun({ ...f.input, expectedRemoteOid: f.middle, requestId: "new-from-reconciled" })).valid,
    ).toBe(true)
    expect(await readFile(file, "utf8")).toBe(before)
  })().finally(() => reopened.close())
})

test("source symlinks and excessive object bytes are refused before any remote write", async () => {
  await using f = await fixture()
  await f.publisher.close()
  const limited = await Vcs.Publisher.open(
    { ...f.policy, repositories: [{ ...f.policy.repositories[0], maxBytes: 1 }] },
    f.home,
  )
  await expect(limited.dryRun(f.input)).rejects.toMatchObject({ code: "capacity" })
  await limited.close()
  const objects = join(f.source, ".git", "objects")
  await rename(objects, join(f.directory, "objects"))
  await symlink(join(f.directory, "objects"), objects)
  const reopened = await Vcs.Publisher.open(f.policy, f.home)
  await expect(reopened.dryRun({ ...f.input, requestId: "new-symlink-check" })).rejects.toMatchObject({
    code: "source-invalid",
  })
  await reopened.close()
})

test("a no-hook host grant refuses to bypass a newly configured project hook", async () => {
  await using f = await fixture()
  await f.publisher.close()
  const policy = { ...f.policy, repositories: [{ ...f.policy.repositories[0], checks: { type: "none" as const } }] }
  const publisher = await Vcs.Publisher.open(policy, f.home)
  await (async () => {
    expect((await publisher.dryRun(f.input)).valid).toBe(true)
    await git(f.source, "config", "core.hooksPath", ".githooks")
    await expect(publisher.dryRun({ ...f.input, requestId: "new-hook-check" })).rejects.toMatchObject({
      code: "policy-denied",
    })
  })().finally(() => publisher.close())
})

test("dependency binds use anchored descriptors and untrusted hooks cannot redirect host reads after checks", async () => {
  await using f = await fixture(
    '#!/bin/sh\nset -eu\ntest "$(cat node_modules/value)" = dependency\nif touch node_modules/forbidden 2>/dev/null; then exit 9; fi\nln -sf /home/bill/.ssh/id_ed25519 .githooks/pre-push\n',
  )
  await f.publisher.close()
  const dependencies = join(f.source, "node_modules")
  await mkdir(dependencies)
  await writeFile(join(dependencies, "value"), "dependency\n")
  const profile = f.policy.repositories[0].checks
  if (profile.type !== "hook") throw new Error("expected hook grant")
  const policy = {
    ...f.policy,
    repositories: [{ ...f.policy.repositories[0], checks: { ...profile, dependencies: ["node_modules"] } }],
  }
  const publisher = await Vcs.Publisher.open(policy, f.home)
  await (async () => {
    expect((await publisher.dryRun(f.input)).valid).toBe(true)
    expect(await Bun.file(join(dependencies, "forbidden")).exists()).toBe(false)
    await rename(dependencies, join(f.directory, "dependencies"))
    await symlink(f.directory, dependencies)
    await expect(publisher.dryRun({ ...f.input, requestId: "new-dependency-check" })).rejects.toMatchObject({
      code: "checks-failed",
    })
  })().finally(() => publisher.close())
})

test("missing project hook has a durable checks diagnosis and exact retries never validate again", async () => {
  await using f = await fixture()
  await git(f.source, "rm", ".githooks/pre-push")
  await git(f.source, "commit", "-qm", "remove hook")
  const input = { ...f.input, targetOid: await git(f.source, "rev-parse", "HEAD") }
  await expect(f.publisher.dryRun(input)).rejects.toMatchObject({
    code: "checks-failed",
    diagnostic: {
      reason: "hook-missing",
      stage: "checks",
      expectedPath: ".githooks/pre-push",
      requirement: { kind: "hook", id: "pre-push-hook", cause: "missing" },
    },
  })
  const id = createHash("sha256")
    .update(JSON.stringify([input.project, input.repository, input.sessionID, input.requestId]))
    .digest("hex")
  const before = await f.publisher.status(id)
  expect(before).toMatchObject({ operation: "dry-run", state: "failed", diagnostic: { reason: "hook-missing" } })
  expect(JSON.stringify(before)).not.toContain(f.directory)
  await f.publisher.close()
  const reopened = await Vcs.Publisher.open(f.policy, f.home)
  await (async () => {
    expect(await reopened.status(id)).toEqual(before)
    await expect(reopened.dryRun(input)).rejects.toMatchObject({ diagnostic: { reason: "hook-missing" } })
    await expect(reopened.submit(input)).rejects.toMatchObject({ code: "request-conflict" })
    expect(await git(f.remote, "rev-parse", "main")).toBe(f.base)
  })().finally(() => reopened.close())
})

test("dry-run reports the exact host dependency that is unavailable", async () => {
  await using f = await fixture()
  await f.publisher.close()
  const base = f.policy.repositories[0]
  if (base.checks.type !== "hook") throw new Error("expected hook grant")
  const publisher = await Vcs.Publisher.open({
    ...f.policy,
    repositories: [{ ...base, checks: { ...base.checks, dependencies: ["node_modules"] } }],
  }, f.home)
  await (async () => {
    await expect(publisher.dryRun({ ...f.input, requestId: "missing-dependency-diagnostic" })).rejects.toMatchObject({
      code: "checks-failed",
      diagnostic: {
        reason: "dependency-unavailable",
        expectedPath: "node_modules",
        requirement: { kind: "dependency-directory", id: "node_modules", cause: "missing" },
      },
    })
  })().finally(() => publisher.close())
})

test("preflight reports a missing target hook and host dependency together without admitting a job", async () => {
  await using f = await fixture()
  await f.publisher.close()
  await git(f.source, "rm", ".githooks/pre-push")
  await git(f.source, "commit", "-qm", "remove hook")
  await mkdir(join(f.source, ".githooks"))
  await writeFile(join(f.source, ".githooks/pre-push"), "#!/bin/sh\nexit 0\n", { mode: 0o755 })
  const base = f.policy.repositories[0]
  if (base.checks.type !== "hook") throw new Error("expected hook grant")
  const policy = {
    ...f.policy,
    repositories: [{ ...base, checks: { ...base.checks, dependencies: ["node_modules"] } }],
  }
  const publisher = await Vcs.Publisher.open(policy, f.home)
  await (async () => {
    const result = await publisher.preflight({
      version: 1,
      project: "fixture",
      repository: "fixture",
      ref: "refs/heads/main",
      targetOid: await git(f.source, "rev-parse", "HEAD"),
      expectedRemoteOid: f.base,
    })
    expect(result).toMatchObject({
      mode: "requirements-only",
      remoteHealth: "not-probed",
      executesChecks: false,
      reservesRef: false,
      effectiveChecks: { type: "hook", profile: "host-configured", origin: "repository" },
      requirementsState: "blocked",
      counts: { blocked: 2 },
    })
    expect(result.requirements).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "hook", state: "blocked", cause: "missing", path: ".githooks/pre-push" }),
      expect.objectContaining({ id: "node_modules", state: "blocked", cause: "missing" }),
    ]))
    expect((await readdir(f.policy.stateDirectory)).filter((name) => /^[a-f0-9]{64}$/.test(name))).toEqual([])
    expect(await git(f.remote, "rev-parse", "refs/heads/main")).toBe(f.base)
  })().finally(() => publisher.close())
})

test("preflight never runs the target hook and execution revalidates removed host dependencies", async () => {
  await using f = await fixture('#!/bin/sh\ntouch "$HOME/preflight-marker"\n')
  await f.publisher.close()
  const base = f.policy.repositories[0]
  if (base.checks.type !== "hook") throw new Error("expected hook grant")
  await mkdir(join(f.source, "node_modules"))
  const publisher = await Vcs.Publisher.open({
    ...f.policy,
    repositories: [{ ...base, checks: { ...base.checks, dependencies: ["node_modules"] } }],
  }, f.home)
  await (async () => {
    const result = await publisher.preflight({ version: 1, project: "fixture", repository: "fixture", ref: "refs/heads/main", targetOid: f.target, expectedRemoteOid: f.base })
    expect(result.requirements).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "hook", state: "ready" }),
      expect.objectContaining({ id: "node_modules", state: "ready" }),
    ]))
    expect(await Bun.file(join(f.home, "preflight-marker")).exists()).toBe(false)
    await rm(join(f.source, "node_modules"), { recursive: true })
    await expect(publisher.dryRun({ ...f.input, requestId: "dependency-changed" })).rejects.toMatchObject({
      code: "checks-failed",
      diagnostic: { requirement: { kind: "dependency-directory", id: "node_modules", cause: "missing" } },
    })
    expect(await git(f.remote, "rev-parse", "refs/heads/main")).toBe(f.base)
  })().finally(() => publisher.close())
})

test("preflight with none distinguishes a tracked hook from active host hook configuration", async () => {
  await using f = await fixture()
  await f.publisher.close()
  const base = f.policy.repositories[0]
  const publisher = await Vcs.Publisher.open({
    ...f.policy,
    repositories: [{ ...base, checks: { type: "none" } }],
  }, f.home)
  await (async () => {
    const input = { version: 1, project: "fixture", repository: "fixture", ref: "refs/heads/main", targetOid: f.target, expectedRemoteOid: f.base }
    expect((await publisher.preflight(input)).requirements).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "git-hook-configuration", state: "ready" }),
    ]))
    await git(f.source, "config", "core.hooksPath", ".githooks")
    expect((await publisher.preflight(input)).requirements).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "git-hook-configuration", state: "blocked" }),
    ]))
  })().finally(() => publisher.close())
})

test("preflight classifies invalid host dependencies and Bun without exposing host paths", async () => {
  await using f = await fixture()
  await f.publisher.close()
  const base = f.policy.repositories[0]
  if (base.checks.type !== "hook") throw new Error("expected hook grant")
  await mkdir(join(f.source, "file"))
  await mkdir(join(f.source, "link"))
  await writeFile(join(f.source, "file/node_modules"), "fixture")
  await symlink(f.directory, join(f.source, "link/node_modules"))
  await writeFile(join(f.directory, "bun-invalid"), "fixture", { mode: 0o600 })
  const publisher = await Vcs.Publisher.open({
    ...f.policy,
    repositories: [{ ...base, checks: { ...base.checks, bun: join(f.directory, "bun-invalid"), dependencies: ["file/node_modules", "link/node_modules"] } }],
  }, f.home)
  await (async () => {
    const result = await publisher.preflight({ version: 1, project: "fixture", repository: "fixture", ref: "refs/heads/main", targetOid: f.target, expectedRemoteOid: f.base })
    expect(result.requirementsState).toBe("blocked")
    expect(result.requirements).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "file/node_modules", state: "blocked" }),
      expect.objectContaining({ id: "link/node_modules", state: "blocked" }),
      expect.objectContaining({ id: "bun", state: "blocked", cause: "not-executable" }),
    ]))
    expect(JSON.stringify(result)).not.toContain(f.directory)
  })().finally(() => publisher.close())
})

test("policy backend selects only host-provisioned VCS profiles without changing refs or credentials", async () => {
  await using f = await fixture()
  await f.publisher.close()
  const file = join(f.directory, "vcs-policy.json")
  await writeFile(
    file,
    JSON.stringify({ ...f.policy, checkProfiles: { "project-hook": f.policy.repositories[0].checks } }),
    { mode: 0o600 },
  )
  const publisher = await Vcs.Publisher.open(f.policy, f.home, () => Vcs.loadPolicy(file, f.home))
  const keys = generateKeyPairSync("ed25519")
  const store = await RuntimePolicy.Store.open({
    directory: join(f.directory, "policy-admin"),
    publicKey: keys.publicKey,
    vcs: {
      file,
      load: async (file) => {
        const loaded = await Vcs.loadPolicy(file, f.home)
        Vcs.validatePolicy(loaded, [f.home])
        return {
          stateDirectory: loaded.stateDirectory,
          targets: loaded.repositories.map((repo) => ({
            project: repo.project,
            target: repo.repository,
            values: {
              checks: repo.checks,
              timeoutMs: repo.timeoutMs,
              maxFiles: repo.maxFiles,
              maxBytes: repo.maxBytes,
              maxCommits: repo.maxCommits,
            },
          })),
        }
      },
      reload: () => publisher.capabilities(),
      validateUpdate: async (file) => {
        const loaded = await Vcs.loadPolicy(file, f.home)
        await Vcs.validateChecks(loaded.repositories[0], loaded.stateDirectory)
      },
    },
  })
  const selection = {
    version: 1 as const,
    family: "vcs" as const,
    scope: "project" as const,
    project: "fixture",
    target: "fixture",
  }
  const envelope = (action: "get" | "update", input: unknown, id: string) =>
    RuntimePolicyAuthorization.issue(keys.privateKey, action, input, {
      selection,
      sessionID: "ses_fixture",
      requestId: RuntimePolicyAuthorization.hash(id),
    })
  const get = async () =>
    Schema.decodeUnknownSync(RuntimePolicySchema.View)(await store.execute("get", envelope("get", selection, "get")))
  await (async () => {
    const before = await get()
    expect(before.values.checksProfile).toBe("project-hook")
    expect(JSON.stringify(before)).not.toContain(f.directory)
    const update = {
      ...selection,
      expectedRevision: before.persistedRevision,
      set: { checksProfile: "none" },
      reset: [],
    }
    expect(await store.execute("update", envelope("update", update, "none"))).toMatchObject({ state: "applied" })
    expect((await get()).values.checksProfile).toBe("none")
    const saved = await Bun.file(file).json()
    expect(saved.repositories[0].authentication).toEqual(f.policy.repositories[0].authentication)
    expect(saved.repositories[0].refs).toEqual(f.policy.repositories[0].refs)
    expect(saved.repositories[0].checks).toEqual({ type: "none" })
    await git(f.source, "config", "core.hooksPath", ".githooks")
    const current = await get()
    await expect(
      store.execute(
        "update",
        envelope("update", { ...update, expectedRevision: current.persistedRevision }, "incompatible-none"),
      ),
    ).rejects.toMatchObject({ code: "policy-denied" })
    expect(await git(f.remote, "rev-parse", "main")).toBe(f.base)
  })().finally(() => publisher.close())
})
