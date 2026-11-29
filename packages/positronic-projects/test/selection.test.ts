import { describe, expect, test } from "bun:test"
import { Deferred, Effect } from "effect"
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { FSUtil } from "@positronic/opencode-core/fs-util"
import { LayerNode } from "@positronic/runtime/layer-node"
import { RegistryImpl } from "../src/registry"
import { resolvePositronicPaths } from "../src/paths"

const fsLayer = LayerNode.compile(FSUtil.node)
const run = <A, E>(effect: Effect.Effect<A, E, FSUtil.Service>) =>
  Effect.runPromise(effect.pipe(Effect.provide(fsLayer)))

async function fixture(env: { readonly OPENCODE_PROJECT?: string } = {}) {
  const root = await mkdtemp(join(tmpdir(), "positronic-session-selection-"))
  const paths = resolvePositronicPaths({ HOME: root })
  const registry = new RegistryImpl(paths, env)
  const alpha = await run(registry.create({ name: "alpha", git: { enabled: false } }))
  const beta = await run(registry.create({ name: "beta", git: { enabled: false } }))
  await run(registry.open("alpha"))
  return {
    root,
    paths,
    registry,
    alpha,
    beta,
    state: () => readFile(join(paths.home, "state.json"), "utf8"),
    [Symbol.asyncDispose]: () => rm(root, { recursive: true, force: true }),
  }
}

