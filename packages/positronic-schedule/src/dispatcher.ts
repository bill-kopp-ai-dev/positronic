import { Effect } from "effect"
import { Policy } from "./policy-decision"
import { ScheduleStore } from "./store"
import type { Schedule, ScheduleRun } from "./schema"
import type { ScheduleWithNextRun } from "./store"

export interface DispatcherOptions {
  readonly home: string
  readonly now?: () => number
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
 * Deterministic schedule dispatcher. Wakes every due schedule, claims one run,
 * finalizes it via the policy-aware trigger stub, and returns the outcome. The
 * V2 server wires the trigger callback to actual session wakeups/skills/
 * notifications; the dispatcher itself stays free of side-effects so it can
 * be exercised in isolation.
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

  const tick: Dispatcher["tick"] = Effect.fn("ScheduleDispatcher.tick")(function* (at) {
    const timestamp = at ?? now()
    const due = yield* store.due(timestamp).pipe(Effect.orElseSucceed(() => [] as Schedule[]))
    const outcomes: DispatchOutcome[] = []
    for (const schedule of due) {
      outcomes.push(yield* dispatchSchedule(schedule, store, timestamp))
    }
    return outcomes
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
    return yield* dispatchSchedule(target.schedule, store, timestamp)
  })

  return { tick, runOne }
}

function dispatchSchedule(
  schedule: Schedule,
  store: ScheduleStore,
  at: number,
): Effect.Effect<DispatchOutcome, never, never> {
  return Effect.gen(function* () {
    const run: ScheduleRun | undefined = yield* store.claimDue(schedule.id, at).pipe(
      Effect.orElseSucceed(() => undefined),
    )
    if (!run) {
      return {
        scheduleID: schedule.id,
        scheduleName: schedule.name,
        status: "not-due" as const,
      }
    }
    const trigger = policyAwareTrigger(schedule)
    const outcome = yield* trigger
      .run()
      .pipe(Effect.orElseSucceed(() => ({ status: "failed" as const, detail: trigger.failureDetail() })))
    const finished = yield* store.completeRun(run.id, outcome.status, outcome.detail).pipe(
      Effect.orElseSucceed(() => ({
        ...run,
        status: outcome.status,
        finishedAt: Date.now(),
        ...(outcome.detail ? { detail: outcome.detail } : {}),
      })),
    )
    const finalStatus = finished.status === "running" ? "skipped" : finished.status
    return {
      scheduleID: schedule.id,
      scheduleName: schedule.name,
      status: finalStatus as DispatchOutcome["status"],
      runID: finished.id,
      ...(finished.detail ? { detail: finished.detail } : {}),
    }
  })
}

interface Trigger {
  readonly run: () => Effect.Effect<{ status: "succeeded" | "failed" | "skipped"; detail?: string }, never, never>
  readonly failureDetail: () => string
}

function policyAwareTrigger(schedule: Schedule): Trigger {
  const decision = Policy.classifyTrigger(schedule.trigger)
  if (decision.allowed) {
    return {
      run: () =>
        Effect.succeed({
          status: "succeeded" as const,
          detail: `${schedule.trigger} dispatched for ${schedule.name}`,
        }),
      failureDetail: () => `trigger ${schedule.trigger} refused at runtime`,
    }
  }
  return {
    run: () =>
      Effect.succeed({
        status: "skipped" as const,
        detail: decision.reason ?? `trigger ${schedule.trigger} blocked by policy`,
      }),
    failureDetail: () => decision.reason ?? "policy refused trigger",
  }
}

export const DispatcherLive = (options: DispatcherOptions): Dispatcher => makeDispatcher(options)

export * as Dispatcher from "./dispatcher"
