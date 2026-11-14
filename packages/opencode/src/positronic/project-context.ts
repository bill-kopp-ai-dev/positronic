import { Effect } from "effect"
import { AbsolutePath } from "@positronic/opencode-core/schema"
import { ProjectV2 } from "@positronic/opencode-core/project"
import { SessionV2 } from "@positronic/opencode-core/session"
import { Projects } from "@positronic/projects"

/** Shares the upstream resolver between V2 turns and the legacy system prompt. */
export function withSession<A, E, R>(
  projects: Projects.Interface,
  upstream: ProjectV2.Interface,
  sessions: SessionV2.Interface | undefined,
  sessionID: string | undefined,
  directory: string | undefined,
  effect: Effect.Effect<A, E, R>,
) {
  return Effect.gen(function* () {
    const placement = sessionID && sessions
      ? yield* sessions.placement(SessionV2.ID.make(sessionID)).pipe(Effect.catch(() => Effect.succeed(undefined)))
      : undefined
    if (placement?.selection === "global") return yield* projects.withSession({ scope: "global" }, effect)
    if (placement?.selection === "project" && placement.projectKey) {
      const owner = yield* projects.owner(placement.projectKey).pipe(Effect.catch(() => Effect.succeed(undefined)))
      const resolved = owner
        ? yield* upstream.resolve(AbsolutePath.make(placement.location.directory)).pipe(Effect.catch(() => Effect.succeed(undefined)))
        : undefined
      const ownerProject = owner
        ? yield* upstream.resolve(AbsolutePath.make(owner.projectRoot)).pipe(Effect.catch(() => Effect.succeed(undefined)))
        : undefined
      if (!owner || !resolved || !ownerProject || resolved.id !== placement.projectID || ownerProject.id !== placement.projectID)
        return yield* projects.withSession({ scope: "global" }, effect)
      return yield* projects.withSession(
        {
          directory: placement.location.directory,
          commonDirectory: resolved.vcs?.store,
          projectRoot: owner.projectRoot,
        },
        effect,
      )
    }
    const resolved = directory ? yield* upstream.resolve(AbsolutePath.make(directory)) : undefined
    return yield* projects.withSession({ directory, commonDirectory: resolved?.vcs?.store }, effect)
  })
}

export * as PositronicProjectContext from "./project-context"
