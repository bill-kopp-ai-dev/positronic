import { Effect, Exit } from "effect"
import { ScheduleStore } from "./store"
import type { RunReasonCode, Schedule, ScheduleRun } from "./schema"
import type { ScheduleWithNextRun } from "./store"

export interface DispatcherOptions {
  readonly home: string
  readonly owner?: string
  readonly now?: () => number
  readonly trigger: (schedule: Schedule, run: ScheduleRun) => Effect.Effect<TriggerOutcome, unknown>
  readonly recover?: (schedule: Schedule, run: ScheduleRun, receipt: ScheduleRun["receipt"]) => Effect.Effect<TriggerOutcome, unknown>
}

export interface TriggerOutcome {
  readonly status: "succeeded" | "failed" | "skipped" | "blocked" | "uncertain" | "pending"
  readonly detail?: string
  readonly reasonCode?: RunReasonCode
}

export interface DispatchOutcome {
  readonly scheduleID: string
  readonly scheduleName: string
  readonly status: "succeeded" | "failed" | "skipped" | "blocked" | "uncertain" | "pending" | "not-due"
  readonly runID?: string
  readonly detail?: string
  readonly reasonCode?: RunReasonCode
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
  const notReplayable = new Set<string>()

  const tick: Dispatcher["tick"] = Effect.fn("ScheduleDispatcher.tick")(function* (at) {
    const timestamp = at ?? now()
    if (options.owner && !(yield* store.acquireDispatcherLease(options.owner, timestamp).pipe(Effect.orElseSucceed(() => false)))) return []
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
    if (options.owner && !(yield* store.acquireDispatcherLease(options.owner, timestamp).pipe(Effect.orElseSucceed(() => false)))) {
      return { scheduleID, scheduleName: scheduleID, status: "not-due" as const, detail: "dispatcher lease is held by another owner" }
    }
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
      const claimed = yield* store.claimDueWithSchedule(schedule.id, at).pipe(
        Effect.tapError((error) => Effect.logError("schedule claim failed", { scheduleID: schedule.id, error })),
        Effect.orElseSucceed(() => undefined),
      )
      if (!claimed) {
        return {
          scheduleID: schedule.id,
          scheduleName: schedule.name,
          status: "not-due" as const,
        }
      }
      return yield* dispatchSchedule(claimed.schedule, claimed.run, store)
    })
  }

  function dispatchSchedule(schedule: Schedule, run: ScheduleRun, store: ScheduleStore): Effect.Effect<DispatchOutcome> {
    return Effect.suspend<DispatchOutcome, never, never>(() => {
      if (inFlight.has(run.id) || notReplayable.has(run.id)) {
        return Effect.succeed({ scheduleID: schedule.id, scheduleName: schedule.name, status: "not-due" as const })
      }
      inFlight.add(run.id)
      return Effect.gen(function* () {
        const receipt = yield* store.v2Intent(run.id).pipe(Effect.orElseSucceed(() => undefined))
        const attempt = yield* Effect.exit(
          receipt && options.recover
            ? options.recover(schedule, run, receipt.receipt)
            : options.trigger(schedule, run),
        )
        if (Exit.isFailure(attempt)) {
          const detail = "trigger failed; external outcome may be ambiguous; operator review required before retry"
          yield* Effect.logError("schedule trigger outcome is uncertain; automatic replay disabled", {
            scheduleID: schedule.id,
            runID: run.id,
          })
          const finished = yield* store.completeRun(run.id, "uncertain", detail).pipe(
            Effect.tapError((error) => Effect.logError("schedule uncertainty could not be persisted", { runID: run.id, error })),
            Effect.orElseSucceed(() => undefined),
          )
          if (!finished) notReplayable.add(run.id)
          return {
            scheduleID: schedule.id,
            scheduleName: schedule.name,
            status: finished && finished.status !== "running" ? finished.status : "uncertain",
            runID: run.id,
            detail,
          }
        }
        const outcome = attempt.value
        if (outcome.status === "pending") {
          return {
            scheduleID: schedule.id,
            scheduleName: schedule.name,
            status: "pending" as const,
            runID: run.id,
            ...(outcome.detail ? { detail: outcome.detail } : {}),
          }
        }
        const finished = yield* store.completeRun(run.id, outcome.status, outcome.detail, outcome.reasonCode).pipe(
          Effect.tapError((error) => Effect.logError("schedule completion failed; run remains recoverable", { runID: run.id, error })),
          Effect.orElseSucceed(() => undefined),
        )
        if (!finished) notReplayable.add(run.id)
        const status: DispatchOutcome["status"] = finished && finished.status !== "running" ? finished.status : "uncertain"
        return {
          scheduleID: schedule.id,
          scheduleName: schedule.name,
          status,
          runID: run.id,
          ...(finished ? (finished.detail ? { detail: finished.detail } : {}) : { detail: "completion failed; run is held for operator review" }),
          ...(finished?.reasonCode ? { reasonCode: finished.reasonCode } : {}),
        }
      }).pipe(Effect.ensuring(Effect.sync(() => { inFlight.delete(run.id) })))
    })
  }
}

export const DispatcherLive = (options: DispatcherOptions): Dispatcher => makeDispatcher(options)

export * as Dispatcher from "./dispatcher"
