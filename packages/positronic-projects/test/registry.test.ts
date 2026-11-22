import { describe, expect, test } from "bun:test"
import { Effect, Layer } from "effect"
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { FSUtil } from "@positronic/opencode-core/fs-util"
import { LayerNode } from "@positronic/runtime/layer-node"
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
  test("metadata edits preserve author fields, reject host settings and serialize stale CAS writes", async () => {
    const env = await setup()
    try {
      const registry = new RegistryImpl(env.paths)
      const project = await run(registry.create({ name: "metadata", git: { enabled: false } }))
      const filename = join(project.projectRoot, ".positronic", "project.json")
      const original = JSON.parse(await readFile(filename, "utf8"))
      await writeFile(filename, JSON.stringify({ ...original, authorNotes: { keep: "unchanged" } }))
      const before = await run(registry.readFile(project.name, ".positronic/project.json"))
      const results = await Promise.allSettled([
        run(
          registry.updateMetadata(project.name, {
            metadata: { displayName: "Confirmed title", description: "Confirmed purpose" },
            expectedMtime: before.mtime,
          }),
        ),
        run(
          new RegistryImpl(env.paths).updateMetadata(project.name, {
            metadata: { displayName: "Concurrent title" },
            expectedMtime: before.mtime,
          }),
        ),
      ])
      expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1)
      expect(results.filter((result) => result.status === "rejected")).toHaveLength(1)
      const current = await run(registry.readFile(project.name, ".positronic/project.json"))
      expect(JSON.parse(current.content)).toMatchObject({
        schemaVersion: original.schemaVersion,
        createdAt: original.createdAt,
        authorNotes: { keep: "unchanged" },
      })
      const invalid = { displayName: "Allowed", authProfile: "unauthorized" }
      expect(
        (
          await run(
            registry
              .updateMetadata(project.name, {
                metadata: invalid,
                expectedMtime: current.mtime,
              })
              .pipe(Effect.exit),
          )
        )._tag,
      ).toBe("Failure")
      expect(
        (
          await run(
            registry
              .writeFile(project.name, {
                relpath: ".positronic/project.json",
                expectedMtime: current.mtime,
                content: JSON.stringify({ ...JSON.parse(current.content), createdAt: 0, authProfile: "unauthorized" }),
              })
              .pipe(Effect.exit),
          )
        )._tag,
      ).toBe("Failure")
      expect((await run(registry.readFile(project.name, ".positronic/project.json"))).content).toBe(current.content)
      const cleared = await run(
        registry.updateMetadata(project.name, {
          metadata: { description: null },
          expectedMtime: current.mtime,
        }),
      )
      expect(JSON.parse(cleared.content)).not.toHaveProperty("description")
      expect((await run(registry.info(project.name))).projectKey).toBe(project.projectKey)
    } finally {
      await rm(env.root, { recursive: true, force: true })
    }
  })

  test.each(["runtime", "lancador-dev"])("%s cria em HOME/Projects sem duplicacao", async (mode) => {
    const home = await mkdtemp(join(tmpdir(), "positronic-default-home-"))
    try {
      const paths = resolvePositronicPaths({
        HOME: home,
        POSITRONIC_HOME: join(home, "isolated-state"),
        ...(mode === "lancador-dev" ? { POSITRONIC_PROJECTS: home } : {}),
      })
      const registry = new RegistryImpl(paths)
      const created = await run(registry.create({ name: "demo" }))
      const projectRoot = join(home, "Projects", "demo")
      expect(created.projectRoot).toBe(projectRoot)
      expect(created.projectKey).toBe(projectKeyForPath(projectRoot))
      expect(await readdir(join(home, "Projects"))).toEqual(["demo"])
      expect((await readdir(join(projectRoot, ".positronic"))).sort()).toEqual([
        "PROJECT.md",
        "policy.json",
        "project.json",
      ])
      expect(await run(registry.list())).toMatchObject([{ projectRoot, summary: { name: "demo" } }])
      expect((await run(registry.info("demo"))).projectRoot).toBe(projectRoot)
      await run(registry.open("demo"))
      expect(await run(new RegistryImpl(paths).restore())).toMatchObject([{ projectRoot, open: true }])

      const existing = join(home, "Projects", "real-repo")
      await mkdir(existing)
      await writeFile(join(existing, "work.txt"), "trabalho existente")
      expect((await run(registry.create({ name: "real-repo" }).pipe(Effect.exit)))._tag).toBe("Failure")
      expect(await readdir(existing)).toEqual(["work.txt"])
      expect(await readFile(join(existing, "work.txt"), "utf8")).toBe("trabalho existente")
    } finally {
      await rm(home, { recursive: true, force: true })
    }
  })

  test("empty projects root yields empty list", async () => {
    const { paths } = await setup()
    const list = await run(new RegistryImpl(paths).list())
    expect(list).toEqual([])
  })

  test("orphans() reports only existing directories without valid capsules", async () => {
    const { projectsRoot, paths } = await setup()
    const registry = new RegistryImpl(paths)
    await run(registry.create({ name: "valid" }))
    const broken = join(projectsRoot, "broken")
    await mkdir(broken)

    expect(await run(registry.orphans())).toEqual([{ projectRoot: broken, issue: expect.any(String) }])
  })

  test("analyzeClone() confines existing paths and preserves fallback for missing registry children", async () => {
    const { projectsRoot, paths } = await setup()
    const registry = new RegistryImpl(paths)
    const missing = await run(registry.analyzeClone({ projectRoot: join(projectsRoot, "missing") }))
    expect(missing).toMatchObject({
      defaultBranch: "main",
      remoteUrl: "(no origin)",
      inferredStack: [],
      inferredVerify: [],
    })

    const outside = await run(registry.analyzeClone({ projectRoot: paths.home }).pipe(Effect.exit))
    expect(outside._tag).toBe("Failure")

    const target = join(projectsRoot, "linked")
    const external = join(paths.home, "external")
    await mkdir(external)
    await symlink(external, target)
    const linked = await run(registry.analyzeClone({ projectRoot: target }).pipe(Effect.exit))
    expect(linked._tag).toBe("Failure")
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

  test("file endpoints only read and atomically replace existing regular files", async () => {
    const { paths, projectsRoot, root } = await setup()
    try {
      const registry = new RegistryImpl(paths)
      await run(registry.create({ name: "alpha" }))
      const projectRoot = join(projectsRoot, "alpha")
      await writeFile(join(projectRoot, "notes.txt"), "before")

      const original = await run(registry.readFile("alpha", "notes.txt"))
      const written = await run(
        registry.writeFile("alpha", {
          relpath: "notes.txt",
          content: "after",
          expectedMtime: original.mtime,
        }),
      )
      expect(written.content).toBe("after")
      expect(await readFile(join(projectRoot, "notes.txt"), "utf8")).toBe("after")

      const missing = await run(
        registry.writeFile("alpha", { relpath: "new.txt", content: "no", expectedMtime: 0 }).pipe(Effect.exit),
      )
      expect(missing._tag).toBe("Failure")
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("file endpoints reject symlinks in every path component", async () => {
    const { paths, projectsRoot, root } = await setup()
    try {
      const registry = new RegistryImpl(paths)
      await run(registry.create({ name: "alpha" }))
      const outside = join(root, "outside")
      await mkdir(outside)
      await writeFile(join(outside, "secret.txt"), "do not expose")
      await symlink(outside, join(projectsRoot, "alpha", "linked"))

      const result = await run(registry.readFile("alpha", "linked/secret.txt").pipe(Effect.exit))
      expect(result._tag).toBe("Failure")
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("policy.json writes validate capsule policy before replacing the file", async () => {
    const { paths, projectsRoot, root } = await setup()
    try {
      const registry = new RegistryImpl(paths)
      await run(registry.create({ name: "alpha" }))
      const before = await run(registry.readFile("alpha", ".positronic/policy.json"))
      const invalid = await run(
        registry
          .writeFile("alpha", {
            relpath: ".positronic/policy.json",
            content: '{"trust":"minimal","sensitivePaths":["../secret"]}',
            expectedMtime: before.mtime,
          })
          .pipe(Effect.exit),
      )
      expect(invalid._tag).toBe("Failure")
      expect(await readFile(join(projectsRoot, "alpha", ".positronic", "policy.json"), "utf8")).toBe(before.content)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("open() persists the active project and restore() reloads it", async () => {
    const { paths, home } = await setup()
    try {
      const writer = new RegistryImpl(paths)
      await run(writer.create({ name: "alpha" }))
      await run(writer.open("alpha"))

      const onDisk = await readFile(join(home, "state.json"), "utf8")
      const persisted = JSON.parse(onDisk)
      expect(persisted).toMatchObject({
        schemaVersion: 1,
        activeProjectPath: join(paths.projects, "Projects", "alpha"),
      })

      const reader = new RegistryImpl(paths)
      const restored = await run(reader.restore())
      expect(restored).toHaveLength(1)
      expect(restored[0]?.open).toBe(true)
      expect(restored[0]?.name).toBe("alpha")

      const info = await run(reader.info("alpha"))
      expect(info.open).toBe(true)
    } finally {
      await rm(home, { recursive: true, force: true })
    }
  })

  test("close() clears the persisted active project", async () => {
    const { paths, home } = await setup()
    try {
      const registry = new RegistryImpl(paths)
      await run(registry.create({ name: "alpha" }))
      await run(registry.open("alpha"))
      await run(registry.close("alpha"))

      const reader = new RegistryImpl(paths)
      const restored = await run(reader.restore())
      expect(restored).toEqual([])
    } finally {
      await rm(home, { recursive: true, force: true })
    }
  })

  test("restore() drops the persisted path when the project is outside Projects", async () => {
    const { paths, home } = await setup()
    try {
      await writeFile(join(home, "state.json"), JSON.stringify({ schemaVersion: 1, activeProjectPath: "/etc/passwd" }))
      const reader = new RegistryImpl(paths)
      const restored = await run(reader.restore())
      expect(restored).toEqual([])
      const persisted = JSON.parse(await readFile(join(home, "state.json"), "utf8"))
      expect(persisted.activeProjectPath).toBeUndefined()
    } finally {
      await rm(home, { recursive: true, force: true })
    }
  })

  test("restore() drops the persisted path when the project directory is gone", async () => {
    const { paths, home } = await setup()
    try {
      await writeFile(
        join(home, "state.json"),
        JSON.stringify({ schemaVersion: 1, activeProjectPath: join(paths.projects, "Projects", "ghost") }),
      )
      const reader = new RegistryImpl(paths)
      const restored = await run(reader.restore())
      expect(restored).toEqual([])
      const persisted = JSON.parse(await readFile(join(home, "state.json"), "utf8"))
      expect(persisted.activeProjectPath).toBeUndefined()
    } finally {
      await rm(home, { recursive: true, force: true })
    }
  })

  test("restore() rejects a persisted symlink and clears an already-open project", async () => {
    const { paths, home, projectsRoot, root } = await setup()
    try {
      const registry = new RegistryImpl(paths)
      await run(registry.create({ name: "alpha" }))
      await run(registry.open("alpha"))

      const outside = join(root, "outside")
      await mkdir(outside)
      await symlink(outside, join(projectsRoot, "escape"))
      await writeFile(
        join(home, "state.json"),
        JSON.stringify({ schemaVersion: 1, activeProjectPath: join(projectsRoot, "escape") }),
      )

      expect(await run(registry.restore())).toEqual([])
      expect(await run(registry.opened())).toEqual([])
      const persisted = JSON.parse(await readFile(join(home, "state.json"), "utf8"))
      expect(persisted.activeProjectPath).toBeUndefined()
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("delete() removes the project directory and reports the canonical path", async () => {
    const { paths, projectsRoot, root } = await setup()
    try {
      const registry = new RegistryImpl(paths)
      await run(registry.create({ name: "alpha" }))
      const projectRoot = join(projectsRoot, "alpha")

      const result = await run(registry.delete("alpha"))
      expect(result).toEqual({ deleted: true, path: projectRoot })
      expect(await readdir(projectsRoot)).toEqual([])

      // The project is also gone from list() after the delete.
      expect(await run(registry.list())).toEqual([])
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("delete() refuses when the project is currently open", async () => {
    const { paths, projectsRoot, root } = await setup()
    try {
      const registry = new RegistryImpl(paths)
      await run(registry.create({ name: "alpha" }))
      await run(registry.open("alpha"))

      const exit = await run(registry.delete("alpha").pipe(Effect.exit))
      expect(exit._tag).toBe("Failure")
      // The directory must still exist after a refused delete.
      expect(await readdir(projectsRoot)).toEqual(["alpha"])
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("delete() returns ProjectNotFound for an unknown name", async () => {
    const { paths, root } = await setup()
    try {
      const registry = new RegistryImpl(paths)
      const exit = await run(registry.delete("ghost").pipe(Effect.exit))
      expect(exit._tag).toBe("Failure")
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("delete() rejects path escapes", async () => {
    const { paths, root } = await setup()
    try {
      const registry = new RegistryImpl(paths)
      const exit = await run(registry.delete("/etc/passwd").pipe(Effect.exit))
      expect(exit._tag).toBe("Failure")
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("cleanup", async () => {
    const { root } = await setup()
    await rm(root, { recursive: true, force: true })
  })
})

test("owner inventory skips invalid capsules and never traverses project trees for Memory authorization", async () => {
  const setupResult = await setup()
  const registry = new RegistryImpl(setupResult.paths)
  await run(registry.create({ name: "memory-a" }))
  await run(registry.create({ name: "memory-b" }))
  await mkdir(join(setupResult.projectsRoot, "invalid-capsule"))
  const reads: string[] = []
  const fs = await Effect.runPromise(FSUtil.Service.pipe(Effect.provide(fsLayer)))
  const owners = await Effect.runPromise(
    registry.owners().pipe(
      Effect.provide(
        Layer.succeed(FSUtil.Service, {
          ...fs,
          readDirectoryEntries: (path) => {
            reads.push(path)
            return fs.readDirectoryEntries(path)
          },
        }),
      ),
    ),
  )
  expect(owners.map((owner) => owner.projectRoot).sort()).toEqual([
    join(setupResult.projectsRoot, "memory-a"),
    join(setupResult.projectsRoot, "memory-b"),
  ])
  expect(reads).toEqual([setupResult.projectsRoot])
  await rm(setupResult.root, { recursive: true, force: true })
})

test("agent stats projection pages registered identities without walking project trees", async () => {
  const env = await setup()
  try {
    const registry = new RegistryImpl(env.paths)
    const alpha = await run(registry.create({ name: "alpha", displayName: "Alpha project", git: { enabled: false } }))
    const beta = await run(registry.create({ name: "beta", displayName: "Beta project", git: { enabled: false } }))
    await mkdir(join(env.projectsRoot, "invalid"))
    const reads: string[] = []
    const fs = await Effect.runPromise(FSUtil.Service.pipe(Effect.provide(fsLayer)))
    const page = await Effect.runPromise(registry.projection({ offset: 1, limit: 1 }).pipe(
      Effect.provide(Layer.succeed(FSUtil.Service, {
        ...fs,
        readDirectoryEntries: (path) => {
          reads.push(path)
          return fs.readDirectoryEntries(path)
        },
      })),
    ))
    expect(page).toEqual({
      items: [{ projectKey: beta.projectKey, label: "Beta project" }],
      offset: 1,
      limit: 1,
      total: 2,
    })
    expect(reads).toEqual([env.projectsRoot])
    expect(page.items[0]).not.toHaveProperty("projectRoot")
    expect(page.items[0]?.projectKey).not.toBe(alpha.projectKey)
  } finally {
    await rm(env.root, { recursive: true, force: true })
  }
})
