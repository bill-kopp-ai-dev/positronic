import { describe, expect, test } from "bun:test"
import { Effect, Layer } from "effect"
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { FSUtil } from "@opencode-ai/core/fs-util"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { RegistryImpl } from "../src/registry"
import { projectKeyForPath, resolvePositronicPaths } from "../src/paths"

const fsLayer: Layer.Layer<FSUtil.Service, never, never> = LayerNode.compile(FSUtil.node)

const setup = async () => {
  const root = await mkdtemp(join(tmpdir(), "positronic-projects-registry-"))
  const home = join(root, "home")
  const projects = join(root, "projects-parent")
  const projectsRoot = join(projects, "Projects")
  await mkdir(home, { recursive: true })
  await mkdir(projectsRoot, { recursive: true })
  const paths = resolvePositronicPaths({
    HOME: root,
    POSITRONIC_HOME: home,
    POSITRONIC_PROJECTS: projects,
  })
  return { root, home, projects, projectsRoot, paths }
}

const run = <A, E>(effect: Effect.Effect<A, E, FSUtil.Service>): Promise<A> =>
  Effect.runPromise(effect.pipe(Effect.provide(fsLayer)))

describe("registry", () => {
  test("empty projects root yields empty list", async () => {
    const { paths } = await setup()
    const list = await run(new RegistryImpl(paths).list())
    expect(list).toEqual([])
  })

  test("list() skips non-directory entries", async () => {
    const { projectsRoot, paths } = await setup()
    await writeFile(join(projectsRoot, "scratch.txt"), "ignore me")
    const list = await run(new RegistryImpl(paths).list())
    expect(list).toEqual([])
  })

  test("create() initializes a capsule and lists it back", async () => {
    const { projectsRoot, paths } = await setup()
    const registry = new RegistryImpl(paths)

    const created = await run(registry.create({ name: "demo", trust: "minimal" }))
    expect(created.name).toBe("demo")
    expect(created.trust).toBe("minimal")
    expect(created.projectKey).toBe(projectKeyForPath(join(projectsRoot, "demo")))

    const list = await run(registry.list())
    expect(list).toHaveLength(1)
    expect(list[0]?.summary?.name).toBe("demo")
  })

  test("create() rejects name escaping Projects", async () => {
    const { paths } = await setup()
    const registry = new RegistryImpl(paths)
    const exit = await run(registry.create({ name: "../escape" }).pipe(Effect.exit))
    expect(exit._tag).toBe("Failure")
  })

  test("info() resolves by name, key, and path", async () => {
    const { paths } = await setup()
    const registry = new RegistryImpl(paths)
    await run(registry.create({ name: "alpha" }))
    const projectRoot = join(paths.projects, "Projects", "alpha")

    const byName = await run(registry.info("alpha"))
    const byKey = await run(registry.info(byName.projectKey))
    const byPath = await run(registry.info(projectRoot))
    expect(byName.projectKey).toBe(byKey.projectKey)
    expect(byName.projectKey).toBe(byPath.projectKey)
  })

  test("open()/close() track active projects", async () => {
    const { paths } = await setup()
    const registry = new RegistryImpl(paths)
    await run(registry.create({ name: "alpha" }))

    const opened = await run(registry.open("alpha"))
    expect(opened.open).toBe(true)
    expect(await run(registry.isOpen("alpha"))).toBe(true)
    const openedList = await run(registry.opened())
    expect(openedList).toHaveLength(1)

    const removed = await run(registry.close("alpha"))
    expect(removed).toBe(true)
    expect(await run(registry.isOpen("alpha"))).toBe(false)
  })

  test("info() flags open state after open()", async () => {
    const { paths } = await setup()
    const registry = new RegistryImpl(paths)
    await run(registry.create({ name: "alpha" }))
    await run(registry.open("alpha"))
    const info = await run(registry.info("alpha"))
    expect(info.open).toBe(true)
  })

  test("open() makes the selected project the sole active project", async () => {
    const { paths } = await setup()
    const registry = new RegistryImpl(paths)
    await run(registry.create({ name: "alpha" }))
    await run(registry.create({ name: "beta" }))
    await run(registry.open("alpha"))
    await run(registry.open("beta"))

    expect(await run(registry.opened())).toMatchObject([{ name: "beta", open: true }])
    expect((await run(registry.info("alpha"))).open).toBe(false)
  })

  test("corrupt capsule surfaces as issue in list", async () => {
    const { projectsRoot, paths } = await setup()
    const broken = join(projectsRoot, "broken")
    await mkdir(join(broken, ".positronic"), { recursive: true })
    await writeFile(join(broken, ".positronic", "project.json"), "{not valid json")
    const registry = new RegistryImpl(paths)
    const list = await run(registry.list())
    expect(list).toHaveLength(1)
    expect(list[0]?.summary).toBeUndefined()
    expect(list[0]?.issue).toBeDefined()
  })

  test("resolveKey rejects paths outside Projects", async () => {
    const { paths } = await setup()
    const registry = new RegistryImpl(paths)
    const exit = await run(registry.resolveKey("/etc/passwd").pipe(Effect.exit))
    expect(exit._tag).toBe("Failure")
  })

  test("resolveKey rejects a project symlink escaping Projects", async () => {
    const { projectsRoot, paths, root } = await setup()
    const outside = join(root, "outside")
    await mkdir(outside)
    await symlink(outside, join(projectsRoot, "escape"))
    const registry = new RegistryImpl(paths)
    const exit = await run(registry.resolveKey("escape").pipe(Effect.exit))
    expect(exit._tag).toBe("Failure")
  })

  test("resolveKey rejects 'global'", async () => {
    const { paths } = await setup()
    const registry = new RegistryImpl(paths)
    const exit = await run(registry.resolveKey("global").pipe(Effect.exit))
    expect(exit._tag).toBe("Failure")
  })

  test("create() rejects duplicate name", async () => {
    const { paths } = await setup()
    const registry = new RegistryImpl(paths)
    await run(registry.create({ name: "alpha" }))
    const exit = await run(registry.create({ name: "alpha" }).pipe(Effect.exit))
    expect(exit._tag).toBe("Failure")
  })

  test("cleanup", async () => {
    const { root } = await setup()
    await rm(root, { recursive: true, force: true })
  })
})
