import { Effect, Schema } from "effect"
import { Schedule } from "@positronic/schedule"
import { Paths } from "@positronic/projects"
import { Session } from "@/session/session"
import { Tool } from "./tool"

const Parameters = Schema.Struct({
  resource: Schema.Literals(["sessions", "schedules"]),
  limit: Schema.optional(Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(1), Schema.isLessThanOrEqualTo(100))),
  cursor: Schema.optional(Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0)).annotate({
    description: "For sessions, the previous page's oldest updatedAt timestamp; for schedules, a zero-based offset.",
  })),
})

export const HeartbeatInspectTool = Tool.define("heartbeat_inspect", Effect.gen(function* () {
  const sessions = yield* Session.Service
  const schedules = yield* Schedule.Service
  const home = Paths.resolvePositronicPaths().home
  return {
    description: "Read a bounded page of host sessions or schedules for the internal global heartbeat. No mutations.",
    parameters: Parameters,
    execute: (input: Schema.Schema.Type<typeof Parameters>, ctx: Tool.Context) =>
      Effect.gen(function* () {
        const owner = yield* sessions.get(ctx.sessionID).pipe(Effect.option)
        if (owner._tag === "None" || owner.value.directory !== home ||
            owner.value.metadata?.positronicHeartbeat !== "global" ||
            owner.value.metadata?.positronicHeartbeatHome !== home) {
          return { title: "Unavailable", output: "This read tool is reserved for the internal global heartbeat session.", metadata: {} }
        }
        const limit = input.limit ?? 50
        if (input.resource === "sessions") {
          const items = yield* sessions.listGlobal({ limit, cursor: input.cursor, archived: false, projection: "light" })
          return {
            title: "Host sessions",
            output: JSON.stringify(items.map((item) => ({
              id: item.id, title: item.title, directory: item.directory,
              updatedAt: item.time.updated, project: item.project?.name ?? null,
            }))),
            metadata: { count: items.length, nextCursor: items.length === limit ? items.at(-1)?.time.updated ?? null : null },
          }
        }
        const items = yield* schedules.list()
        const page = items.slice(input.cursor ?? 0, (input.cursor ?? 0) + limit)
        return {
          title: "Host schedules",
          output: JSON.stringify(page.map((item) => ({
            name: item.schedule.name, enabled: item.schedule.enabled,
            nextRunAt: item.nextRunAt, projectKey: item.schedule.projectKey ?? null,
          }))),
          metadata: { count: page.length, nextCursor: (input.cursor ?? 0) + page.length < items.length ? (input.cursor ?? 0) + page.length : null },
        }
      }).pipe(Effect.catch((error) => Effect.succeed({
        title: "Read failed", output: error instanceof Error ? error.message : String(error), metadata: {},
      }))),
  }
}))
