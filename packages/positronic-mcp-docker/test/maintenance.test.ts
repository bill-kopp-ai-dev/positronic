import { expect, test } from "bun:test"
import { access, mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { ManagedServers } from "../src/managed"
import { MaintenanceJobs } from "../src/maintenance"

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
  expect(f.jobs.capabilities().recipes).toEqual([
    {
      project: "fixture",
      recipe: "canonical",
      serverId: "fixture",
      agentRoot: "/projects/fixture",
      scanGate: ["HIGH", "CRITICAL"],
    },
  ])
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
