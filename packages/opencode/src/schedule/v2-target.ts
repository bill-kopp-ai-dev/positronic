import { realpath } from "node:fs/promises"
import { isAbsolute, relative, resolve, sep } from "node:path"
import { Effect, Option } from "effect"
import { AbsolutePath } from "@positronic/opencode-core/schema"
import { ProjectV2 } from "@positronic/opencode-core/project"
import { SessionV2 } from "@positronic/opencode-core/session"
import { Registry } from "@positronic/projects"

export type V2Target = {
  readonly sessionID: string
  readonly projectKey: string
  readonly projectPath: string
  readonly placementRevision?: number
}

export type ResolvedV2Target = {
  readonly sessionID: SessionV2.SessionSchema.ID
  readonly projectKey: string
  readonly projectPath: string
  readonly sessionDirectory: string
  readonly projectID: ProjectV2.ID
  readonly placementRevision?: number
}

export type V2TargetError =
  | "session-unavailable"
  | "session-archived"
  | "project-unregistered"
  | "project-path-stale"
  | "session-outside-project"
  | "placement-unsupported"

/** Resolve only registered, implicitly local project sessions; call again at each dispatch boundary. */
export function resolveV2Target(
  target: V2Target,
  sessions: SessionV2.Interface,
  projects: Registry.Interface,
  upstream: ProjectV2.Interface,
): Effect.Effect<ResolvedV2Target, V2TargetError, Registry.Requirements> {
  return Effect.gen(function* () {
    const sessionID = yield* Effect.try({
      try: () => SessionV2.SessionSchema.ID.make(target.sessionID),
      catch: () => "session-unavailable" as const,
    })
    const session = yield* sessions.get(sessionID).pipe(Effect.option)
    if (Option.isNone(session)) return yield* Effect.fail("session-unavailable" as const)
    if (session.value.time.archived) return yield* Effect.fail("session-archived" as const)

    const owner = yield* projects.owner(target.projectKey).pipe(Effect.option)
    if (Option.isNone(owner) || owner.value.projectKey !== target.projectKey)
      return yield* Effect.fail("project-unregistered" as const)

    const canonical = yield* Effect.tryPromise({
      try: async () => ({
        projectPath: await realpath(owner.value.projectRoot),
        sessionDirectory: await realpath(session.value.location.directory),
      }),
      catch: () => "project-path-stale" as const,
    })
    if (!isAbsolute(target.projectPath) || resolve(target.projectPath) !== canonical.projectPath)
      return yield* Effect.fail("project-path-stale" as const)

    const projectIdentity = yield* upstream.resolve(AbsolutePath.make(canonical.projectPath))
    const sessionIdentity = yield* upstream.resolve(AbsolutePath.make(canonical.sessionDirectory))
    if (projectIdentity.id !== session.value.projectID || sessionIdentity.id !== session.value.projectID)
      return yield* Effect.fail("project-path-stale" as const)

    const relativePath = relative(canonical.projectPath, canonical.sessionDirectory)
    if (relativePath === ".." || relativePath.startsWith(`..${sep}`) || isAbsolute(relativePath))
      return yield* Effect.fail("session-outside-project" as const)

    const placement = yield* sessions.placement(sessionID).pipe(
      Effect.mapError(() => "session-unavailable" as const),
    )
    if (placement || session.value.location.workspaceID || target.placementRevision !== undefined)
      return yield* Effect.fail("placement-unsupported" as const)

    return {
      sessionID,
      projectKey: owner.value.projectKey,
      projectPath: canonical.projectPath,
      sessionDirectory: canonical.sessionDirectory,
      projectID: session.value.projectID,
    }
  })
}

export * as V2Target from "./v2-target"
