import { afterAll, beforeAll, expect, test } from "bun:test"
import { mkdir, rm } from "node:fs/promises"
import { join } from "node:path"
import { Effect } from "effect"
import { Flag } from "@positronic/opencode-core/flag/flag"
import { ModelV2 } from "@opencode-ai/core/model"
import { ProviderV2 } from "@opencode-ai/core/provider"
import { Projects } from "@positronic/projects"
import { AppRuntime } from "../../src/effect/app-runtime"
import { InstanceRef } from "../../src/effect/instance-ref"
import { Session } from "../../src/session/session"
import { Server } from "../../src/server/server"
import { disposeAllInstances, provideTestInstance } from "../fixture/fixture"

let listener: Awaited<ReturnType<typeof Server.listen>>
let projects: Projects.Interface
let alpha: Projects.ProjectSummary
let beta: Projects.ProjectSummary
let broken: string
const auth = { username: "opencode", password: "project-slash-secret" }
const originalAuth = {
  flagPassword: Flag.OPENCODE_SERVER_PASSWORD,
  envPassword: process.env.OPENCODE_SERVER_PASSWORD,
}

async function session() {
  return provideTestInstance({
    directory: alpha.projectRoot,
    fn: (instance) =>
      AppRuntime.runPromise(
        Session.Service.use((sessions) =>
          sessions.create({
            title: "project slash",
            agent: "build",
            model: { providerID: ProviderV2.ID.make("test"), id: ModelV2.ID.make("test-model") },
          }),
        ).pipe(Effect.provideService(InstanceRef, instance)),
      ),
  })
}

async function remoteSession() {
  const response = await fetch(new URL("/session", listener.url), {
    method: "POST",
    headers: {
      "x-opencode-directory": alpha.projectRoot,
      "content-type": "application/json",
      authorization: `Basic ${btoa(`${auth.username}:${auth.password}`)}`,
    },
    body: JSON.stringify({
      title: "remote project slash",
      agent: "build",
      model: { providerID: "test", id: "test-model" },
    }),
  })
  expect(response.status).toBe(200)
  return (await response.json()) as { id: string }
}

function request(sessionID: string, command: string, argumentsText: string, local = false) {
  const input = new Request(new URL(`/session/${sessionID}/command`, listener.url), {
    method: "POST",
    headers: {
      "x-opencode-directory": alpha.projectRoot,
      "content-type": "application/json",
      ...(local ? {} : { authorization: `Basic ${btoa(`${auth.username}:${auth.password}`)}` }),
    },
    body: JSON.stringify({ command, arguments: argumentsText }),
  })
  if (local) return Server.fetchLocal(input)
  return fetch(input)
}

async function responseText(response: Response) {
  const result = (await response.json()) as { parts: Array<{ type: string; text?: string }> }
  return result.parts.find((part) => part.type === "text")?.text ?? ""
}

beforeAll(async () => {
  Flag.OPENCODE_SERVER_PASSWORD = auth.password
  process.env.OPENCODE_SERVER_PASSWORD = auth.password
  projects = await AppRuntime.runPromise(Projects.Service)
  alpha = await AppRuntime.runPromise(projects.create({ name: `slash-alpha-${crypto.randomUUID().slice(0, 8)}` }))
  beta = await AppRuntime.runPromise(projects.create({ name: `slash-beta-${crypto.randomUUID().slice(0, 8)}` }))
  broken = join(process.env.POSITRONIC_PROJECTS!, "Projects", `slash-broken-${crypto.randomUUID().slice(0, 8)}`)
  await mkdir(broken, {
    recursive: true,
  })
  listener = await Server.listen({ hostname: "127.0.0.1", port: 0 })
})

afterAll(async () => {
  await listener?.stop(true)
  await AppRuntime.runPromise(projects.close(alpha.projectKey).pipe(Effect.ignore))
  await AppRuntime.runPromise(projects.close(beta.projectKey).pipe(Effect.ignore))
  await AppRuntime.runPromise(projects.delete(alpha.projectKey).pipe(Effect.ignore))
  await AppRuntime.runPromise(projects.delete(beta.projectKey).pipe(Effect.ignore))
  await rm(broken, { recursive: true, force: true })
  await disposeAllInstances()
  Flag.OPENCODE_SERVER_PASSWORD = originalAuth.flagPassword
  if (originalAuth.envPassword === undefined) delete process.env.OPENCODE_SERVER_PASSWORD
  else process.env.OPENCODE_SERVER_PASSWORD = originalAuth.envPassword
})

