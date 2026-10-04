import { Cause, Effect, Exit } from "effect"
import { ScheduleStore } from "./store"
import type { Schedule, ScheduleRun } from "./schema"
import type { ScheduleWithNextRun } from "./store"

export interface DispatcherOptions {
  readonly home: string
  readonly now?: () => number
  readonly trigger: (schedule: Schedule, run: ScheduleRun) => Effect.Effect<TriggerOutcome, unknown>
}

export interface TriggerOutcome {
  readonly status: "succeeded" | "failed" | "skipped"
  readonly detail?: string
}

export interface DispatchOutcome {
  readonly scheduleID: string
  readonly scheduleName: string
  readonly status: "succeeded" | "failed" | "skipped" | "not-due"
  readonly runID?: string
  readonly detail?: string
}

export interface Dispatcher {
  readonly tick: (now?: number) => Effect.Effect<readonly DispatchOutcome[], never, never>
  readonly runOne: (scheduleID: string, now?: number) => Effect.Effect<DispatchOutcome, never, never>
}

/**
 * Claims due schedules and resumes unfinished runs. Trigger delivery is
 * supplied by the server so a run is never recorded as successful by a stub.
 *
 * @capability experimental.positronic.schedule.dispatcher
 * @invoker opencode serve
 * @input none (pulls due schedules from the store)
 * @output DispatchOutcome[]
 * @adr 0010
 */
export const makeDispatcher = (options: DispatcherOptions): Dispatcher => {
  const store = new ScheduleStore({ home: options.home, ...(options.now ? { now: options.now } : {}) })
  const now = options.now ?? (() => Date.now())
  const inFlight = new Set<string>()
  const retryAfter = new Map<string, number>()

  const tick: Dispatcher["tick"] = Effect.fn("ScheduleDispatcher.tick")(function* (at) {
    const timestamp = at ?? now()
    const pending = yield* store.running().pipe(
      Effect.tapError((error) => Effect.logError("schedule recovery failed", { error })),
      Effect.orElseSucceed(() => []),
    )
    const due = yield* store.due(timestamp).pipe(
      Effect.tapError((error) => Effect.logError("schedule discovery failed", { error })),
      Effect.orElseSucceed(() => [] as Schedule[]),
    )
    const recovered = yield* Effect.forEach(pending, ({ schedule, run }) => dispatchSchedule(schedule, run, store), {
      concurrency: "unbounded",
    })
    const claimed = yield* Effect.forEach(due, (schedule) => claimAndDispatch(schedule, timestamp), { concurrency: "unbounded" })
    return [...recovered, ...claimed]
  })

  const runOne: Dispatcher["runOne"] = Effect.fn("ScheduleDispatcher.runOne")(function* (scheduleID, at) {
    const timestamp = at ?? now()
    const items: readonly ScheduleWithNextRun[] = yield* store.list().pipe(
      Effect.orElseSucceed(() => [] as readonly ScheduleWithNextRun[]),
    )
    const target = items.find((item) => item.schedule.id === scheduleID)
    if (!target) {
      return { scheduleID, scheduleName: scheduleID, status: "skipped" as const, detail: "schedule not found" }
    }
    return yield* claimAndDispatch(target.schedule, timestamp)
  })

  return { tick, runOne }

  function claimAndDispatch(schedule: Schedule, at: number): Effect.Effect<DispatchOutcome> {
    return Effect.gen(function* () {
      const run = yield* store.claimDue(schedule.id, at).pipe(
        Effect.tapError((error) => Effect.logError("schedule claim failed", { scheduleID: schedule.id, error })),
        Effect.orElseSucceed(() => undefined),
      )
      if (!run) {
        return {
          scheduleID: schedule.id,
          scheduleName: schedule.name,
          status: "not-due" as const,
        }
      }
      return yield* dispatchSchedule(schedule, run, store)
    })
  }

  function dispatchSchedule(schedule: Schedule, run: ScheduleRun, store: ScheduleStore): Effect.Effect<DispatchOutcome> {
    return Effect.suspend<DispatchOutcome, never, never>(() => {
      if (inFlight.has(run.id) || (retryAfter.get(run.id) ?? 0) > now()) {
        return Effect.succeed({ scheduleID: schedule.id, scheduleName: schedule.name, status: "not-due" as const })
      }
      inFlight.add(run.id)
      return Effect.gen(function* () {
        const attempt = yield* Effect.exit(options.trigger(schedule, run))
        if (Exit.isFailure(attempt)) {
          const detail = Cause.pretty(attempt.cause)
          retryAfter.set(run.id, now() + 30_000)
          yield* Effect.logError("schedule trigger failed; run remains recoverable", { scheduleID: schedule.id, runID: run.id, detail })
          return { scheduleID: schedule.id, scheduleName: schedule.name, status: "failed" as const, runID: run.id, detail }
        }
        const outcome = attempt.value
        const finished = yield* store.completeRun(run.id, outcome.status, outcome.detail).pipe(
          Effect.tapError((error) => Effect.logError("schedule completion failed; run remains recoverable", { runID: run.id, error })),
          Effect.orElseSucceed(() => undefined),
        )
        if (!finished) retryAfter.set(run.id, now() + 30_000)
        else retryAfter.delete(run.id)
        return {
          scheduleID: schedule.id,
          scheduleName: schedule.name,
          status: finished?.status === "running" ? "failed" as const : finished?.status ?? "failed" as const,
          runID: run.id,
          ...(finished ? (finished.detail ? { detail: finished.detail } : {}) : { detail: "completion failed; run remains recoverable" }),
        }
      }).pipe(Effect.ensuring(Effect.sync(() => { inFlight.delete(run.id) })))
    })
  }
}

export const DispatcherLive = (options: DispatcherOptions): Dispatcher => makeDispatcher(options)

export * as Dispatcher from "./dispatcher"
