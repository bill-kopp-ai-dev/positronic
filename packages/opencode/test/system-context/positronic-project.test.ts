import { describe, expect, test } from "bun:test"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect, Layer } from "effect"
import { AppNodeBuilder } from "@positronic/opencode-core/effect/app-node-builder"
import { LayerNode } from "@positronic/runtime/layer-node"
import { ProjectV2 } from "@positronic/opencode-core/project"
import { SessionV2 } from "@positronic/opencode-core/session"
import { SessionExecution } from "@positronic/opencode-core/session/execution"
import { AbsolutePath } from "@positronic/opencode-core/schema"
import { Location } from "@positronic/opencode-core/location"
import { SystemContextExtension } from "@positronic/opencode-core/system-context/extension"
import { SystemContextRegistry } from "@positronic/opencode-core/system-context/registry"
import { FSUtil } from "@positronic/opencode-core/fs-util"
import { Reference } from "@positronic/opencode-core/reference"
import { Goal } from "@positronic/goal"
import { GoalStore } from "@positronic/goal/store"
import { GlobalAgent } from "@positronic/global-agent"
import { Note } from "@positronic/journal"
import { Paths, Projects } from "@positronic/projects"
import { JournalAccess } from "../../src/positronic/journal/access"
import { MemoryRecall } from "../../src/positronic/memory/recall"
import { PositronicProjectContext } from "../../src/positronic/project-context"
import { PositronicSystemContext } from "../../src/system-context/positronic"
import { SystemPrompt } from "../../src/session/system"
import { SessionID } from "../../src/session/schema"
import { InstanceRef } from "../../src/effect/instance-ref"
import type { Provider } from "../../src/provider/provider"

function git(cwd: string, ...args: string[]) {
  const result = Bun.spawnSync(["git", "-c", "core.hooksPath=/dev/null", "-c", "commit.gpgsign=false", ...args], {
    cwd,
  })
  expect(result.exitCode).toBe(0)
  return result.stdout.toString().trim()
}

async function fixture(env: Readonly<Record<string, string | undefined>> = {}) {
  const root = await mkdtemp(join(tmpdir(), "positronic-project-integration-"))
  const paths = Paths.resolvePositronicPaths({ HOME: root })
  const projects = new Projects.RegistryImpl(paths, env)
  const fsLayer = LayerNode.compile(FSUtil.node)
  const setup = <A, E>(effect: Effect.Effect<A, E, FSUtil.Service>) =>
    Effect.runPromise(effect.pipe(Effect.provide(fsLayer)))
  const alpha = await setup(projects.create({ name: "alpha", instructions: "ALPHA_CAPSULE", git: { enabled: false } }))
  const beta = await setup(projects.create({ name: "beta", instructions: "BETA_CAPSULE", git: { enabled: false } }))
  git(beta.projectRoot, "init")
  git(
    beta.projectRoot,
    "-c",
    "user.name=Test",
    "-c",
    "user.email=test@example.invalid",
    "commit",
    "--allow-empty",
    "-m",
    "fixture",
  )
  const worktree = join(root, "external-worktree")
  git(beta.projectRoot, "worktree", "add", "--detach", worktree, "HEAD")
  await setup(projects.open("alpha"))
  const targets = new Map<string, string>()
  const observed = new Map<string, string | undefined>()
  const agent = GlobalAgent.make(paths)
  const layer = AppNodeBuilder.build(
    LayerNode.group([
      SystemContextRegistry.node,
      SystemContextExtension.installNode,
      SessionV2.node,
      SystemPrompt.node,
      ProjectV2.node,
      FSUtil.node,
    ]),
    [
      [Projects.node, Layer.succeed(Projects.Service, projects)],
      [Goal.node, Layer.succeed(Goal.Service, Goal.make(paths))],
      [
        GlobalAgent.node,
        Layer.succeed(GlobalAgent.Service, {
          ...agent,
          context: (input) =>
            Effect.gen(function* () {
              const selected = yield* projects.opened()
              observed.set(selected[0]?.name ?? "global", selected[0]?.projectRoot)
              return yield* agent.context(input)
            }),
        }),
      ],
      [MemoryRecall.node, Layer.mock(MemoryRecall.Service)({ load: () => Effect.succeed(undefined) })],
      [
        JournalAccess.node,
        Layer.mock(JournalAccess.Service)({
          noteList: (target, _input, actor) => {
            targets.set(actor.sessionID ?? "", target)
            return Effect.fail(Note.fail("forbidden", "fixture-no-authority"))
          },
        }),
      ],
      // These tests create durable V2 sessions and load their turn context;
      // they never schedule model execution or load project references.
      [SessionExecution.node, Layer.mock(SessionExecution.Service)({ active: Effect.succeed(new Set()) })],
      [Reference.node, Layer.mock(Reference.Service)({ list: () => Effect.succeed([]) })],
      [SystemContextExtension.node, PositronicSystemContext.node],
    ],
  )
  return {
    root,
    paths,
    projects,
    alpha,
    beta,
    worktree,
    targets,
    observed,
    layer,
    state: () => readFile(join(paths.home, "state.json"), "utf8"),
    [Symbol.asyncDispose]: () => rm(root, { recursive: true, force: true }),
  }
}

