import { expect, test } from "bun:test"
import { Effect, Layer } from "effect"
import { access, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { FSUtil } from "@positronic/opencode-core/fs-util"
import { Capsule, Paths } from "@positronic/projects"
import { LayerNode } from "@positronic/runtime/layer-node"
import { ManagedServers } from "../src/managed"
import { MaintenanceJobs } from "../src/maintenance"
import { registryPath } from "../src/paths"

const filesystem: Layer.Layer<FSUtil.Service, never, never> = LayerNode.compile(FSUtil.node)

async function fixture() {
  const directory = await mkdtemp(join(tmpdir(), "mcp-maintenance-"))
  const home = join(directory, "home")
  const source = join(directory, "source")
  await mkdir(home)
  await mkdir(source)
  for (const args of [
    ["init", "-q"],
    [
      "-c",
      "user.name=fixture",
      "-c",
      "user.email=fixture@example.invalid",
      "commit",
      "--allow-empty",
      "-qm",
      "fixture",
    ],
  ]) {
    const child = Bun.spawn(["git", "-C", source, ...args], { stdout: "ignore", stderr: "ignore" })
    expect(await child.exited).toBe(0)
  }
  const managed = new ManagedServers({ home, projects: directory, source: { home: "env", projects: "env" } })
  const policy: MaintenanceJobs.Policy = {
    stateDirectory: join(directory, "private"),
    recipes: [
      {
        project: "fixture",
        id: "canonical",
        serverId: "fixture",
        hostRoot: source,
        agentRoot: "/projects/fixture",
        dockerfile: "Dockerfile",
        platform: "linux/amd64",
        buildArgs: {},
        network: "none",
        timeoutMs: 1000,
        maxFiles: 100,
        maxBytes: 1024 * 1024,
        rejectSeverities: ["HIGH", "CRITICAL"],
      },
    ],
  }
  const jobs = await MaintenanceJobs.Maintenance.open(policy, managed, home)
  return {
    directory,
    source,
    home,
    jobs,
    policy,
    managed,
    async [Symbol.asyncDispose]() {
      await jobs.close()
      await rm(directory, { recursive: true, force: true })
    },
  }
}

test("maintenance grants cannot store host authority in agent-owned HOME or project", async () => {
  await using f = await fixture()
  for (const stateDirectory of [join(f.home, "jobs"), join(f.source, "jobs")])
    await expect(
      MaintenanceJobs.Maintenance.open({ ...f.policy, stateDirectory }, f.managed, f.home),
    ).rejects.toMatchObject({ code: "policy-denied" })
  expect((await f.jobs.capabilities()).recipes).toEqual([
    {
      project: "fixture",
      recipe: "canonical",
      serverId: "fixture",
      association: { state: "verified", serverId: "fixture" },
      agentRoot: "/projects/fixture",
      buildAvailable: true,
      scanGate: ["HIGH", "CRITICAL"],
      effectiveRecipe: MaintenanceJobs.effectiveRecipe(f.policy.recipes[0]),
    },
  ])
})

test("generic project recipes announce build and scan without an MCP server association", async () => {
  await using f = await fixture()
  const policy: MaintenanceJobs.Policy = {
    ...f.policy,
    recipes: f.policy.recipes.map(({ serverId: _, ...recipe }) => recipe),
  }
  const jobs = await MaintenanceJobs.Maintenance.open(policy, f.managed, f.home)
  expect((await jobs.capabilities()).recipes).toEqual([
    {
      project: "fixture",
      recipe: "canonical",
      association: { state: "not-configured" },
      agentRoot: "/projects/fixture",
      buildAvailable: true,
      scanGate: ["HIGH", "CRITICAL"],
      effectiveRecipe: MaintenanceJobs.effectiveRecipe(policy.recipes[0]),
    },
  ])
  await jobs.close()
})

test("registered project recipes refresh from the Projects registry without an MCP association", async () => {
  await using f = await fixture()
  const projects = join(f.directory, "Projects")
  const root = join(projects, "registered")
  const paths = Paths.resolvePositronicPaths({
    HOME: f.directory,
    POSITRONIC_HOME: f.home,
    POSITRONIC_PROJECTS: f.directory,
  })
  await Effect.runPromise(Capsule.createCapsule({ projectRoot: root }).pipe(Effect.provide(filesystem)))
  await writeFile(join(root, "Dockerfile"), "FROM scratch\n")
  await writeFile(join(root, ".dockerignore"), ".env\n")
  const policyFile = join(f.directory, "maintenance-policy.json")
  await writeFile(
    policyFile,
    JSON.stringify({
      stateDirectory: join(f.directory, "dynamic-images"),
      recipes: [],
      registeredProjects: {
        dockerfile: "Dockerfile",
        projectRootTranslation: { hostRoot: projects, agentRoot: "/workspace/Projects" },
        platform: "linux/amd64",
        buildArgs: {},
        network: "none",
        timeoutMs: 10_000,
        maxFiles: 100,
        maxBytes: 1_000_000,
        rejectSeverities: ["HIGH", "CRITICAL"],
      },
    }),
    { mode: 0o600 },
  )
  const first = await MaintenanceJobs.loadPolicy(policyFile, f.home, paths)
  expect(first.recipes.map((recipe) => recipe.project)).toEqual(["registered"])
  expect(first.recipes[0]?.agentRoot).toBe("/workspace/Projects/registered")
  const jobs = await MaintenanceJobs.Maintenance.open(first, f.managed, f.home, () =>
    MaintenanceJobs.loadPolicy(policyFile, f.home, paths),
  )
  const secondRoot = join(projects, "registered-later")
  await Effect.runPromise(Capsule.createCapsule({ projectRoot: secondRoot }).pipe(Effect.provide(filesystem)))
  await writeFile(join(secondRoot, "Dockerfile"), "FROM scratch\n")
  await writeFile(join(secondRoot, ".dockerignore"), ".env\n")
  const refreshed = await jobs.capabilities()
  expect(refreshed.recipes.map((recipe) => recipe.project).toSorted()).toEqual(["registered", "registered-later"])
  expect(refreshed.recipes.find((recipe) => recipe.project === "registered-later")?.agentRoot).toBe(
    "/workspace/Projects/registered-later",
  )
  expect(refreshed.recipes.every((recipe) => recipe.serverId === undefined)).toBe(true)
  await rm(join(secondRoot, "Dockerfile"))
  expect((await jobs.capabilities()).recipes.find((recipe) => recipe.project === "registered-later")).toMatchObject({
    buildAvailable: false,
  })
  await expect(
    jobs.submit({
      project: "registered-later",
      recipe: "canonical",
      directory: "/workspace/Projects/registered-later",
      sessionID: "ses_fixture",
      requestId: "no-build",
    }),
  ).rejects.toMatchObject({ code: "policy-denied" })
  await jobs.close()
})

test("scan existing images requires an exact managed server or project association and keeps authorization build-only", async () => {
  await using f = await fixture()
  const imageId = `sha256:${"c".repeat(64)}`
  const projectKey = Paths.projectKeyForPath(f.source)
  await Effect.runPromise(Capsule.createCapsule({ projectRoot: f.source }).pipe(Effect.provide(filesystem)))
  await mkdir(join(f.home, "mcp"), { recursive: true })
  await writeFile(
    registryPath({ home: f.home, projects: f.directory, source: { home: "env", projects: "env" } }),
    JSON.stringify({
      schemaVersion: 2,
      servers: [
        {
          id: "fixture",
          displayName: "Fixture",
          description: "",
          version: "1",
          source: { type: "local-image", imageId },
          transport: "stdio",
          activated: false,
          scope: "global",
          allowedProjects: [],
          revision: 1,
        },
      ],
    }),
    { mode: 0o600 },
  )
  const bin = join(f.directory, "bin")
  await mkdir(bin)
  await writeFile(
    join(bin, "trivy"),
    '#!/bin/sh\nif [ "$1" = "--version" ]; then printf "%s\\n" "Version: 0.76.1" "Vulnerability DB:" "  Version: 2" "  UpdatedAt: 2026-11-07T06:54:25Z" "  NextUpdate: 2026-11-08T06:54:25Z" "  DownloadedAt: 2026-11-07T13:20:54Z"; exit 0; fi\nif [ "$1" = "image" ]; then case "$*" in *"--format json"*) echo \'{"Results":[]}\' ;; *) echo \'{"bomFormat":"CycloneDX"}\' ;; esac; exit 0; fi\nexit 2\n',
    { mode: 0o700 },
  )
  const previousPath = process.env.PATH
  process.env.PATH = `${bin}:${previousPath}`
  try {
    const scanOnly = await MaintenanceJobs.Maintenance.open(
      { ...f.policy, recipes: f.policy.recipes.map((recipe) => ({ ...recipe, buildAvailable: false })) },
      f.managed,
      f.home,
    )
    await expect(
      f.jobs.scanExisting({
        project: "fixture",
        recipe: "canonical",
        imageId: `sha256:${"b".repeat(64)}`,
        sessionID: "ses_fixture",
        requestId: "scan-unassociated",
      }),
    ).rejects.toMatchObject({ code: "policy-denied" })
    const requestId = "scan-existing-image"
    const job = await scanOnly.scanExisting({
      project: "fixture",
      recipe: "canonical",
      imageId,
      sessionID: "ses_fixture",
      requestId,
    })
    const deadline = Date.now() + 5_000
    while (!["succeeded", "failed", "cancelled", "interrupted"].includes(scanOnly.status(job.id).state)) {
      if (Date.now() > deadline) throw new Error("existing image scan did not settle")
      await Bun.sleep(10)
    }
    expect(scanOnly.status(job.id)).toMatchObject({
      operation: "scan",
      state: "succeeded",
      imageId,
      findings: 0,
      gate: ["HIGH", "CRITICAL"],
      scannerVersion: "0.76.1",
      vulnerabilityDbVersion: 2,
      vulnerabilityDbUpdatedAt: "2026-11-07T06:54:25Z",
      vulnerabilityDbNextUpdate: "2026-11-08T06:54:25Z",
      scanSha256: expect.any(String),
      sbomSha256: expect.any(String),
    })
    await expect(scanOnly.authorize(job.id)).rejects.toMatchObject({ code: "policy-denied" })
    await expect(scanOnly.remove(job.id)).rejects.toMatchObject({ code: "policy-denied" })
    await scanOnly.close()
    const restarted = await MaintenanceJobs.Maintenance.open(f.policy, f.managed, f.home)
    expect(restarted.status(job.id)).toMatchObject({
      operation: "scan",
      imageId,
      gate: ["HIGH", "CRITICAL"],
      scannerVersion: "0.76.1",
      vulnerabilityDbVersion: 2,
      vulnerabilityDbUpdatedAt: "2026-11-07T06:54:25Z",
    })
    await restarted.close()
    const history = await MaintenanceJobs.Maintenance.open(
      { ...f.policy, recipes: [] },
      f.managed,
      f.home,
      async () => {
        throw new Error("policy unavailable")
      },
    )
    expect(
      (
        await history.scanExisting({
          project: "fixture",
          recipe: "canonical",
          imageId,
          sessionID: "ses_fixture",
          requestId,
        })
      ).id,
    ).toBe(job.id)
    expect((await history.cancel(job.id)).state).toBe("succeeded")
    await history.close()
  } finally {
    if (previousPath === undefined) delete process.env.PATH
    else process.env.PATH = previousPath
  }
})

test("durable admission deduplicates retries, denies unknown recipes and does not authorize failed work", async () => {
  await using f = await fixture()
  const input = {
    project: "fixture",
    recipe: "canonical",
    sessionID: "ses_fixture",
    requestId: "request-one",
    directory: "/projects/fixture",
  }
  await expect(f.jobs.submit({ ...input, recipe: "unknown" })).rejects.toMatchObject({ code: "policy-denied" })
  await expect(f.jobs.submit({ ...input, argv: ["docker", "run", "--privileged"] })).rejects.toThrow()
  const first = await f.jobs.submit(input)
  expect((await f.jobs.submit(input)).id).toBe(first.id)
  await expect(f.jobs.submit({ ...input, directory: "/projects/other" })).rejects.toMatchObject({
    code: "request-conflict",
  })
  // Missing Dockerfile fails before Engine access; close settles the real job.
  await f.jobs.close()
  expect(["failed", "cancelled"]).toContain(f.jobs.status(first.id).state)
  await expect(f.jobs.authorize(first.id)).rejects.toMatchObject({ code: "policy-denied" })
  const restarted = await MaintenanceJobs.Maintenance.open(f.policy, f.managed, f.home)
  expect(restarted.status(first.id).id).toBe(first.id)
  expect((await restarted.submit(input)).id).toBe(first.id)
  await restarted.close()
  const receiptFile = join(f.policy.stateDirectory, first.id, "receipt.json")
  const legacy = await Bun.file(receiptFile).json()
  delete legacy.operation
  delete legacy.projectKey
  delete legacy.imageName
  delete legacy.imageResolution
  delete legacy.localBases
  await writeFile(receiptFile, JSON.stringify(legacy), { mode: 0o600 })
  const original = await readFile(receiptFile, "utf8")
  const history = await MaintenanceJobs.Maintenance.open({ ...f.policy, recipes: [] }, f.managed, f.home)
  expect(history.status(first.id).operation).toBe("build")
  expect(history.status(first.id).imageResolution).toBe("legacy")
  expect((await history.submit(input)).id).toBe(first.id)
  expect(await readFile(receiptFile, "utf8")).toBe(original)
  await history.close()
})

test("snapshot rejects symlink escapes before build", async () => {
  await using f = await fixture()
  await writeFile(join(f.source, ".dockerignore"), ".env\n")
  await symlink("/etc/passwd", join(f.source, "Dockerfile"))
  const job = await f.jobs.submit({
    project: "fixture",
    recipe: "canonical",
    sessionID: "ses_fixture",
    requestId: "symlink",
    directory: "/projects/fixture",
  })
  // Execute the admitted snapshot, then inspect the terminal durable result.
  await new Promise<void>((resolve, reject) => {
    const deadline = Date.now() + 5000
    const poll = () => {
      if (f.jobs.status(job.id).state === "failed") return resolve()
      if (Date.now() > deadline) return reject(new Error("snapshot never settled"))
      setTimeout(poll, 10)
    }
    poll()
  })
  expect(f.jobs.status(job.id).imageId).toBeUndefined()
  await expect(f.jobs.authorize(job.id)).rejects.toMatchObject({ code: "policy-denied" })
})

test("two generic projects build snapshots and retain failed scan evidence without rebuilding", async () => {
  await using first = await fixture()
  await using second = await fixture()
  const bin = join(first.directory, "bin")
  await mkdir(bin)
  await writeFile(
    join(bin, "docker"),
    `#!/bin/sh
if [ "$1" = info ]; then echo fixture-engine; exit 0; fi
if [ "$1 $2" = 'buildx inspect' ]; then echo 'Driver: docker'; exit 0; fi
if [ "$1 $2" = 'image inspect' ]; then
  for ref do :; done
  ref="\${ref%@*}"
  if [ -f "$HOME/\${ref##*:}.loaded" ]; then
    echo '{"hasOnBuild":false,"imageId":"sha256:${"d".repeat(64)}","configDigest":"sha256:${"d".repeat(64)}","manifestDigest":"sha256:${"e".repeat(64)}","manifestMediaType":"application/vnd.oci.image.manifest.v1+json","platform":"linux/amd64"}'
    exit 0
  fi
  echo 'No such image: fixture' >&2; exit 1
fi
while [ "$#" -gt 0 ]; do
  case "$1" in
    --iidfile) shift; iid="$1" ;;
    --metadata-file) shift; metadata="$1" ;;
    --tag) shift; tag="$1" ;;
  esac
  shift
done
printf '%s' 'sha256:${"d".repeat(64)}' > "$iid"
echo '{"containerimage.digest":"sha256:${"e".repeat(64)}","containerimage.descriptor":{"digest":"sha256:${"e".repeat(64)}","mediaType":"application/vnd.oci.image.manifest.v1+json"}}' > "$metadata"
touch "$HOME/\${tag##*:}.loaded"
exit 0
`,
    { mode: 0o700 },
  )
  const scanner = join(bin, "trivy")
  await writeFile(
    scanner,
    `#!/bin/sh
if [ "$1" = --version ]; then echo 'Version: fixture'; exit 0; fi
case "$*" in
  *'--format json'*) echo '{"Results":[]}' ;;
  *) echo '{"bomFormat":"CycloneDX"}' ;;
esac
`,
    { mode: 0o700 },
  )
  for (const source of [first.source, second.source]) {
    await writeFile(join(source, "Dockerfile"), "FROM scratch\n")
    await writeFile(join(source, ".dockerignore"), ".env\n")
    await writeFile(join(source, "included.txt"), "tracked input\n")
    const add = Bun.spawn(["git", "-C", source, "add", "."], { stdout: "ignore", stderr: "ignore" })
    expect(await add.exited).toBe(0)
    const commit = Bun.spawn(
      [
        "git",
        "-C",
        source,
        "-c",
        "user.name=fixture",
        "-c",
        "user.email=fixture@example.invalid",
        "commit",
        "-qm",
        "build inputs",
      ],
      { stdout: "ignore", stderr: "ignore" },
    )
    expect(await commit.exited).toBe(0)
  }
  await writeFile(join(first.source, "AGENTS.md"), "fixture-only instruction file\n")
  const addAgents = Bun.spawn(["git", "-C", first.source, "add", "AGENTS.md"], {
    stdout: "ignore",
    stderr: "ignore",
  })
  expect(await addAgents.exited).toBe(0)
  const commitAgents = Bun.spawn(
    [
      "git",
      "-C",
      first.source,
      "-c",
      "user.name=fixture",
      "-c",
      "user.email=fixture@example.invalid",
      "commit",
      "-qm",
      "root instructions",
    ],
    { stdout: "ignore", stderr: "ignore" },
  )
  expect(await commitAgents.exited).toBe(0)
  const policy: MaintenanceJobs.Policy = {
    stateDirectory: join(first.directory, "multi"),
    recipes: [first, second].flatMap((f, index) =>
      f.policy.recipes.map(({ serverId: _, ...recipe }) => ({ ...recipe, project: `project-${index}` })),
    ),
  }
  const jobs = await MaintenanceJobs.Maintenance.open(policy, first.managed, first.home)
  const previousPath = process.env.PATH
  process.env.PATH = `${bin}:${previousPath}`
  const settled = async (id: string) => {
    const deadline = Date.now() + 5000
    while (["queued", "running"].includes(jobs.status(id).state)) {
      if (Date.now() > deadline) throw new Error("image job did not settle")
      await Bun.sleep(10)
    }
    return jobs.status(id)
  }
  try {
    for (const recipe of policy.recipes) {
      const job = await jobs.submit({
        project: recipe.project,
        recipe: recipe.id,
        directory: recipe.agentRoot,
        sessionID: "ses_build",
        requestId: "build",
      })
      expect(await settled(job.id)).toMatchObject({
        operation: "build",
        state: "succeeded",
        dirty: false,
        contextSha256: expect.any(String),
        imageId: `sha256:${"d".repeat(64)}`,
      })
      await expect(jobs.authorize(job.id)).rejects.toMatchObject({ code: "policy-denied" })
    }
    await writeFile(join(first.source, "Dockerfile"), "FROM scratch\n# modified\n")
    const dirtyBuild = await jobs.submit({
      project: "project-0",
      recipe: "canonical",
      directory: policy.recipes[0].agentRoot,
      sessionID: "ses_build",
      requestId: "modified-source",
    })
    expect(await settled(dirtyBuild.id)).toMatchObject({ operation: "build", state: "succeeded", dirty: true })
    await writeFile(join(first.source, "Dockerfile"), "FROM scratch\n")
    await rm(join(first.source, "included.txt"))
    const deletedBuild = await jobs.submit({
      project: "project-0",
      recipe: "canonical",
      directory: policy.recipes[0].agentRoot,
      sessionID: "ses_build",
      requestId: "deleted-source",
    })
    expect(await settled(deletedBuild.id)).toMatchObject({ operation: "build", state: "succeeded", dirty: true })
    await writeFile(
      scanner,
      `#!/bin/sh
if [ "$1" = --version ]; then echo 'Version: fixture'; exit 0; fi
case "$*" in
  *'--format json'*) echo '{"Results":[{"Vulnerabilities":[{"Severity":"HIGH"}]}]}'; exit 1 ;;
  *) echo '{"bomFormat":"CycloneDX"}' ;;
esac
`,
      { mode: 0o700 },
    )
    const scan = await jobs.scanExisting({
      project: "project-0",
      recipe: "canonical",
      imageId: `sha256:${"d".repeat(64)}`,
      sessionID: "ses_build",
      requestId: "rescan",
    })
    expect(await settled(scan.id)).toMatchObject({
      operation: "scan",
      state: "failed",
      findings: 1,
      scanSha256: expect.any(String),
      sbomSha256: expect.any(String),
    })
  } finally {
    await jobs.close()
    if (previousPath === undefined) delete process.env.PATH
    else process.env.PATH = previousPath
  }
})

test("snapshot never executes worktree Git clean filters on the host", async () => {
  await using f = await fixture()
  await writeFile(join(f.source, ".gitattributes"), "evidence filter=hostescape\n")
  await writeFile(join(f.source, "evidence"), "original")
  for (const args of [
    ["add", "."],
    ["-c", "user.name=fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "tracked"],
    ["config", "filter.hostescape.clean", `touch ${join(f.directory, "hostescape")}`],
  ]) {
    const child = Bun.spawn(["git", "-C", f.source, ...args], { stdout: "ignore", stderr: "ignore" })
    expect(await child.exited).toBe(0)
  }
  await writeFile(join(f.source, "evidence"), "changed")
  const job = await f.jobs.submit({
    project: "fixture",
    recipe: "canonical",
    sessionID: "ses_fixture",
    requestId: "filter",
    directory: "/projects/fixture",
  })
  await new Promise<void>((resolve, reject) => {
    const deadline = Date.now() + 5000
    const poll = () => {
      if (f.jobs.status(job.id).state === "failed") return resolve()
      if (Date.now() > deadline) return reject(new Error("snapshot never settled"))
      setTimeout(poll, 10)
    }
    poll()
  })
  expect(
    await access(join(f.directory, "hostescape")).then(
      () => true,
      () => false,
    ),
  ).toBe(false)
})

test("a changed recipe after snapshot blocks the first Engine effect", async () => {
  await using f = await fixture()
  await writeFile(join(f.source, "Dockerfile"), "FROM scratch\n")
  await writeFile(join(f.source, ".dockerignore"), ".env\n")
  let reads = 0
  const jobs = await MaintenanceJobs.Maintenance.open(f.policy, f.managed, f.home, async () => {
    reads += 1
    return reads < 3 ? f.policy : { ...f.policy, recipes: [] }
  })
  try {
    const job = await jobs.submit({
      project: "fixture",
      recipe: "canonical",
      directory: "/projects/fixture",
      sessionID: "ses_fixture",
      requestId: "revoke",
    })
    const deadline = Date.now() + 5000
    while (["queued", "running"].includes(jobs.status(job.id).state)) {
      if (Date.now() > deadline) throw new Error("revoked job did not settle")
      await Bun.sleep(10)
    }
    expect(jobs.status(job.id)).toMatchObject({ state: "failed", code: "policy-denied", phase: "engine", events: [] })
    expect(jobs.status(job.id).imageId).toBeUndefined()
  } finally {
    await jobs.close()
  }
})

test("build failure exposes safe segmented diagnosis and preserves recipe evidence after refresh/restart", async () => {
  await using f = await fixture()
  await writeFile(join(f.source, "Dockerfile"), "FROM scratch\n")
  await writeFile(join(f.source, ".dockerignore"), ".env\n")
  const bin = join(f.directory, "diagnostic-bin")
  await mkdir(bin)
  await writeFile(
    join(bin, "docker"),
    '#!/bin/sh\nif [ "$1" = info ]; then echo engine; exit 0; fi\nif [ "$1 $2" = "buildx inspect" ]; then echo "Driver: docker"; exit 0; fi\nif [ "$1 $2" = "image inspect" ]; then echo "No such image: fixture" >&2; exit 1; fi\nprintf "temporary failure in name resol" >&2\nprintf "ution SYNTHETIC_" >&2\nprintf "PRIVATE_TOKEN\\n" >&2\nexit 19\n',
    { mode: 0o700 },
  )
  const previousPath = process.env.PATH
  process.env.PATH = `${bin}:${previousPath}`
  await (async () => {
    const job = await f.jobs.submit({
      project: "fixture",
      recipe: "canonical",
      sessionID: "ses_fixture",
      requestId: "diagnostic",
      directory: "/projects/fixture",
    })
    const deadline = Date.now() + 10000
    while (["queued", "running"].includes(f.jobs.status(job.id).state) && Date.now() < deadline) await Bun.sleep(10)
    const result = f.jobs.status(job.id)
    expect(result).toMatchObject({
      state: "failed",
      phase: "build",
      exitCode: 19,
      diagnostic: { reason: "name-resolution-failed", stage: "build" },
      effectiveRecipe: { network: "none" },
    })
    expect(JSON.stringify(result)).not.toContain("PRIVATE_TOKEN")
    expect(await readFile(join(f.policy.stateDirectory, job.id, "receipt.json"), "utf8")).not.toContain("PRIVATE_TOKEN")
    await f.jobs.close()
    const changed = {
      ...f.policy,
      recipes: f.policy.recipes.map((recipe) => ({ ...recipe, network: "default" as const })),
    }
    const reopened = await MaintenanceJobs.Maintenance.open(changed, f.managed, f.home)
    expect(reopened.status(job.id).effectiveRecipe?.network).toBe("none")
    expect((await reopened.capabilities()).recipes[0].effectiveRecipe.network).toBe("default")
    await reopened.close()
  })().finally(() => {
    if (previousPath === undefined) delete process.env.PATH
    else process.env.PATH = previousPath
  })
})