describe("session project selection", () => {
  test("session overrides env and state consistently across opened/info/list/isOpen/restore", async () => {
    await using f = await fixture({ OPENCODE_PROJECT: "alpha" })
    const before = await f.state()
    await mkdir(join(f.beta.projectRoot, "src"))
    await run(
      f.registry.withSession(
        { directory: join(f.beta.projectRoot, "src") },
        Effect.gen(function* () {
          expect(yield* f.registry.opened()).toMatchObject([{ name: "beta", open: true }])
          expect(yield* f.registry.isOpen("alpha")).toBe(false)
          expect(yield* f.registry.isOpen("beta")).toBe(true)
          expect(yield* f.registry.info("alpha")).toMatchObject({ open: false })
          expect(yield* f.registry.info("beta")).toMatchObject({ open: true })
          expect((yield* f.registry.list()).map((item) => item.summary?.open)).toEqual([false, true])
          expect(yield* f.registry.restore()).toMatchObject([{ name: "beta" }])
        }),
      ),
    )
    expect(await run(f.registry.opened())).toMatchObject([{ name: "alpha" }])
    expect(await f.state()).toBe(before)
  })

  test("similar project names retain distinct path identities", async () => {
    await using f = await fixture()
    const similar = await run(f.registry.create({ name: "alpha-archive", git: { enabled: false } }))
    await mkdir(join(similar.projectRoot, "src"))

    expect(similar.projectKey).not.toBe(f.alpha.projectKey)
    expect(
      await run(f.registry.withSession({ directory: join(similar.projectRoot, "src") }, f.registry.opened())),
    ).toMatchObject([{ name: "alpha-archive", projectRoot: similar.projectRoot }])
    expect(await run(f.registry.withSession({ directory: f.alpha.projectRoot }, f.registry.opened()))).toMatchObject([
      { name: "alpha", projectRoot: f.alpha.projectRoot },
    ])
  })

  test.each(["name", "key", "path"])("valid env (%s) overrides state without persisting", async (kind) => {
    const env: { OPENCODE_PROJECT?: string } = {}
    await using f = await fixture(env)
    env.OPENCODE_PROJECT = kind === "name" ? "beta" : kind === "key" ? f.beta.projectKey : f.beta.projectRoot
    const before = await f.state()
    expect(await run(f.registry.withSession({}, f.registry.opened()))).toMatchObject([{ name: "beta" }])
    expect(await f.state()).toBe(before)
  })

  test.each(["missing", "../escape", "/etc", "global", ""])("invalid env %j falls back to state", async (value) => {
    await using f = await fixture({ OPENCODE_PROJECT: value })
    expect(await run(f.registry.withSession({}, f.registry.opened()))).toMatchObject([{ name: "alpha" }])
  })

  test("persisted state alone restores into a transient selection after restart", async () => {
    await using f = await fixture()
    const restarted = new RegistryImpl(f.paths, {})
    expect(await run(restarted.withSession({}, restarted.opened()))).toMatchObject([
      {
        projectRoot: f.alpha.projectRoot,
        open: true,
      },
    ])
    expect(await run(restarted.opened())).toEqual([])
  })

  test("no valid selection yields none and does not create/clean state", async () => {
    await using f = await fixture()
    await writeFile(join(f.paths.home, "state.json"), JSON.stringify({ schemaVersion: 1, activeProjectPath: "beta" }))
    const before = await f.state()
    expect(await run(f.registry.withSession({}, f.registry.opened()))).toEqual([])
    expect(await f.state()).toBe(before)
    await rm(join(f.paths.home, "state.json"))
    expect(await run(f.registry.withSession({}, f.registry.opened()))).toEqual([])
    expect(await Bun.file(join(f.paths.home, "state.json")).exists()).toBe(false)
  })

  test("global directory and explicit global scope suppress env and state", async () => {
    await using f = await fixture({ OPENCODE_PROJECT: "beta" })
    const before = await f.state()
    for (const input of [
      { directory: f.paths.home },
      { scope: "global" as const },
      { directory: join(f.root, "home-alias") },
    ]) {
      if (input.directory?.endsWith("home-alias")) await symlink(f.paths.home, input.directory)
      expect(await run(f.registry.withSession(input, f.registry.restore()))).toEqual([])
    }
    expect(await f.state()).toBe(before)
  })

  test("unregistered/invalid/nested capsules never become registry roots", async () => {
    await using f = await fixture()
    const nested = join(f.beta.projectRoot, "nested")
    const invalid = join(f.paths.projects, "Projects", "invalid")
    const external = join(f.root, "external")
    for (const directory of [nested, invalid, external])
      await mkdir(join(directory, ".positronic"), { recursive: true })
    await writeFile(
      join(nested, ".positronic", "project.json"),
      '{"schemaVersion":1,"displayName":"nested","createdAt":1}',
    )
    expect(await run(f.registry.withSession({ directory: nested }, f.registry.opened()))).toMatchObject([
      { name: "beta" },
    ])
    for (const directory of [invalid, external]) {
      expect(await run(f.registry.withSession({ directory }, f.registry.opened()))).toMatchObject([{ name: "alpha" }])
    }
  })

  test("symlink roots and escaping subdirectories do not select a capsule", async () => {
    await using f = await fixture()
    const external = join(f.root, "external")
    await mkdir(external)
    const alias = join(f.paths.projects, "Projects", "alias")
    const escape = join(f.beta.projectRoot, "escape")
    await symlink(f.beta.projectRoot, alias)
    await symlink(external, escape)
    for (const directory of [alias, escape]) {
      expect(await run(f.registry.withSession({ directory }, f.registry.opened()))).toMatchObject([{ name: "alpha" }])
    }
  })

  test.each(["restore", "operator-switch"])(
    "two sessions retain independent selections across %s",
    async (operation) => {
      await using f = await fixture()
      const before = await f.state()
      await run(
        Effect.gen(function* () {
          const alphaReady = yield* Deferred.make<void>()
          const betaReady = yield* Deferred.make<void>()
          const release = yield* Deferred.make<void>()
          yield* Effect.all(
            [
              f.registry.withSession(
                { directory: f.alpha.projectRoot },
                Effect.gen(function* () {
                  yield* Deferred.succeed(alphaReady, undefined)
                  yield* Deferred.await(release)
                  expect(yield* f.registry.opened()).toMatchObject([{ name: "alpha" }])
                  expect(yield* f.registry.restore()).toMatchObject([{ name: "alpha" }])
                  if (operation === "operator-switch") yield* f.registry.open("beta")
                }),
              ),
              f.registry.withSession(
                { directory: f.beta.projectRoot },
                Effect.gen(function* () {
                  yield* Deferred.succeed(betaReady, undefined)
                  yield* Deferred.await(release)
                  expect(yield* f.registry.opened()).toMatchObject([{ name: "beta" }])
                  expect(yield* f.registry.restore()).toMatchObject([{ name: "beta" }])
                }),
              ),
              Effect.gen(function* () {
                yield* Deferred.await(alphaReady)
                yield* Deferred.await(betaReady)
                expect(yield* f.registry.restore()).toMatchObject([{ name: "alpha" }])
                yield* Deferred.succeed(release, undefined)
              }),
            ],
            { concurrency: "unbounded" },
          )
        }),
      )
      if (operation === "restore") expect(await f.state()).toBe(before)
      expect(await run(f.registry.opened())).toMatchObject([{ name: operation === "restore" ? "alpha" : "beta" }])
    },
  )

  test("nested context preserves selection while an explicit global context overrides it", async () => {
    await using f = await fixture()
    await run(
      f.registry.withSession(
        { directory: f.beta.projectRoot },
        Effect.gen(function* () {
          expect(yield* f.registry.withSession({}, f.registry.opened())).toMatchObject([{ name: "beta" }])
          expect(yield* f.registry.withSession({ scope: "global" }, f.registry.opened())).toEqual([])
          yield* f.registry.open("beta")
          expect(yield* f.registry.opened()).toMatchObject([{ name: "beta" }])
        }),
      ),
    )
    expect(await run(new RegistryImpl(f.paths, {}).restore())).toMatchObject([{ name: "beta" }])
  })
})