describe("V2 goal context", () => {
  test("injects the active goal once and omits a paused goal", async () => {
    await using f = await fixture()
    await Effect.runPromise(
      Effect.gen(function* () {
        const sessions = yield* SessionV2.Service
        const context = yield* SystemContextRegistry.Service
        const prompt = yield* SystemPrompt.Service
        const goals = new GoalStore({ home: f.paths.home })
        const active = yield* sessions.create({
          location: Location.Ref.make({ directory: AbsolutePath.make(f.alpha.projectRoot) }),
        })
        const paused = yield* sessions.create({
          location: Location.Ref.make({ directory: AbsolutePath.make(f.alpha.projectRoot) }),
        })
        yield* goals.create({
          sessionID: active.id,
          projectKey: f.alpha.projectKey,
          projectPath: f.alpha.projectRoot,
          displayName: f.alpha.displayName,
          objective: "Ship the alpha capsule.",
        })
        yield* goals.create({
          sessionID: paused.id,
          projectKey: f.alpha.projectKey,
          projectPath: f.alpha.projectRoot,
          displayName: f.alpha.displayName,
          objective: "This paused goal stays out of context.",
        })
        yield* goals.pause(paused.id)
        const activeTurn = (yield* context.loadTurn({
          sessionID: active.id,
          directory: f.alpha.projectRoot,
          text: "",
          permissions: [],
        })).join("\n")
        const legacy = yield* prompt.goal(active.id)
        const composed = [activeTurn, legacy].filter((part) => part !== undefined).join("\n")
        expect(composed.match(/<positronic_active_goal>/g)).toEqual(["<positronic_active_goal>"])
        expect(composed).toContain("Ship the alpha capsule.")
        expect(composed).not.toContain("This paused goal stays out of context.")
        const pausedTurn = (yield* context.loadTurn({
          sessionID: paused.id,
          directory: f.alpha.projectRoot,
          text: "",
          permissions: [],
        })).join("\n")
        expect(pausedTurn).not.toContain("<positronic_active_goal>")
        const other = yield* sessions.create({
          location: Location.Ref.make({ directory: AbsolutePath.make(f.alpha.projectRoot) }),
        })
        const otherTurn = (yield* context.loadTurn({
          sessionID: other.id,
          directory: f.alpha.projectRoot,
          text: "",
          permissions: [],
        })).join("\n")
        expect(otherTurn).not.toContain("Ship the alpha capsule.")
      }).pipe(Effect.provide(f.layer)),
    )
  })
})

