import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect, Layer } from "effect"
import { FSUtil } from "@opencode-ai/core/fs-util"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { Paths, Projects } from "@positronic/projects"
import { make } from "../src/service"
import { make as makeTokens } from "../src/tokens"

const fsLayer: Layer.Layer<FSUtil.Service> = LayerNode.compile(FSUtil.node)

const setup = async () => {
  const root = await mkdtemp(join(tmpdir(), "positronic-global-agent-"))
  const home = join(root, "home")
  const projects = join(root, "Projects")
  await mkdir(join(home, "identity"), { recursive: true })
  await mkdir(projects, { recursive: true })
  const paths = Paths.resolvePositronicPaths({ HOME: root, POSITRONIC_HOME: home, POSITRONIC_PROJECTS: projects })
  return { home, paths, root }
}

const run = <A, E>(effect: Effect.Effect<A, E, FSUtil.Service | Projects.Service>, projects: Projects.Interface) =>
  Effect.runPromise(effect.pipe(Effect.provide(Layer.merge(Layer.succeed(Projects.Service, projects), fsLayer))))

describe("global agent", () => {
  test("loads identity and compact project metadata", async () => {
    const { home, paths, root } = await setup()
    try {
      await writeFile(join(home, "identity", "SOUL.md"), "Act deliberately.")
      await writeFile(join(home, "identity", "USER.md"), "Prefer concise answers.")
      const projects = Projects.make(paths)
      await run(projects.create({ name: "alpha", displayName: "Alpha & <Beta>" }), projects)

      const context = await run(make(paths).context(), projects)

      expect(context).toContain("Act deliberately.")
      expect(context).toContain("Prefer concise answers.")
      expect(context).toContain('name="alpha"')
      expect(context).toContain("Alpha &amp; &lt;Beta&gt;")
      expect(context).toContain("<positronic_active_project>none</positronic_active_project>")
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("injects the capsule instructions for one active project", async () => {
    const { paths, root } = await setup()
    try {
      const projects = Projects.make(paths)
      await run(projects.create({ name: "alpha", instructions: "Use bun test." }), projects)
      await run(projects.open("alpha"), projects)

      const context = await run(make(paths).context(), projects)

      expect(context).toContain("<positronic_active_project>")
      expect(context).toContain("<path>")
      expect(context).toContain("Use bun test.")
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("restores the persisted active project before building context", async () => {
    const { paths, root } = await setup()
    try {
      const first = Projects.make(paths)
      await run(first.create({ name: "alpha", instructions: "Use bun test." }), first)
      await run(first.open("alpha"), first)

      const restarted = Projects.make(paths)
      const context = await run(make(paths).context(), restarted)

      expect(context).toContain("<positronic_active_project>")
      expect(context).toContain("Use bun test.")
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("bounds operator-controlled identity and instructions", async () => {
    const { home, paths, root } = await setup()
    try {
      await writeFile(join(home, "identity", "SOUL.md"), "s".repeat(7_000))
      const projects = Projects.make(paths)
      await run(projects.create({ name: "alpha", instructions: "i".repeat(9_000) }), projects)
      await run(projects.open("alpha"), projects)
      const context = await run(make(paths).context(), projects)
      expect(context).toContain("s".repeat(5_999) + "...")
      expect(context).not.toContain("s".repeat(6_000))
      expect(context).toContain("i".repeat(7_999) + "...")
      expect(context).not.toContain("i".repeat(8_000))
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("reloads SOUL.md and versions the prior identity on an operator edit", async () => {
    const { home, paths, root } = await setup()
    try {
      await writeFile(join(home, "identity", "SOUL.md"), "Original identity.")
      const projects = Projects.make(paths)
      const globalAgent = make(paths)

      expect(await run(globalAgent.context(), projects)).toContain("Original identity.")
      await writeFile(join(home, "identity", "SOUL.md"), "Reloaded identity.")
      expect(await run(globalAgent.context(), projects)).toContain("Reloaded identity.")
      const identity = await Effect.runPromise(globalAgent.writeSoul("Updated identity."))

      expect(identity.soul).toBe("Updated identity.")
      expect(await run(globalAgent.context(), projects)).toContain("Updated identity.")
      expect(await readdir(join(home, "identity", "versions"))).toHaveLength(1)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("stores only token hashes and enforces revocation", async () => {
    const { home, paths, root } = await setup()
    try {
      const tokens = makeTokens(paths)
      const created = await Effect.runPromise(tokens.create({ label: "phone" }))
      const listed = await Effect.runPromise(tokens.list())

      expect(listed).toEqual([{ id: created.id, label: "phone", createdAt: created.createdAt }])
      expect(await Bun.file(join(home, "identity", "tokens.json")).text()).not.toContain(created.token)
      expect(await Effect.runPromise(tokens.authenticate({ token: created.token }))).toBe("allow")
      expect(await Effect.runPromise(tokens.revoke(created.id))).toBe(true)
      expect(await Effect.runPromise(tokens.authenticate({ token: created.token }))).toBe("deny")
      expect(await Effect.runPromise(tokens.active())).toBe(false)
      const audit = await readFile(join(home, "logs", "audit.jsonl"), "utf8")
      expect(audit).toContain(`"tokenID":"${created.id}"`)
      expect(audit).not.toContain(created.token)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})
