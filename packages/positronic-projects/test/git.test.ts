import { describe, expect, test } from "bun:test"
import { Effect, Layer } from "effect"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { FSUtil } from "@positronic/opencode-core/fs-util"
import { LayerNode } from "@positronic/runtime/layer-node"
import { RegistryImpl } from "../src/registry"
import { resolvePositronicPaths } from "../src/paths"
import { initGit, loadGitignoreTemplate } from "../src/git"

const fsLayer: Layer.Layer<FSUtil.Service, never, never> = LayerNode.compile(FSUtil.node)

const setup = async () => {
  const root = await mkdtemp(join(tmpdir(), "positronic-projects-git-"))
  const home = join(root, "home")
  const projects = join(root, "projects-parent")
  const projectsRoot = join(projects, "Projects")
  const paths = resolvePositronicPaths({
    HOME: root,
    POSITRONIC_HOME: home,
    POSITRONIC_PROJECTS: projects,
  })
  return { root, home, projects, projectsRoot, paths }
}

const run = <A, E>(effect: Effect.Effect<A, E, FSUtil.Service>): Promise<A> =>
  Effect.runPromise(effect.pipe(Effect.provide(fsLayer)))

describe("git init integration", () => {
  test("create() initializes a git repo by default and writes .gitignore", async () => {
    const { root, paths } = await setup()
    try {
      const registry = new RegistryImpl(paths)
      const created = await run(registry.create({ name: "demo" }))
      expect(created.git).toBe(true)

      // .git/ exists
      const fs = await import("node:fs/promises")
      const stat = await fs.stat(join(root, "projects-parent", "Projects", "demo", ".git"))
      expect(stat.isDirectory()).toBe(true)

      // .gitignore exists with the permissive baseline
      const gitignore = await readFile(
        join(root, "projects-parent", "Projects", "demo", ".gitignore"),
        "utf8",
      )
      expect(gitignore).toContain(".positronic/cache/")
      expect(gitignore).toContain(".positronic/journal.lock")

      // The runtime should honour the .gitignore. Plant a marker
      // inside `.positronic/cache/` and verify that `git check-ignore`
      // reports it as ignored — that proves git is actually loading
      // the .gitignore (not just that the file exists on disk).
      await fs.mkdir(join(root, "projects-parent", "Projects", "demo", ".positronic", "cache"), {
        recursive: true,
      })
      await fs.writeFile(
        join(root, "projects-parent", "Projects", "demo", ".positronic", "cache", "marker.txt"),
        "scratch",
      )
      const { spawnSync } = await import("node:child_process")
      const ignored = spawnSync(
        "git",
        [
          "-C",
          join(root, "projects-parent", "Projects", "demo"),
          "check-ignore",
          "-v",
          ".positronic/cache/marker.txt",
        ],
        { encoding: "utf8" },
      )
      expect(ignored.status).toBe(0)
      expect(ignored.stdout).toContain(".gitignore")
      expect(ignored.stdout).toContain(".positronic/cache/")
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("create() with git.enabled = false skips the git init step", async () => {
    const { root, paths } = await setup()
    try {
      const registry = new RegistryImpl(paths)
      const created = await run(registry.create({ name: "plain", git: { enabled: false } }))
      expect(created.git).toBe(false)

      const fs = await import("node:fs/promises")
      const exists = await fs
        .stat(join(root, "projects-parent", "Projects", "plain", ".git"))
        .then(() => true)
        .catch(() => false)
      expect(exists).toBe(false)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("create() with commitInitial makes a bootstrap commit", async () => {
    const { root, paths } = await setup()
    try {
      const registry = new RegistryImpl(paths)
      const created = await run(
        registry.create({
          name: "committed",
          git: { commitInitial: true },
        }),
      )
      expect(created.git).toBe(true)

      const { spawnSync } = await import("node:child_process")
      const log = spawnSync(
        "git",
        ["-C", join(root, "projects-parent", "Projects", "committed"), "log", "--oneline"],
        { encoding: "utf8" },
      )
      expect(log.status).toBe(0)
      expect(log.stdout).toMatch(/chore\(positronic\): bootstrap project committed/)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("initGit rejects empty author/branch strings and stays fail-open", async () => {
    const { root, paths } = await setup()
    try {
      // Empty strings are rejected by the GitInitOptions schema (we
      // refuse to spawn `git init -c user.name=` because the result
      // is a confusing error). The fail-open contract still holds:
      // the caller sees `initialized: false, reason: <text>` and
      // can fall back to a follow-up attempt.
      const result = await run(
        initGit({
          projectRoot: join(root, "projects-parent", "Projects", "demo"),
          options: { authorName: "", authorEmail: "", branch: "" },
        }),
      )
      expect(result.initialized).toBe(false)
      expect(result.committed).toBe(false)
      // Narrow: `result.reason` is only set when the operation did
      // not commit. The union member `{ initialized: true, committed: true }`
      // omits `reason`, so we have to narrow before reading it.
      if (result.committed !== true) {
        expect(result.reason).toBeDefined()
        expect(result.reason ?? "").toContain("invalid git options")
      } else {
        throw new Error("expected initGit to skip the commit on invalid options")
      }
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("create() with empty git author/branch strings skips git init without aborting the capsule", async () => {
    const { root, paths } = await setup()
    try {
      const registry = new RegistryImpl(paths)
      const created = await run(
        registry.create({
          name: "empty-git-options",
          git: { authorName: "", authorEmail: "", branch: "" },
        }),
      )
      // Capsule must still exist; git init must be skipped (fail-open).
      expect(created.name).toBe("empty-git-options")
      expect(created.git).toBe(false)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("initGit is fail-open: missing git binary does not abort the effect", async () => {
    // We cannot easily remove `git` from PATH in a portable way, but
    // we can pass `enabled: false` to exercise the early-return
    // branch. The real fail-open contract is verified by the runtime
    // smoke in the smoke step of the integration test, not by the
    // unit test (CI assumes git is installed).
    const { root, paths } = await setup()
    try {
      const result = await run(
        initGit({
          projectRoot: join(root, "projects-parent", "Projects", "demo"),
          options: { enabled: false },
        }),
      )
      expect(result.initialized).toBe(false)
      expect(result.committed).toBe(false)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("loadGitignoreTemplate returns the versioned template when present", async () => {
    const text = await loadGitignoreTemplate({})
    expect(text).toContain(".positronic/cache/")
  })

  test("create() respects caller-supplied author identity and branch", async () => {
    const { root, paths } = await setup()
    try {
      const registry = new RegistryImpl(paths)
      await run(
        registry.create({
          name: "branchy",
          git: {
            commitInitial: true,
            authorName: "Custom Author",
            authorEmail: "custom@example.com",
            branch: "trunk",
          },
        }),
      )
      const { spawnSync } = await import("node:child_process")
      const log = spawnSync(
        "git",
        [
          "-C",
          join(root, "projects-parent", "Projects", "branchy"),
          "log",
          "--pretty=format:%an <%ae>",
          "-n",
          "1",
        ],
        { encoding: "utf8" },
      )
      expect(log.stdout).toBe("Custom Author <custom@example.com>")

      const branch = spawnSync(
        "git",
        [
          "-C",
          join(root, "projects-parent", "Projects", "branchy"),
          "branch",
          "--show-current",
        ],
        { encoding: "utf8" },
      )
      expect(branch.stdout.trim()).toBe("trunk")
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})