describe("upstream session project reconciliation", () => {
  test("V2 worktree turn selects the registered capsule and authorized Journal target, without changing state", async () => {
    await using f = await fixture({ OPENCODE_PROJECT: "alpha" })
    const before = await f.state()
    await Effect.runPromise(
      Effect.gen(function* () {
        const sessions = yield* SessionV2.Service
        const context = yield* SystemContextRegistry.Service
        const session = yield* sessions.create({
          location: Location.Ref.make({ directory: AbsolutePath.make(f.worktree) }),
        })
        const resumed = yield* sessions.get(session.id)
        const text = (yield* context.loadTurn({
          sessionID: resumed.id,
          directory: resumed.location.directory,
          text: "",
          permissions: [],
        })).join("\n")
        expect(text).toContain("BETA_CAPSULE")
        expect(text).not.toContain("ALPHA_CAPSULE")
        expect(text).toContain(`<path>${f.beta.projectRoot}</path>`)
        expect(text).toContain('name="beta" display_name="beta" trust="full" active="true"')
        expect(text).toContain('name="alpha" display_name="alpha" trust="full" active="false"')
        expect(f.observed.get("beta")).toBe(f.beta.projectRoot)
        expect(f.targets.get(session.id)).toBe(f.beta.projectKey)
      }).pipe(Effect.provide(f.layer)),
    )
    expect(await f.state()).toBe(before)
  })

  test("independent clone with the same upstream ID does not inherit the registered capsule", async () => {
    await using f = await fixture()
    const clone = join(f.root, "independent-clone")
    git(f.root, "clone", f.beta.projectRoot, clone)
    await Effect.runPromise(
      Effect.gen(function* () {
        const upstream = yield* ProjectV2.Service
        const sessions = yield* SessionV2.Service
        const original = yield* upstream.resolve(AbsolutePath.make(f.beta.projectRoot))
        const copied = yield* upstream.resolve(AbsolutePath.make(clone))
        expect(original.id).toBe(copied.id)
        expect(original.vcs?.store).not.toBe(copied.vcs?.store)
        expect(
          yield* PositronicProjectContext.withSession(f.projects, upstream, sessions, undefined, clone, f.projects.opened()),
        ).toMatchObject([{ name: "alpha" }])
      }).pipe(Effect.provide(f.layer)),
    )
  })

  test("simultaneous V2 sessions and global HOME receive independent capsule/Journal context", async () => {
    await using f = await fixture({ OPENCODE_PROJECT: "beta" })
    const before = await f.state()
    await Effect.runPromise(
      Effect.gen(function* () {
        const sessions = yield* SessionV2.Service
        const context = yield* SystemContextRegistry.Service
        const directories = [f.alpha.projectRoot, f.worktree, f.paths.home]
        const created = yield* Effect.forEach(directories, (directory) =>
          sessions.create({ location: Location.Ref.make({ directory: AbsolutePath.make(directory) }) }),
        )
        const texts = yield* Effect.forEach(
          created,
          (session) =>
            context.loadTurn({
              sessionID: session.id,
              directory: session.location.directory,
              text: "",
              permissions: [],
            }),
          { concurrency: "unbounded" },
        )
        expect(texts[0].join("\n")).toContain("ALPHA_CAPSULE")
        expect(texts[0].join("\n")).not.toContain("BETA_CAPSULE")
        expect(texts[1].join("\n")).toContain("BETA_CAPSULE")
        expect(texts[1].join("\n")).not.toContain("ALPHA_CAPSULE")
        expect(texts[2].join("\n")).toContain("<positronic_active_project>none</positronic_active_project>")
        expect(texts[2].join("\n")).not.toContain("BETA_CAPSULE")
        expect(f.targets.get(created[0].id)).toBe(f.alpha.projectKey)
        expect(f.targets.get(created[1].id)).toBe(f.beta.projectKey)
        expect(f.targets.get(created[2].id)).toBe("global")
      }).pipe(Effect.provide(f.layer)),
    )
    expect(await f.state()).toBe(before)
  })

  test("explicit placement overrides a stale caller directory and explicit global suppresses operator fallback", async () => {
    await using f = await fixture({ OPENCODE_PROJECT: "beta" })
    await Effect.runPromise(
      Effect.gen(function* () {
        const sessions = yield* SessionV2.Service
        const upstream = yield* ProjectV2.Service
        const context = yield* SystemContextRegistry.Service
        const session = yield* sessions.create({
          location: Location.Ref.make({ directory: AbsolutePath.make(f.paths.home) }),
        })
        const alpha = yield* upstream.resolve(AbsolutePath.make(f.alpha.projectRoot))
        yield* sessions.transitionPlacement({
          sessionID: session.id,
          requestID: "select-alpha",
          expectedRevision: 0,
          target: { selection: "project", projectKey: f.alpha.projectKey, projectID: alpha.id, location: Location.Ref.make({ directory: alpha.directory }) },
        })
        const selected = (yield* context.loadTurn({ sessionID: session.id, directory: f.paths.home, text: "", permissions: [] })).join("\n")
        expect(selected).toContain("ALPHA_CAPSULE")
        expect(selected).not.toContain("BETA_CAPSULE")
        expect(f.targets.get(session.id)).toBe(f.alpha.projectKey)
        yield* sessions.transitionPlacement({
          sessionID: session.id,
          requestID: "select-global",
          expectedRevision: 1,
          target: {
            selection: "global",
            projectID: ProjectV2.ID.global,
            location: Location.Ref.make({ directory: AbsolutePath.make(f.paths.home) }),
          },
        })
        const global = (yield* context.loadTurn({ sessionID: session.id, directory: f.alpha.projectRoot, text: "", permissions: [] })).join("\n")
        expect(global).toContain("<positronic_active_project>none</positronic_active_project>")
        expect(global).not.toContain("BETA_CAPSULE")
        expect(f.targets.get(session.id)).toBe("global")
      }).pipe(Effect.provide(f.layer)),
    )
  })

  test("legacy environment and Global Agent use the same session placement and global exception", async () => {
    await using f = await fixture({ OPENCODE_PROJECT: "alpha" })
    const before = await f.state()
    await Effect.runPromise(
      Effect.gen(function* () {
        const prompt = yield* SystemPrompt.Service
        const id = SessionID.make("ses_legacy")
        const instance = (directory: string) => ({
          directory,
          worktree: f.worktree,
          project: { id: ProjectV2.ID.global, worktree: f.worktree, sandboxes: [], time: { created: 0, updated: 0 } },
        })
        const model = { api: { id: "test" }, providerID: "test" } as Provider.Model
        const environment = yield* prompt
          .environment(model, id)
          .pipe(Effect.provideService(InstanceRef, instance(f.worktree)))
        const context = yield* prompt.globalAgent(id).pipe(Effect.provideService(InstanceRef, instance(f.worktree)))
        expect(environment.join("\n")).toContain(`Project root: ${f.beta.projectRoot}`)
        expect(context).toContain("BETA_CAPSULE")
        expect(f.targets.get(id)).toBe(f.beta.projectKey)
        const global = yield* prompt
          .environment(model, id)
          .pipe(Effect.provideService(InstanceRef, instance(f.paths.home)))
        expect(global.join("\n")).toContain("Active project: (none open)")
        expect(
          yield* prompt.globalAgent(id).pipe(Effect.provideService(InstanceRef, instance(f.paths.home))),
        ).not.toContain("ALPHA_CAPSULE")
        expect(f.targets.get(id)).toBe("global")
      }).pipe(Effect.provide(f.layer)),
    )
    expect(await f.state()).toBe(before)
  })
})
