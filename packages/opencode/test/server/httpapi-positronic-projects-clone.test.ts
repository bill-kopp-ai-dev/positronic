import { afterAll, beforeAll, expect, test } from "bun:test"
import { spawnSync } from "node:child_process"
import { mkdtemp, rm, symlink } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect } from "effect"
import { Flag } from "@positronic/opencode-core/flag/flag"
import { Projects } from "@positronic/projects"
import { AppRuntime } from "../../src/effect/app-runtime"
import { Server } from "../../src/server/server"
import { disposeAllInstances } from "../fixture/fixture"

let listener: Awaited<ReturnType<typeof Server.listen>>
let projectService: Projects.Interface
let temp: string
let projectRoot: string
let cloneName: string
const auth = { username: "opencode", password: "clone-http-secret" }
const originalAuth = {
  flagPassword: Flag.OPENCODE_SERVER_PASSWORD,
  envPassword: process.env.OPENCODE_SERVER_PASSWORD,
}

async function request(path: string, body: unknown, authorization = `Basic ${btoa(`${auth.username}:${auth.password}`)}`) {
  return fetch(new URL(`/experimental/positronic/projects/${path}`, listener.url), {
    method: "POST",
    headers: {
      "x-opencode-directory": process.env.POSITRONIC_HOME!,
      "content-type": "application/json",
      authorization,
    },
    body: JSON.stringify(body),
  })
}

beforeAll(async () => {
  Flag.OPENCODE_SERVER_PASSWORD = auth.password
  process.env.OPENCODE_SERVER_PASSWORD = auth.password
  temp = await mkdtemp(join(tmpdir(), "positronic-project-clone-http-"))
  const remote = join(temp, "remote.git")
  const initialized = spawnSync("git", ["init", "--bare", remote], { encoding: "utf8" })
  if (initialized.status !== 0) throw new Error(initialized.stderr)
  const projects = await AppRuntime.runPromise(Projects.Service)
  projectService = projects
  cloneName = `clone-http-${crypto.randomUUID().slice(0, 8)}`
  const created = await AppRuntime.runPromise(projects.create({ name: `analyze-http-${crypto.randomUUID().slice(0, 8)}` }))
  projectRoot = created.projectRoot
  listener = await Server.listen({ hostname: "127.0.0.1", port: 0 })
})

afterAll(async () => {
  await listener?.stop(true)
  if (projectRoot) await AppRuntime.runPromise(projectService.delete(projectRoot).pipe(Effect.ignore))
  if (cloneName) await AppRuntime.runPromise(projectService.delete(cloneName).pipe(Effect.ignore))
  await rm(temp, { recursive: true, force: true })
  await disposeAllInstances()
  Flag.OPENCODE_SERVER_PASSWORD = originalAuth.flagPassword
  if (originalAuth.envPassword === undefined) delete process.env.OPENCODE_SERVER_PASSWORD
  else process.env.OPENCODE_SERVER_PASSWORD = originalAuth.envPassword
})

test("clone HTTP returns summary and maps exists and invalid URL errors", async () => {
  const url = `file://${join(temp, "remote.git")}`
  const cloned = await request("clone", { url, name: cloneName, skipBootstrap: true })
  expect(cloned.status).toBe(200)
  expect(await cloned.json()).toMatchObject({ name: cloneName, projectRoot: expect.any(String), git: true })

  const duplicate = await request("clone", { url, name: cloneName, skipBootstrap: true })
  expect(duplicate.status).toBe(409)

  const invalid = await request("clone", { url: "not a git url", name: `${cloneName}-invalid` })
  expect(invalid.status).toBe(400)
})

test("clone analyze HTTP preserves missing fallback and confines paths to registry children", async () => {
  const existing = await request("clone/analyze", { projectRoot })
  expect(existing.status).toBe(200)
  expect(await existing.json()).toMatchObject({ defaultBranch: "main", remoteUrl: "(no origin)" })

  const missing = await request("clone/analyze", { projectRoot: join(join(projectRoot, ".."), "missing-project") })
  expect(missing.status).toBe(200)
  expect(await missing.json()).toMatchObject({ defaultBranch: "main", remoteUrl: "(no origin)" })

  const outside = await request("clone/analyze", { projectRoot: temp })
  expect(outside.status).toBe(400)

  const linked = join(projectRoot, "..", "linked-project")
  await symlink(temp, linked)
  const symlinked = await request("clone/analyze", { projectRoot: linked })
  expect(symlinked.status).toBe(400)
  await rm(linked)

  const denied = await request("clone/analyze", { projectRoot }, "Bearer invalid-token")
  expect(denied.status).toBe(401)

})
