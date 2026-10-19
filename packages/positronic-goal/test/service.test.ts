/**
 * Goal.Service.create fallback tests.
 *
 * Covers the optional `projectKeyOrName` resolution path: when the caller
 * omits the project identifier, the service falls back to the unique
 * open project; with 0 or >1 open projects it surfaces
 * `GoalError{reason:'invalid-input', message:'...'}` so the operator can
 * disambiguate.
 *
 * Mirrors the §2.5 contract in
 * `POSITRONIC_CAPABILITY_GOAL_WORKSHOP_REFACTOR_PLAN.md` and the
 * amendment 1 to ADR 0009.
 */
import { describe, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect, Layer } from "effect"
import { LayerNode } from "@positronic/runtime/layer-node"
import { FSUtil } from "@positronic/opencode-core/fs-util"
import { Projects } from "@positronic/projects"
import { Service as GoalService, makeLayer } from "../src/service"

const projectSummary = (projectKey: string, displayName: string) => ({
  name: displayName.toLowerCase(),
  displayName,
  projectKey,
  projectRoot: `/tmp/Projects/${displayName.toLowerCase()}`,
  createdAt: 1,
  trust: "full" as const,
  open: true,
  git: false,
  stats: {
    lastActivityAt: undefined,
    entryCount: 0,
    fileCount: 0,
    dirCount: 0,
    sensitiveCount: 0,
    treeTruncated: false,
    branch: undefined,
  },
})

const makeProjectsLayer = (projects: Projects.Interface): Layer.Layer<Projects.Service> =>
  Layer.succeed(Projects.Service, projects)

const stubProjects = (input: {
  opened?: ReadonlyArray<{ projectKey: string; displayName: string }>
  info?: (keyOrName: string) => Projects.Interface["info"] extends (...args: never[]) => infer R ? R : never
}): Projects.Interface => {
  const opened = input.opened ?? []
  return {
    opened: () => Effect.succeed(opened.map((p) => projectSummary(p.projectKey, p.displayName))),
    info: (keyOrName: string) =>
      Effect.succeed(projectSummary(keyOrName, keyOrName)),
  } as unknown as Projects.Interface
}

type OutcomeOk<R> = { readonly _tag: "ok"; readonly value: R }
type OutcomeFail = { readonly _tag: "fail"; readonly failure: { reason?: string; message?: string } }
type Outcome<R> = OutcomeOk<R> | OutcomeFail

const run = async <R>(effect: Effect.Effect<R, unknown, never>): Promise<Outcome<R>> => {
  const exit = await Effect.runPromiseExit(effect)
  if (exit._tag === "Success") return { _tag: "ok", value: exit.value }
  const cause = exit.cause as { toJSON?: () => unknown }
  const serialized = (cause.toJSON?.() as { failures?: ReadonlyArray<{ error?: unknown }> } | undefined) ?? {}
  const failures = serialized.failures ?? []
  for (const f of failures) {
    const error = f?.error
    if (error && typeof error === "object" && "reason" in error) {
      return {
        _tag: "fail",
        failure: {
          reason: String((error as { reason?: unknown }).reason ?? ""),
          message: String((error as { message?: unknown }).message ?? ""),
        },
      }
    }
  }
  return { _tag: "fail", failure: { reason: "defect" } }
}

