import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect, Layer } from "effect"
import { FSUtil } from "@positronic/opencode-core/fs-util"
import { LayerNode } from "@positronic/runtime/layer-node"
import { Projects } from "@positronic/projects"
import { Journal } from "@positronic/journal"
import { Goal } from "@positronic/goal"
import { Schedule } from "@positronic/schedule"
import { Policy } from "@positronic/policy-hierarchy"
import { GlobalAgent } from "@positronic/global-agent"

interface Fixture {
  readonly home: string
  readonly projectsRoot: string
  readonly projectRoot: string
  readonly layers: Layer.Layer<
    | FSUtil.Service
    | Projects.Service
    | Journal.Service
    | Goal.Service
    | Schedule.Service
    | Policy.Service
    | GlobalAgent.Service,
    never,
    never
  >
  readonly projectKey: string
}

async function setup(): Promise<Fixture> {
  const root = await mkdtemp(join(tmpdir(), "positronic-v2-"))
  const home = join(root, "home")
  const projectsRoot = join(root, "projects-parent", "Projects")
  const projectRoot = join(projectsRoot, "demo")
  await mkdir(join(home, "identity"), { recursive: true })
  await mkdir(projectsRoot, { recursive: true })

  const paths = Projects.Paths.resolvePositronicPaths({
    HOME: root,
    POSITRONIC_HOME: home,
    POSITRONIC_PROJECTS: join(projectsRoot, ".."),
  })

  const fsLive = LayerNode.compile(FSUtil.node)
  const projectsLayer = Layer.succeed(Projects.Service, Projects.make(paths) as unknown as Projects.Registry.Interface)
  const journalLayer = Layer.succeed(Journal.Service, Journal.make(paths, { enabled: () => true }))
  const goalLayer = Layer.succeed(Goal.Service, Goal.make(paths))
  const fixedNow = 1_700_000_000_000
  const scheduleLayer = Layer.succeed(Schedule.Service, Schedule.make(paths, { now: () => fixedNow }))
  const policyLayer = Layer.succeed(Policy.Service, Policy.make(paths))
  const globalAgentLayer = Layer.succeed(
    GlobalAgent.Service,
    GlobalAgent.make(paths) as unknown as GlobalAgent.Interface,
  )

  const layers = Layer.merge(
    Layer.merge(
      Layer.merge(projectsLayer, journalLayer),
      Layer.merge(Layer.merge(goalLayer, scheduleLayer), Layer.merge(policyLayer, globalAgentLayer)),
    ),
    fsLive,
  )

  return {
    home,
    projectsRoot,
    projectRoot,
    layers,
    projectKey: Projects.Paths.projectKeyForPath(projectRoot),
  }
}

