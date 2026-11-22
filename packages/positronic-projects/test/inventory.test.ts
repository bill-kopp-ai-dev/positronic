import { describe, expect, test } from "bun:test"
import { Effect, Layer } from "effect"
import { link, lstat, mkdir, mkdtemp, open, readFile, rename, rm, symlink, unlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { FSUtil } from "@positronic/opencode-core/fs-util"
import { LayerNode } from "@positronic/runtime/layer-node"
import * as Inventory from "../src/inventory"
import * as Capsule from "../src/capsule"
import { RegistryImpl } from "../src/registry"
import { resolvePositronicPaths } from "../src/paths"

const fsLayer: Layer.Layer<FSUtil.Service, never, never> = LayerNode.compile(FSUtil.node)
const run = <A, E>(effect: Effect.Effect<A, E, FSUtil.Service>) => Effect.runPromise(effect.pipe(Effect.provide(fsLayer)))

describe("project inventory recorte", () => {
  test("counts regular entries while pruning ignored, sensitive, hard-excluded, and symlink branches", async () => {
    const root = await mkdtemp(join(tmpdir(), "positronic-inventory-"))
    const projectRoot = join(root, "project")
    await mkdir(projectRoot, { recursive: true })
    try {
      const outside = join(root, "outside-secret")
      await writeFile(join(projectRoot, ".gitignore"), "ignored/\n*.log\n")
      await writeFile(join(projectRoot, "README.md"), "ok")
      await writeFile(join(projectRoot, "empty.txt"), "")
      const sparse = await open(join(projectRoot, "sparse.bin"), "w")
      await sparse.truncate(4096)
      await sparse.close()
      await mkdir(join(projectRoot, "src"), { recursive: true })
      await writeFile(join(projectRoot, "src", "main.ts"), "code")
      await writeFile(join(projectRoot, "src", ".env"), "sensitive")
      await mkdir(join(projectRoot, "secrets"), { recursive: true })
      await writeFile(join(projectRoot, "secrets", "token"), "sensitive")
      await mkdir(join(projectRoot, "private"), { recursive: true })
      await writeFile(join(projectRoot, "private", "data"), "sensitive")
      await mkdir(join(projectRoot, "nested", "node_modules", "pkg"), { recursive: true })
      await writeFile(join(projectRoot, "nested", "node_modules", "pkg", "index.js"), "excluded")
      await mkdir(join(projectRoot, ".positronic", "runtime", "data"), { recursive: true })
      await writeFile(join(projectRoot, ".positronic", "runtime", "data", "state"), "excluded")
      await mkdir(join(projectRoot, "ignored", "branch"), { recursive: true })
      await writeFile(join(projectRoot, "ignored", "branch", "data"), "excluded")
      await writeFile(join(projectRoot, "debug.log"), "excluded")
      await writeFile(outside, "outside must not be read")
      await symlink(outside, join(projectRoot, "outside-link"))
      await link(join(projectRoot, "README.md"), join(projectRoot, "README-hardlink.md"))

      const stat = await lstat(projectRoot, { bigint: true })
      const result = await Inventory.measure({
        projectKey: "fixture-project-key",
        projectRoot,
        rootDevice: stat.dev.toString(),
        rootInode: stat.ino.toString(),
        policy: { sensitivePaths: [...Capsule.DEFAULT_SENSITIVE_PATHS, "private/"] },
        policyRevision: "fixture-policy-revision",
      })
      expect(result).toMatchObject({
        coverage: "complete",
        logicalBytes: 4104,
        files: 5,
        directories: 3,
      })
      expect(result.entriesVisited).toBeGreaterThan(result.files + result.directories)
      expect(await readFile(outside, "utf8")).toBe("outside must not be read")
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("rejects a replaced root identity before publishing any counts", async () => {
    const root = await mkdtemp(join(tmpdir(), "positronic-inventory-root-"))
    const projectRoot = join(root, "project")
    const movedRoot = join(root, "moved-project")
    await mkdir(projectRoot, { recursive: true })
    await writeFile(join(projectRoot, "file"), "old")
    const stat = await lstat(projectRoot, { bigint: true })
    await rename(projectRoot, movedRoot)
    await mkdir(projectRoot)
    await writeFile(join(projectRoot, "file"), "new")
    try {
      const result = await Inventory.measure({
        projectKey: "fixture-project-key",
        projectRoot,
        rootDevice: stat.dev.toString(),
        rootInode: stat.ino.toString(),
        policy: {},
        policyRevision: "fixture-policy-revision",
      })
      expect(result).toEqual({
        coverage: "unavailable",
        logicalBytes: 0,
        files: 0,
        directories: 0,
        entriesVisited: 0,
        reason: "root-changed",
      })
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("resolves an explicit measurement only from a registered project key", async () => {
    const root = await mkdtemp(join(tmpdir(), "positronic-inventory-registry-"))
    const home = join(root, "home")
    const registry = new RegistryImpl(resolvePositronicPaths({
      HOME: root,
      POSITRONIC_HOME: home,
      POSITRONIC_PROJECTS: join(root, "projects"),
    }))
    await mkdir(home, { recursive: true })
    try {
      const project = await run(registry.create({ name: "measured", git: { enabled: false } }))
      await writeFile(join(project.projectRoot, "file.txt"), "bytes")
      const result = await run(registry.measureInventory(project.projectKey))
      expect(result.status).toBe("measured")
      if (result.status !== "measured") throw new Error("measurement slot unexpectedly busy")
      expect(result.result.coverage).toBe("complete")
      expect(result.result.logicalBytes).toBeGreaterThanOrEqual(5)
      expect(await run(registry.measureInventory(project.projectRoot).pipe(Effect.exit)).then((exit) => exit._tag)).toBe("Failure")
      const invalidKey = await run(registry.measureInventory("/arbitrary/path").pipe(Effect.exit))
      expect(invalidKey._tag).toBe("Failure")
      const policyPath = join(project.projectRoot, ".positronic", "policy.json")
      await unlink(policyPath)
      await symlink(join(root, "external-policy.json"), policyPath)
      await writeFile(join(root, "external-policy.json"), JSON.stringify({ sensitivePaths: [] }))
      const changedPolicy = await run(registry.measureInventory(project.projectKey))
      expect(changedPolicy.status).toBe("measured")
      if (changedPolicy.status !== "measured") throw new Error("measurement slot unexpectedly busy")
      expect(changedPolicy.result.coverage).toBe("unavailable")
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("reports bounded entry and depth coverage with monotonic elapsed duration", async () => {
    const root = await mkdtemp(join(tmpdir(), "positronic-inventory-bounds-"))
    const projectRoot = join(root, "project")
    await mkdir(join(projectRoot, "deep", "deeper"), { recursive: true })
    await writeFile(join(projectRoot, "deep", "deeper", "file"), "12345")
    const stat = await lstat(projectRoot, { bigint: true })
    try {
      const target = {
        projectKey: "fixture-project-key",
        projectRoot,
        rootDevice: stat.dev.toString(),
        rootInode: stat.ino.toString(),
        policy: {},
        policyRevision: "fixture-policy-revision",
      }
      const depth = await Inventory.measure(target, { maxDepth: 1 })
      expect(depth).toMatchObject({ coverage: "partial", reason: "depth-limit", files: 0, directories: 1 })
      const capped = await Inventory.measure(target, { maxEntries: 1 })
      expect(capped).toMatchObject({ coverage: "partial", reason: "entry-limit", entriesVisited: 1 })
      let tick = 0
      const timed = await Inventory.measure(target, { maxDurationMs: 1, now: () => tick++ * 2 })
      expect(timed).toMatchObject({ coverage: "partial", reason: "time-limit", entriesVisited: 0 })
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("admits one registry measurement and returns busy for overlapping work", async () => {
    const root = await mkdtemp(join(tmpdir(), "positronic-inventory-slot-"))
    const registry = new RegistryImpl(resolvePositronicPaths({
      HOME: root,
      POSITRONIC_HOME: join(root, "home"),
      POSITRONIC_PROJECTS: join(root, "projects"),
    }))
    await mkdir(join(root, "home"), { recursive: true })
    try {
      const project = await run(registry.create({ name: "slot", git: { enabled: false } }))
      const first = registry.measureInventory(project.projectKey, { now: () => 0 })
      const second = registry.measureInventory(project.projectKey)
      const [a, b] = await Promise.all([run(first), run(second)])
      expect([a.status, b.status].toSorted()).toEqual(["busy", "measured"])
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})
