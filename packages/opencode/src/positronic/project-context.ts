import { Effect } from "effect"
import { AbsolutePath } from "@positronic/opencode-core/schema"
import { ProjectV2 } from "@positronic/opencode-core/project"
import { Projects } from "@positronic/projects"

/** Shares the upstream resolver between V2 turns and the legacy system prompt. */
export function withSession<A, E, R>(
  projects: Projects.Interface,
  upstream: ProjectV2.Interface,
  directory: string | undefined,
  effect: Effect.Effect<A, E, R>,
) {
  return Effect.gen(function* () {
    const resolved = directory ? yield* upstream.resolve(AbsolutePath.make(directory)) : undefined
    return yield* projects.withSession({ directory, commonDirectory: resolved?.vcs?.store }, effect)
  })
}

export * as PositronicProjectContext from "./project-context"
