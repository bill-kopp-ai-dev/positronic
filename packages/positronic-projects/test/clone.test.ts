import { describe, expect, test } from "bun:test"
import { Effect, Layer } from "effect"
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { spawnSync } from "node:child_process"
import { FSUtil } from "@positronic/opencode-core/fs-util"
import { LayerNode } from "@positronic/runtime/layer-node"
import { RegistryImpl } from "../src/registry"
import { deriveProjectNameFromUrl, CloneError } from "../src/clone"
import { resolvePositronicPaths } from "../src/paths"

const fsLayer: Layer.Layer<FSUtil.Service, never, never> = LayerNode.compile(FSUtil.node)

const setup = async () => {
  const root = await mkdtemp(join(tmpdir(), "positronic-projects-clone-"))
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

/**
 * Stands up a local "remote" by running `git init` + a tagged commit
 * inside a tmpdir. We use the file:// scheme so the test runs without
 * network access. The remote is created at
 * `<tmpdir>/positronic-remote-<rand>/<label>` so the URL
 * `file://<tmpdir>/positronic-remote-<rand>/<label>` derives the
 * project name `<label>` (matching what `setup()`'s caller will read
 * back from `RegistryImpl.clone`).
 */
async function setupFakeRemote(label: string): Promise<string> {
  const tmp = await mkdtemp(join(tmpdir(), `positronic-clone-remote-${label}-`))
  const root = join(tmp, label)
  await mkdir(root, { recursive: true })
  const run = (args: readonly string[]) => {
    const proc = spawnSync("git", args, { cwd: root, stdio: "ignore" })
    if (proc.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${proc.stderr?.toString()}`)
  }
  run(["init", "-q", "--initial-branch=main"])
  run(["config", "user.email", "fixture@local"])
  run(["config", "user.name", "Fixture"])
  await writeFile(join(root, "README.md"), `# ${label}\n\nfixture readme`)
  await writeFile(join(root, ".gitignore"), "node_modules/\n")
  run(["add", "-A"])
  run(["commit", "-q", "-m", `fixture: initial commit for ${label}`])
  return root
}

describe("deriveProjectNameFromUrl", () => {
  test.each([
    ["https://github.com/anomalyco/opencode", "opencode"],
    ["https://github.com/anomalyco/opencode.git", "opencode"],
    ["git@github.com:anomalyco/opencode.git", "opencode"],
    ["ssh://git@gitlab.example.com/group/sub/MyRepo", "myrepo"],
    ["https://github.com/Foo/Bar.Baz", "bar-baz"],
    ["https://github.com/x/y.git/", "y"],
    ["git://host/owner/repo", "repo"],
  ])("derives %s -> %s", (url, expected) => {
    expect(deriveProjectNameFromUrl(url)).toBe(expected)
  })

  test("rejects empty url with CloneError(invalid-url)", () => {
    expect(() => deriveProjectNameFromUrl("")).toThrow(CloneError)
  })

  test("rejects garbage with CloneError(invalid-url)", () => {
    expect(() => deriveProjectNameFromUrl("not a url")).toThrow(CloneError)
  })

  test("rejects slug that does not match the project name shape", () => {
    // `.` becomes `-`, but the result collapses to just `-` which
    // is not a valid slug.
    expect(() => deriveProjectNameFromUrl("https://host/.git")).toThrow(CloneError)
  })
})

describe("clone integration", () => {
  test("clone() into a clean target creates .git/ + .positronic/", async () => {
    const { root, paths } = await setup()
    const remoteRoot = await setupFakeRemote("ts-fixture")
    try {
      const registry = new RegistryImpl(paths)
      const summary = await run(
        registry.clone({ url: `file://${remoteRoot}`, skipBootstrap: true }),
      )
      expect(summary.name).toBe("ts-fixture")
      expect(summary.projectRoot).toBe(join(root, "projects-parent", "Projects", "ts-fixture"))
      expect(summary.git).toBe(true)
      expect(summary.trust).toBe("full")
      // .positronic/ scaffolded on top
      expect(await readdir(join(summary.projectRoot, ".positronic"))).toEqual(
        expect.arrayContaining(["PROJECT.md", "policy.json", "project.json"]),
      )
    } finally {
      await rm(root, { recursive: true, force: true })
      await rm(remoteRoot, { recursive: true, force: true })
    }
  })

  test("clone() rejects pre-existing target directory", async () => {
    const { root, paths, projectsRoot } = await setup()
    const remoteRoot = await setupFakeRemote("existing")
    try {
      // Pre-create the target with a marker. `setupFakeRemote`
      // creates the remote at `<tmp>/existing`, so the derived
      // project name is `existing` and the target lives at
      // `<projectsRoot>/existing`.
      const target = join(projectsRoot, "existing")
      await mkdir(target, { recursive: true })
      await writeFile(join(target, "marker.txt"), "do not delete me")

      const registry = new RegistryImpl(paths)
      const failure = await run(
        registry.clone({ url: `file://${remoteRoot}`, skipBootstrap: true }).pipe(Effect.flip),
      )
      // `failure` is the typed error after `Effect.flip`.
      expect((failure as { reason?: string; path?: string }).reason).toBe("already-exists")
      expect((failure as { reason?: string; path?: string }).path).toBe(target)
      // Marker file is preserved
      expect(await readFile(join(target, "marker.txt"), "utf8")).toBe("do not delete me")
    } finally {
      await rm(root, { recursive: true, force: true })
      await rm(remoteRoot, { recursive: true, force: true })
    }
  })

  test("clone() accepts an existing empty target only with overwriteEmpty", async () => {
    const { root, paths, projectsRoot } = await setup()
    const remoteRoot = await setupFakeRemote("empty-target")
    const target = join(projectsRoot, "empty-target")
    try {
      await mkdir(target)
      const registry = new RegistryImpl(paths)
      const rejected = await run(
        registry.clone({ url: `file://${remoteRoot}`, skipBootstrap: true }).pipe(Effect.flip),
      )
      expect((rejected as { reason?: string }).reason).toBe("already-exists")

      const summary = await run(
        registry.clone({ url: `file://${remoteRoot}`, overwriteEmpty: true, skipBootstrap: true }),
      )
      expect(summary.projectRoot).toBe(target)
      expect(await readFile(join(target, "README.md"), "utf8")).toContain("empty-target")
    } finally {
      await rm(root, { recursive: true, force: true })
      await rm(remoteRoot, { recursive: true, force: true })
    }
  })

  test("clone() with invalid URL yields CloneError(invalid-url)", async () => {
    const { root, paths } = await setup()
    try {
      const registry = new RegistryImpl(paths)
      const failure = await run(
        registry.clone({ url: "not a url", skipBootstrap: true }).pipe(Effect.flip),
      )
      expect((failure as { reason?: string }).reason).toBe("invalid-url")
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("clone() validates its runtime input and trims a valid URL", async () => {
    const { root, paths } = await setup()
    const remoteRoot = await setupFakeRemote("trimmed-url")
    try {
      const registry = new RegistryImpl(paths)
      const invalid = await run(
        registry.clone({ url: `file://${remoteRoot}`, name: "Invalid_Name", skipBootstrap: true } as never).pipe(Effect.flip),
      )
      expect((invalid as { reason?: string }).reason).toBe("invalid-url")

      const summary = await run(registry.clone({ url: ` file://${remoteRoot} `, skipBootstrap: true }))
      expect(summary.name).toBe("trimmed-url")
    } finally {
      await rm(root, { recursive: true, force: true })
      await rm(remoteRoot, { recursive: true, force: true })
    }
  })

  test("clone() with --skip-git does not add a bootstrap commit", async () => {
    const { root, paths } = await setup()
    const remoteRoot = await setupFakeRemote("skip-git")
    try {
      const registry = new RegistryImpl(paths)
      await run(
        registry.clone({
          url: `file://${remoteRoot}`,
          git: { enabled: false },
          skipBootstrap: true,
        }),
      )
      const target = join(root, "projects-parent", "Projects", "skip-git")
      const log = spawnSync("git", ["-C", target, "log", "--oneline"], { encoding: "utf8" })
      expect(log.status).toBe(0)
      // Only the upstream commit; no bootstrap commit
      expect(log.stdout.trim()).not.toContain("chore(positronic): bootstrap project skip-git")
      expect(log.stdout.trim()).toContain("fixture: initial commit for skip-git")
      // .gitignore preserved from upstream (not overwritten by our template)
      const gitignore = await readFile(join(target, ".gitignore"), "utf8")
      expect(gitignore).toBe("node_modules/\n")
    } finally {
      await rm(root, { recursive: true, force: true })
      await rm(remoteRoot, { recursive: true, force: true })
    }
  })

  test("clone() with --git-commit adds the bootstrap commit on top of upstream HEAD", async () => {
    const { root, paths } = await setup()
    const remoteRoot = await setupFakeRemote("git-commit")
    try {
      const registry = new RegistryImpl(paths)
      await run(
        registry.clone({
          url: `file://${remoteRoot}`,
          git: { commitInitial: true, authorName: "Smoke Bot", authorEmail: "smoke@local" },
          skipBootstrap: true,
        }),
      )
      const target = join(root, "projects-parent", "Projects", "git-commit")
      const log = spawnSync(
        "git",
        ["-C", target, "log", "--pretty=%H %an <%ae> %s"],
        { encoding: "utf8" },
      )
      expect(log.status).toBe(0)
      const lines = log.stdout.trim().split("\n")
      expect(lines).toHaveLength(2)
      expect(lines[0]).toContain("chore(positronic): bootstrap project git-commit")
      expect(lines[0]).toContain("Smoke Bot <smoke@local>")
      expect(lines[1]).toContain("fixture: initial commit for git-commit")
    } finally {
      await rm(root, { recursive: true, force: true })
      await rm(remoteRoot, { recursive: true, force: true })
    }
  })

  test("clone() with --git-branch checks out the named branch", async () => {
    const { root, paths } = await setup()
    const remoteRoot = await setupFakeRemote("branch-fixture")
    // Push an `experimental` branch onto the remote so the clone
    // can request it via --branch without needing remote config.
    spawnSync("git", ["-C", remoteRoot, "branch", "experimental"], { stdio: "ignore" }).status
    try {
      const registry = new RegistryImpl(paths)
      await run(
        registry.clone({
          url: `file://${remoteRoot}`,
          git: { branch: "experimental" },
          skipBootstrap: true,
          name: "branch-target",
        }),
      )
      const target = join(root, "projects-parent", "Projects", "branch-target")
      const current = spawnSync("git", ["-C", target, "branch", "--show-current"], { encoding: "utf8" })
      expect(current.status).toBe(0)
      expect(current.stdout.trim()).toBe("experimental")
      const analysis = await run(registry.analyzeClone({ projectRoot: target }))
      // `--single-branch` does not create refs/remotes/origin/HEAD,
      // so the analyzer falls back to the checked-out branch when
      // the remote default is not locally available.
      expect(analysis.defaultBranch).toBe("experimental")
    } finally {
      await rm(root, { recursive: true, force: true })
      await rm(remoteRoot, { recursive: true, force: true })
    }
  })

  test("clone() removes a clone that resolves to a tag instead of the requested branch", async () => {
    const { root, paths } = await setup()
    const remoteRoot = await setupFakeRemote("tag-fixture")
    const target = join(root, "projects-parent", "Projects", "tag-target")
    try {
      spawnSync("git", ["-C", remoteRoot, "tag", "v1.0.0"], { stdio: "ignore" }).status
      const registry = new RegistryImpl(paths)
      const failure = await run(
        registry.clone({
          url: `file://${remoteRoot}`,
          git: { branch: "v1.0.0" },
          name: "tag-target",
          skipBootstrap: true,
        }).pipe(Effect.flip),
      )
      expect((failure as { reason?: string }).reason).toBe("checkout-failed")
      const { stat } = await import("node:fs/promises")
      expect(await stat(target).then(() => true).catch(() => false)).toBe(false)
    } finally {
      await rm(root, { recursive: true, force: true })
      await rm(remoteRoot, { recursive: true, force: true })
    }
  })

  test("clone() with --git-branch when the branch does not exist yields CloneError(checkout-failed)", async () => {
    const { root, paths } = await setup()
    const remoteRoot = await setupFakeRemote("branch-missing")
    try {
      const registry = new RegistryImpl(paths)
      const failure = await run(
        registry.clone({
          url: `file://${remoteRoot}`,
          git: { branch: "definitely-not-a-real-branch" },
          skipBootstrap: true,
          name: "branch-missing-target",
        }).pipe(Effect.flip),
      )
      // `git clone --branch X --single-branch` fails with exit 128
      // and stderr mentioning the missing branch; we map this to
      // either `clone-failed` (the modern git behaviour) or
      // `checkout-failed` (the post-clone verification path).
      const reason = (failure as { reason?: string }).reason ?? ""
      expect(["clone-failed", "checkout-failed"]).toContain(reason)
      // cloneRepo always removes the partial directory on failure.
      const target = join(root, "projects-parent", "Projects", "branch-missing-target")
      const exists = await import("node:fs/promises").then(({ stat }) => stat(target).then(() => true).catch(() => false))
      expect(exists).toBe(false)
    } finally {
      await rm(root, { recursive: true, force: true })
      await rm(remoteRoot, { recursive: true, force: true })
    }
  })

  test("clone() removes the partial directory when git clone fails (clean target)", async () => {
    const { root, paths } = await setup()
    // The target has nothing in it, but we point `git clone` at a
    // URL that does not exist on the local filesystem. After the
    // failure the partial directory must have been removed.
    const bogus = join(root, "does-not-exist-remote")
    try {
      const registry = new RegistryImpl(paths)
      const failure = await run(
        registry.clone({
          url: `file://${bogus}`,
          skipBootstrap: true,
          name: "cleanup-target",
        }).pipe(Effect.flip),
      )
      expect((failure as { reason?: string }).reason).toBe("clone-failed")
      const target = join(root, "projects-parent", "Projects", "cleanup-target")
      const { stat } = await import("node:fs/promises")
      const exists = await stat(target).then(() => true).catch(() => false)
      expect(exists).toBe(false)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("clone() does not write .gitignore when upstream already has one", async () => {
    const { root, paths } = await setup()
    const remoteRoot = await setupFakeRemote("upstream-ignore")
    try {
      const registry = new RegistryImpl(paths)
      await run(registry.clone({ url: `file://${remoteRoot}`, skipBootstrap: true }))
      const target = join(root, "projects-parent", "Projects", "upstream-ignore")
      const gitignore = await readFile(join(target, ".gitignore"), "utf8")
      // The fixture wrote `node_modules/\n`; we do not overwrite it.
      expect(gitignore).toBe("node_modules/\n")
    } finally {
      await rm(root, { recursive: true, force: true })
      await rm(remoteRoot, { recursive: true, force: true })
    }
  })

  test("clone() writes the baseline .gitignore when upstream lacks one", async () => {
    const { root, paths } = await setup()
    const remoteRoot = await setupFakeRemote("no-ignore")
    // Remove the .gitignore the fixture wrote and amend the commit
    // so the working tree truly lacks a .gitignore after clone.
    await rm(join(remoteRoot, ".gitignore"))
    spawnSync("git", ["-C", remoteRoot, "rm", "-q", ".gitignore"], { stdio: "ignore" }).status
    spawnSync("git", ["-C", remoteRoot, "commit", "--amend", "-q", "--no-edit"], { stdio: "ignore" }).status
    try {
      const registry = new RegistryImpl(paths)
      await run(registry.clone({ url: `file://${remoteRoot}`, skipBootstrap: true }))
      const target = join(root, "projects-parent", "Projects", "no-ignore")
      const gitignore = await readFile(join(target, ".gitignore"), "utf8")
      expect(gitignore).toContain(".positronic/cache/")
    } finally {
      await rm(root, { recursive: true, force: true })
      await rm(remoteRoot, { recursive: true, force: true })
    }
  })
})

describe("analyzeClonedRepo", () => {
  test("infers stack + verify from package.json + Makefile", async () => {
    const { root, paths } = await setup()
    const remoteRoot = await setupFakeRemote("demo")
    const runGit = (args: readonly string[]) => {
      const proc = spawnSync("git", args, { cwd: remoteRoot, stdio: "ignore" })
      if (proc.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${proc.stderr?.toString()}`)
    }
    await writeFile(
      join(remoteRoot, "package.json"),
      JSON.stringify({
        name: "demo",
        scripts: { test: "bun test", typecheck: "tsc --noEmit", lint: "biome check" },
      }),
    )
    await writeFile(join(remoteRoot, "Makefile"), "test:\n\tbun test\ncheck:\n\ttsc\n")
    await writeFile(join(remoteRoot, "README.md"), "# Demo\n")
    await writeFile(join(remoteRoot, "LICENSE"), "MIT\n")
    // Add a fake origin so `git remote get-url origin` returns the URL.
    runGit(["remote", "add", "origin", remoteRoot])
    runGit(["add", "-A"])
    runGit(["commit", "--amend", "-q", "-m", "initial"])

    try {
      const registry = new RegistryImpl(paths)
      await run(registry.clone({ url: `file://${remoteRoot}`, skipBootstrap: true, analyze: true }))
      const target = join(root, "projects-parent", "Projects", "demo")
      const analysis = await run(registry.analyzeClone({ projectRoot: target }))
      expect(analysis.defaultBranch).toBe("main")
      expect(analysis.headCommit).toMatch(/^[0-9a-f]{40}$/)
      // `isClean` is false here because `RegistryImpl.clone`
      // scaffolded `.positronic/` on top of the cloned tree but
      // did not commit it (no `--git-commit` was passed). The
      // bootstrap-commit test below covers the committed path.
      expect(analysis.isClean).toBe(false)
      expect(analysis.inferredStack).toContain("typescript")
      expect(analysis.inferredStack).toContain("node")
      expect(analysis.hasReadme).toBe(true)
      expect(analysis.hasLicense).toBe(true)
      expect(analysis.inferredVerify).toEqual(
        // The fixture ships no lockfile, so the analyzer falls
        // back to npm. A real Positronic clone with a bun.lock* /
        // pnpm-lock.yaml / yarn.lock would map to the matching
        // runner; that path is covered by the lockfile-specific
        // tests below.
        expect.arrayContaining(["npm run test", "npm run typecheck", "npm run lint"]),
      )
    } finally {
      await rm(remoteRoot, { recursive: true, force: true })
      await rm(root, { recursive: true, force: true })
    }
  })

  test("infers Go stack from go.mod + Makefile", async () => {
    const { root, paths } = await setup()
    const remoteRoot = await setupFakeRemote("demo")
    const runGit = (args: readonly string[]) => {
      const proc = spawnSync("git", args, { cwd: remoteRoot, stdio: "ignore" })
      if (proc.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${proc.stderr?.toString()}`)
    }
    await writeFile(join(remoteRoot, "go.mod"), "module example.com/demo\n")
    await writeFile(join(remoteRoot, "Makefile"), "test:\n\tgo test ./...\n")
    runGit(["add", "-A"])
    runGit(["commit", "--amend", "-q", "-m", "initial"])

    try {
      const registry = new RegistryImpl(paths)
      await run(registry.clone({ url: `file://${remoteRoot}`, skipBootstrap: true, analyze: true }))
      const target = join(root, "projects-parent", "Projects", "demo")
      const analysis = await run(registry.analyzeClone({ projectRoot: target }))
      expect(analysis.inferredStack).toContain("go")
      expect(analysis.inferredVerify).toContain("make test")
      expect(analysis.inferredVerify).toContain("go test ./...")
    } finally {
      await rm(remoteRoot, { recursive: true, force: true })
      await rm(root, { recursive: true, force: true })
    }
  })

  test("selects bun / pnpm / yarn runner based on the lockfile in the clone", async () => {
    // Each lockfile branch needs an isolated project root because
    // `RegistryImpl.clone` refuses to overwrite an existing target.
    // We re-build the environment per lockfile so the assertions
    // can run independently.
    async function inferVerifyWithLockfile(lockfile: string | null): Promise<readonly string[]> {
      const env = await setup()
      const remoteRoot = await setupFakeRemote("runner")
      await rm(join(remoteRoot, "README.md"), { force: true })
      await writeFile(
        join(remoteRoot, "package.json"),
        JSON.stringify({ name: "runner", scripts: { test: "echo test", lint: "echo lint" } }),
      )
      if (lockfile !== null) await writeFile(join(remoteRoot, lockfile), "lockfile\n")
      const runGit = (args: readonly string[]) =>
        spawnSync("git", args, { cwd: remoteRoot, stdio: "ignore" }).status
      // Always amend the initial commit so the cloned tree
      // contains the package.json (and optional lockfile) on
      // HEAD. `setupFakeRemote` already commits `README.md` +
      // `.gitignore`; without the amend, the clone would not see
      // the package.json and `inferredVerify` would be empty.
      runGit(["add", "-A"])
      runGit(["commit", "--amend", "-q", "--no-edit"])
      const registry = new RegistryImpl(env.paths)
      try {
        await run(registry.clone({ url: `file://${remoteRoot}`, skipBootstrap: true, analyze: true, name: "runner" }))
        const target = join(env.root, "projects-parent", "Projects", "runner")
        const analysis = await run(registry.analyzeClone({ projectRoot: target }))
        return analysis.inferredVerify
      } finally {
        await rm(env.root, { recursive: true, force: true })
        await rm(remoteRoot, { recursive: true, force: true })
      }
    }

    const bunVerify = await inferVerifyWithLockfile("bun.lockb")
    expect(bunVerify).toContain("bun run test")
    expect(bunVerify).toContain("bun run lint")

    const pnpmVerify = await inferVerifyWithLockfile("pnpm-lock.yaml")
    expect(pnpmVerify).toContain("pnpm run test")
    expect(pnpmVerify).toContain("pnpm run lint")

    const yarnVerify = await inferVerifyWithLockfile("yarn.lock")
    expect(yarnVerify).toContain("yarn test")
    expect(yarnVerify).toContain("yarn lint")

    const npmVerify = await inferVerifyWithLockfile(null)
    expect(npmVerify).toContain("npm run test")
    expect(npmVerify).toContain("npm run lint")
  })
})