describe("F1 V2 integration", () => {
  test("policy.authorize enforces deny rule over trust:full", async () => {
    const fixture = await setup()
    try {
      await mkdir(join(fixture.projectRoot, ".positronic"), { recursive: true })
      await writeFile(
        join(fixture.projectRoot, ".positronic", "policy.json"),
        JSON.stringify({
          schemaVersion: 1,
          trust: "full",
          rules: [{ permission: "bash", pattern: "rm -rf *", action: "deny" }],
        }),
      )

      const deny = await Effect.runPromise(
        Effect.gen(function* () {
          const policy = yield* Policy.Service
          return yield* policy.authorize({
            permission: "bash",
            pattern: "rm -rf /tmp/cache",
            projectPath: fixture.projectRoot,
            sessionID: "ses_001",
            callID: "call_deny",
          })
        }).pipe(Effect.provide(fixture.layers)),
      )
      expect(deny).toMatchObject({
        action: "deny",
        scope: "project",
        trust: "full",
      })

      const allow = await Effect.runPromise(
        Effect.gen(function* () {
          const policy = yield* Policy.Service
          return yield* policy.authorize({
            permission: "bash",
            pattern: "npm test",
            projectPath: fixture.projectRoot,
            sessionID: "ses_001",
            callID: "call_allow",
          })
        }).pipe(Effect.provide(fixture.layers)),
      )
      expect(allow).toMatchObject({
        action: "allow",
        scope: "project",
        trust: "full",
      })

      const audit = await readFile(join(fixture.home, "logs", "audit.jsonl"), "utf8")
      const lines = audit
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line))
      expect(lines).toHaveLength(2)
      expect(lines[0]).toMatchObject({ permission: "bash", action: "deny", sessionID: "ses_001" })
      expect(lines[1]).toMatchObject({ permission: "bash", action: "allow", sessionID: "ses_001" })
    } finally {
      await rm(join(fixture.home, ".."), { recursive: true, force: true })
    }
  })

  test("goal.create persists and goal.context returns the active objective", async () => {
    const fixture = await setup()
    try {
      const created = await Effect.runPromise(
        Effect.gen(function* () {
          const projects = yield* Projects.Service
          yield* projects.create({ name: "demo", displayName: "Demo Project" })
          const goal = yield* Goal.Service
          return yield* goal.create({
            sessionID: "ses_goal",
            projectKeyOrName: "demo",
            objective: "Ship the demo.",
          })
        }).pipe(Effect.provide(fixture.layers)),
      )
      expect(created.status).toBe("active")

      const context = await Effect.runPromise(
        Effect.gen(function* () {
          const goal = yield* Goal.Service
          return yield* goal.context("ses_goal")
        }).pipe(Effect.provide(fixture.layers)),
      )
      expect(context).toContain("<positronic_active_goal>")
      expect(context).toContain("Ship the demo.")
      expect(context).toContain("<project>Demo Project</project>")
    } finally {
      await rm(join(fixture.home, ".."), { recursive: true, force: true })
    }
  })

  test("global-agent.context enumerates projects with the active project highlighted", async () => {
    const fixture = await setup()
    try {
      await writeFile(join(fixture.home, "identity", "SOUL.md"), "Act deliberately.\n")
      await writeFile(join(fixture.home, "identity", "USER.md"), "Prefer concise answers.\n")

      const payload = await Effect.runPromise(
        Effect.gen(function* () {
          const projects = yield* Projects.Service
          yield* projects.create({ name: "alpha", displayName: "Alpha" })
          yield* projects.create({ name: "beta", displayName: "Beta & <Co>", trust: "minimal" })
          yield* projects.open("alpha")

          const globalAgent = yield* GlobalAgent.Service
          return yield* globalAgent.context()
        }).pipe(Effect.provide(fixture.layers)),
      )
      expect(payload).toContain("Act deliberately.")
      expect(payload).toContain("Prefer concise answers.")
      expect(payload).toContain('name="alpha"')
      expect(payload).toContain("Beta &amp; &lt;Co&gt;")
      expect(payload).toContain("<positronic_active_project>")
      expect(payload).toContain("<path>")
      expect(payload).toContain('active="true"')
    } finally {
      await rm(join(fixture.home, ".."), { recursive: true, force: true })
    }
  })

  test("schedule dispatcher claims and finalizes a due run", async () => {
    const fixture = await setup()
    try {
      const tick = 1_700_000_000_000
      const outcomes = await Effect.runPromise(
        Effect.gen(function* () {
          const schedule = yield* Schedule.Service
          const created = yield* schedule.create({
            name: "demo-poll",
            kind: "once",
            runAt: tick + 1_000,
            trigger: "notify_only",
            prompt: "Check the release.",
          })
          yield* Effect.logInfo("schedule created", { id: created.schedule.id, nextRunAt: created.nextRunAt })

          const dispatcher = Schedule.Dispatcher.makeDispatcher({
            home: fixture.home,
            now: () => tick + 1_000,
            trigger: () => Effect.succeed({ status: "succeeded" }),
          })
          return yield* dispatcher.tick(tick + 1_000)
        }).pipe(Effect.provide(fixture.layers)),
      )
      expect(outcomes).toHaveLength(1)
      expect(outcomes[0]).toMatchObject({
        scheduleName: "demo-poll",
        status: "succeeded",
      })
    } finally {
      await rm(join(fixture.home, ".."), { recursive: true, force: true })
    }
  })

  test("journal note append persists the canonical document through the service", async () => {
    const fixture = await setup()
    const agent = {
      id: "session:fixture",
      invoker: "agent" as const,
      sessionID: "fixture",
      read: true,
      provenance: true,
      append: true,
      update: true,
      archive: false,
      authorizationRevision: "fixture",
    }
    try {
      const entry = await Effect.runPromise(
        Effect.gen(function* () {
          const projects = yield* Projects.Service
          const project = yield* projects.create({ name: "demo", displayName: "Demo" })
          const target = {
            key: project.projectKey,
            projectKey: project.projectKey,
            projectRoot: project.projectRoot,
            displayName: project.displayName,
          }
          const journal = yield* Journal.Service
          const handle = yield* journal.request(target, agent)
          const saved = yield* journal.noteAppend(
            target,
            {
              requestId: handle.requestId,
              ifAbsent: true,
              input: { type: "JournalEntry:AgentVerification", body: "regression suite green." },
            },
            agent,
          )
          return yield* journal.noteRead(target, saved.noteId, agent)
        }).pipe(Effect.provide(fixture.layers)),
      )
      expect(entry.body).toBe("regression suite green.")
      expect(entry.summary.type).toBe("JournalEntry:AgentVerification")
      expect(entry.document).toContain("generated:")
    } finally {
      await rm(join(fixture.home, ".."), { recursive: true, force: true })
    }
  })
})
