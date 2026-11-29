import { describe, expect } from "bun:test"
import { eq } from "drizzle-orm"
import { Effect, Layer } from "effect"
import { AppNodeBuilder } from "@opencode-ai/core/effect/app-node-builder"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { Database } from "@opencode-ai/core/database/database"
import { EventV2 } from "@opencode-ai/core/event"
import { Location } from "@opencode-ai/core/location"
import { ProjectV2 } from "@opencode-ai/core/project"
import { AbsolutePath, RelativePath } from "@opencode-ai/core/schema"
import { SessionV2 } from "@opencode-ai/core/session"
import { SessionProjector } from "@opencode-ai/core/session/projector"
import { SessionExecution } from "@opencode-ai/core/session/execution"
import { SessionStore } from "@opencode-ai/core/session/store"
import { SessionTable } from "@opencode-ai/core/session/sql"
import { testEffect } from "./lib/effect"

const root = AbsolutePath.make("/repo")
const projectID = ProjectV2.ID.global
const projects = Layer.succeed(
  ProjectV2.Service,
  ProjectV2.Service.of({
    resolve: () => Effect.succeed({ id: projectID, directory: root }),
    directories: () => Effect.succeed([]),
    commit: () => Effect.void,
  }),
)
const it = testEffect(
  AppNodeBuilder.build(
    LayerNode.group([Database.node, EventV2.node, SessionProjector.node, SessionStore.node, SessionV2.node]),
    [
      [ProjectV2.node, projects],
      [SessionExecution.node, SessionExecution.noopLayer],
    ],
  ),
)

describe("SessionV2.list filters", () => {
  it.effect("keeps a project subpath and treats search wildcards as literals", () =>
    Effect.gen(function* () {
      const session = yield* SessionV2.Service
      const { db } = yield* Database.Service
      const nested = yield* session.create({
        location: Location.Ref.make({ directory: AbsolutePath.make("/repo/pkg/a") }),
      })
      const sibling = yield* session.create({
        location: Location.Ref.make({ directory: AbsolutePath.make("/repo/pkg/b") }),
      })
      const rootSession = yield* session.create({
        location: Location.Ref.make({ directory: root }),
      })
      yield* db
        .update(SessionTable)
        .set({ title: "100%_done" })
        .where(eq(SessionTable.id, nested.id))
        .run()
        .pipe(Effect.orDie)
      yield* db
        .update(SessionTable)
        .set({ title: "100X done" })
        .where(eq(SessionTable.id, sibling.id))
        .run()
        .pipe(Effect.orDie)

      const bySubpath = yield* session.list({
        project: projectID,
        subpath: RelativePath.make("pkg/a"),
      })
      const bySearch = yield* session.list({ project: projectID, search: "100%_" })

      expect(bySubpath.map((item) => item.id)).toEqual([nested.id])
      expect(nested.subpath).toBe(RelativePath.make("pkg/a"))
      expect(bySearch.map((item) => item.id)).toEqual([nested.id])
      expect(rootSession.subpath).toBeUndefined()
    }),
  )
})