describe("Goal.Service.create fallback to opened project", () => {
  test("succeeds when exactly one project is open and projectKeyOrName is omitted", async () => {
    const home = await mkdtemp(join(tmpdir(), "positronic-goal-fallback-"))
    const fsLayer: Layer.Layer<FSUtil.Service, never, never> = LayerNode.compile(FSUtil.node)
    const projects = stubProjects({ opened: [{ projectKey: "demo-key", displayName: "Demo" }] })
    // Patch `info` to actually look up by key and return the matching displayName.
    const patchedProjects: Projects.Interface = {
      ...projects,
      info: (keyOrName: string) =>
        Effect.succeed(projectSummary(keyOrName, keyOrName === "demo-key" ? "Demo" : keyOrName)),
    }
    const projectsLayer = makeProjectsLayer(patchedProjects)
    const layer = makeLayer({ home } as Parameters<typeof makeLayer>[0])
    try {
      const goal = await Effect.runPromise(
        Effect.gen(function* () {
          const service = yield* GoalService
          return yield* service.create({
            sessionID: "ses_fallback_ok",
            objective: "ship the verified release",
          })
        }).pipe(Effect.provide(layer), Effect.provide(projectsLayer), Effect.provide(fsLayer)),
      )
      expect(goal.projectKey).toBe("demo-key")
      expect(goal.displayName).toBe("Demo")
      expect(goal.objective).toBe("ship the verified release")
      expect(goal.status).toBe("active")
    } finally {
      await rm(home, { recursive: true, force: true })
    }
  })

  test("fails with invalid-input when no project is open and projectKeyOrName is omitted", async () => {
    const home = await mkdtemp(join(tmpdir(), "positronic-goal-fallback-"))
    const fsLayer: Layer.Layer<FSUtil.Service, never, never> = LayerNode.compile(FSUtil.node)
    const projectsLayer = makeProjectsLayer(stubProjects({ opened: [] }))
    const layer = makeLayer({ home } as Parameters<typeof makeLayer>[0])
    try {
      const outcome = await run(
        Effect.gen(function* () {
          const service = yield* GoalService
          return yield* service.create({
            sessionID: "ses_fallback_zero",
            objective: "x",
          })
        }).pipe(Effect.provide(layer), Effect.provide(projectsLayer), Effect.provide(fsLayer)),
      )
      if (outcome._tag !== "fail") throw new Error(`expected failure, got ${outcome._tag}`)
      expect(outcome.failure.reason).toBe("invalid-input")
      expect(outcome.failure.message).toContain("no open project")
    } finally {
      await rm(home, { recursive: true, force: true })
    }
  })

  test("fails with invalid-input when multiple projects are open and projectKeyOrName is omitted", async () => {
    const home = await mkdtemp(join(tmpdir(), "positronic-goal-fallback-"))
    const fsLayer: Layer.Layer<FSUtil.Service, never, never> = LayerNode.compile(FSUtil.node)
    const projectsLayer = makeProjectsLayer(
      stubProjects({
        opened: [
          { projectKey: "alpha-key", displayName: "Alpha" },
          { projectKey: "beta-key", displayName: "Beta" },
        ],
      }),
    )
    const layer = makeLayer({ home } as Parameters<typeof makeLayer>[0])
    try {
      const outcome = await run(
        Effect.gen(function* () {
          const service = yield* GoalService
          return yield* service.create({
            sessionID: "ses_fallback_multi",
            objective: "x",
          })
        }).pipe(Effect.provide(layer), Effect.provide(projectsLayer), Effect.provide(fsLayer)),
      )
      if (outcome._tag !== "fail") throw new Error(`expected failure, got ${outcome._tag}`)
      expect(outcome.failure.reason).toBe("invalid-input")
      expect(outcome.failure.message).toContain("projects are open")
    } finally {
      await rm(home, { recursive: true, force: true })
    }
  })

  test("explicit projectKeyOrName bypasses the opened-projects fallback", async () => {
    const home = await mkdtemp(join(tmpdir(), "positronic-goal-fallback-"))
    const fsLayer: Layer.Layer<FSUtil.Service, never, never> = LayerNode.compile(FSUtil.node)
    const projectsLayer = makeProjectsLayer(
      stubProjects({
        opened: [
          { projectKey: "alpha-key", displayName: "Alpha" },
          { projectKey: "beta-key", displayName: "Beta" },
        ],
      }),
    )
    const layer = makeLayer({ home } as Parameters<typeof makeLayer>[0])
    try {
      const goal = await Effect.runPromise(
        Effect.gen(function* () {
          const service = yield* GoalService
          return yield* service.create({
            sessionID: "ses_fallback_explicit",
            projectKeyOrName: "alpha-key",
            objective: "explicit project",
          })
        }).pipe(Effect.provide(layer), Effect.provide(projectsLayer), Effect.provide(fsLayer)),
      )
      expect(goal.projectKey).toBe("alpha-key")
    } finally {
      await rm(home, { recursive: true, force: true })
    }
  })
})