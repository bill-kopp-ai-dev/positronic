import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect, Layer } from "effect"
import { LayerNode } from "@positronic/runtime/layer-node"
import { FSUtil } from "@positronic/opencode-core/fs-util"
import { Paths, Projects } from "@positronic/projects"
import { Journal, Note } from "../../src"

export async function serviceFixture(options: Parameters<typeof Journal.make>[1] = {}) {
  const root = await mkdtemp(join(tmpdir(), "journal-service-"))
  const paths = Paths.resolvePositronicPaths({
    HOME: root,
    POSITRONIC_HOME: join(root, "state"),
    POSITRONIC_PROJECTS: root,
  })
  const clock = { at: 1700000000000 }
  const projects = Projects.make(paths)
  const journal = Journal.make(paths, { now: () => clock.at, enabled: () => true, ...options })
  const layer = Layer.merge(LayerNode.compile(FSUtil.node), Layer.succeed(Projects.Service, projects))
  const run = <A, E>(effect: Effect.Effect<A, E, FSUtil.Service | Projects.Service>) =>
    Effect.runPromise(effect.pipe(Effect.provide(layer))) as Promise<A>
  return {
    root,
    paths,
    clock,
    projects,
    journal,
    layer,
    run,
    async [Symbol.asyncDispose]() {
      await rm(root, { recursive: true, force: true })
    },
  }
}

// These are trusted storage inputs. The authority derives principals from server-owned actors.
export const agent: Note.Principal = {
  id: "session:fixture",
  invoker: "agent",
  sessionID: "fixture",
  read: true,
  provenance: true,
  append: true,
  update: true,
  archive: false,
  authorizationRevision: "fixture",
}