test("projects-list uses the active registry and preserves unreadable entries", async () => {
  const created = await remoteSession()
  const response = await request(created.id, "projects-list", "")
  expect(response.status).toBe(200)
  const text = await responseText(response)
  expect(text).toContain(`**${alpha.name}**`)
  expect(text).toContain(new Date(alpha.createdAt).toISOString())
  expect(text).toContain(`confiança: ${alpha.trust}`)
  expect(text).toContain(alpha.projectKey)
  expect(text).toContain(beta.projectRoot)
  expect(text).toContain("slash-broken-")
  expect(text).toContain("Avisos: cápsulas inválidas")
  expect(text).not.toContain('"operation"')

  const whitespace = await request(created.id, "projects-list", " \n ")
  expect(whitespace.status).toBe(200)
})

test("projects-list rejects arguments before the registry and provider paths", async () => {
  const created = await remoteSession()
  for (const argumentsText of ["*", "--all", "name", "\n*\n"]) {
    const response = await request(created.id, "projects-list", argumentsText)
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ reason: "invalid-input", message: expect.stringContaining("does not accept") })
  }
})

test("project-open rejects remote attach and accepts only the local operator path", async () => {
  const remote = await request((await remoteSession()).id, "project-open", alpha.name)
  expect(remote.status).toBe(400)
  expect(await remote.json()).toMatchObject({ reason: "operator-required" })
  expect(await AppRuntime.runPromise(projects.restore())).toEqual([])

  const local = await request((await session()).id, "project-open", alpha.projectRoot, true)
  expect(local.status).toBe(200)
  const text = await responseText(local)
  expect(text).toContain(alpha.projectKey)
  expect(text).toContain('"status": "unavailable"')
  expect(text).toContain("effective session selection follows ADR 0007 precedence")
  expect(await AppRuntime.runPromise(projects.opened())).toMatchObject([{ projectKey: alpha.projectKey, open: true }])
  expect(await Bun.file(join(process.env.POSITRONIC_HOME!, "journals", alpha.projectKey, "journal.json")).exists()).toBe(false)
})

test("ordinary authenticated HTTP cannot read, change, or retrieve a placement receipt", async () => {
  const created = await remoteSession()
  const path = `/experimental/positronic/sessions/${encodeURIComponent(created.id)}/project`
  const headers = {
    "x-opencode-directory": alpha.projectRoot,
    "content-type": "application/json",
    authorization: `Basic ${btoa(`${auth.username}:${auth.password}`)}`,
  }
  const state = await AppRuntime.runPromise(projects.restore())
  for (const [suffix, init] of [
    ["", {}],
    ["", { method: "POST", body: JSON.stringify({ requestID: crypto.randomUUID(), expectedRevision: 0, selection: { kind: "global" } }) }],
    [`/requests/${crypto.randomUUID()}`, {}],
  ] as const) {
    const response = await fetch(new URL(path + suffix, listener.url), { ...init, headers })
    expect(response.status).toBe(403)
  }
  expect(await AppRuntime.runPromise(projects.restore())).toEqual(state)
})

test("project-open resolves name, key, and absolute path through the local handler", async () => {
  for (const identifier of [beta.name, beta.projectKey, beta.projectRoot]) {
    const created = await session()
    const response = await request(created.id, "project-open", identifier, true)
    expect(response.status).toBe(200)
    expect(await responseText(response)).toContain(beta.projectKey)
  }

  const missing = await request((await session()).id, "project-open", "slash-project-does-not-exist", true)
  expect(missing.status).toBe(400)
  expect(await missing.json()).toMatchObject({ reason: "registry", message: expect.stringContaining("no project matches") })
})

test("project info resolves by name, key, and path while a missing capsule is 404", async () => {
  const headers = {
    "x-opencode-directory": alpha.projectRoot,
    authorization: `Basic ${btoa(`${auth.username}:${auth.password}`)}`,
  }
  for (const identifier of [beta.name, beta.projectKey, beta.projectRoot]) {
    const response = await fetch(new URL(`/experimental/positronic/projects/${encodeURIComponent(identifier)}`, listener.url), { headers })
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ projectKey: beta.projectKey, projectRoot: beta.projectRoot })
  }
  const missing = await fetch(new URL(`/experimental/positronic/projects/slash-project-does-not-exist`, listener.url), { headers })
  expect(missing.status).toBe(404)
})
