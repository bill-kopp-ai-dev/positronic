import { isAbsolute, relative, sep } from "node:path"
import { Effect, Layer, Option, Scope } from "effect"
import { Schedule } from "@positronic/schedule"
import { Paths } from "@positronic/projects"
import { Policy } from "@positronic/policy-hierarchy"
import { InstanceStore } from "@/project/instance-store"
import { Session } from "@/session/session"
import { SessionPrompt } from "@/session/prompt"
import { MessageID, PartID, SessionID } from "@/session/schema"

const home = Paths.resolvePositronicPaths().home

export const layer = Layer.effectDiscard(Effect.gen(function* () {
  const schedules = yield* Schedule.Service
  const policy = yield* Policy.Service
  const instances = yield* InstanceStore.Service
  const sessions = yield* Session.Service
  const prompts = yield* SessionPrompt.Service
  const scope = yield* Scope.Scope
  const owner = crypto.randomUUID()

  const dispatcher = Schedule.Dispatcher.makeDispatcher({
    home,
    trigger: (schedule, run) => Effect.gen(function* () {
      if (schedule.trigger !== "wake_session") {
        return { status: "skipped" as const, detail: `${schedule.trigger} has no runtime adapter` }
      }
      if (!schedule.sessionID) return { status: "skipped" as const, detail: "missing target session" }
      const sessionID = yield* Effect.try({
        try: () => SessionID.make(schedule.sessionID!),
        catch: () => new Error("invalid target session ID"),
      }).pipe(Effect.option)
      if (Option.isNone(sessionID)) return { status: "skipped" as const, detail: "invalid target session ID" }
      const target = yield* sessions.get(sessionID.value).pipe(Effect.option)
      if (Option.isNone(target) || target.value.time.archived) {
        return { status: "skipped" as const, detail: "target session unavailable" }
      }
      const directory = target.value.directory
      if (schedule.projectPath) {
        const path = relative(schedule.projectPath, directory)
        if (path === ".." || path.startsWith(`..${sep}`) || isAbsolute(path)) {
          return { status: "skipped" as const, detail: "target session belongs to another project" }
        }
      }
      const instance = yield* instances.load({ directory })
      const decision = yield* Schedule.Policy.gateTrigger(
        policy,
        schedule.name,
        schedule.trigger,
        sessionID.value,
        schedule.projectPath ?? (instance.worktree === "/" ? directory : instance.worktree),
        run.id,
      )
      if (!decision.allowed) return { status: "skipped" as const, detail: decision.reason ?? "policy did not allow trigger" }

      const timestamp = ((BigInt(run.startedAt) * 4096n) & 0xffffffffffffn).toString(16).padStart(12, "0")
      const deliveryID = `${timestamp}${run.id.replaceAll("-", "")}`

      const result = yield* instances.provide({ directory }, Effect.gen(function* () {
        const existing = yield* sessions.findMessage(sessionID.value, (message) =>
          message.info.role === "user" && message.parts.some((part) =>
            part.type === "text" && part.metadata?.positronicScheduleRunID === run.id,
          ),
        )
        if (Option.isSome(existing)) {
          return yield* prompts.loop({ sessionID: sessionID.value })
        }
        return yield* prompts.promptIfIdle({
          sessionID: sessionID.value,
          messageID: MessageID.ascending(`msg_${deliveryID}`),
          parts: [{
            id: PartID.ascending(`prt_${deliveryID}`),
            type: "text",
            text: schedule.prompt,
            synthetic: true,
            metadata: { positronicSource: "schedule", positronicScheduleID: schedule.id, positronicScheduleRunID: run.id },
          }],
        }, Effect.void)
      }))
      if (result.info.role === "assistant" && result.info.error) {
        return { status: "failed" as const, detail: "session turn ended with an assistant error" }
      }
      return { status: "succeeded" as const, detail: `session turn completed for ${schedule.sessionID}` }
    }),
  })

  yield* Effect.gen(function* () {
    while (true) {
      const now = Date.now()
      const acquired = yield* schedules.acquireDispatcherLease(owner, now).pipe(
        Effect.catchCause((cause) => Effect.logError("schedule lease failed", { cause }).pipe(Effect.as(false))),
      )
      if (acquired) {
        yield* Effect.tryPromise({ try: () => Schedule.RuntimeStatus.mark(home, now), catch: (cause) => cause }).pipe(
          Effect.catchCause((cause) => Effect.logError("schedule status update failed", { cause })),
        )
        yield* dispatcher.tick(now).pipe(Effect.forkIn(scope, { startImmediately: true }))
      }
      yield* Effect.sleep("5 seconds")
    }
  }).pipe(Effect.forkScoped)
}))
