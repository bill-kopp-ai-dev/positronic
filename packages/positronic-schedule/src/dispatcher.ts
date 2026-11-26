import { stat } from "node:fs/promises"
import { join } from "node:path"
import { Effect, Exit } from "effect"
import { authorizationState } from "./authorization"
import { ScheduleStore } from "./store"
import type { RunReasonCode, Schedule, ScheduleRun } from "./schema"
import type { ScheduleWithNextRun } from "./store"

const SHELL_INLINE_WAIT_MS = 2_000
const SHELL_OUTPUT_LIMIT = 8 * 1024 * 1024
const SHELL_UNCERTAIN = "A execução pode ter tido efeito e não será relançada."

export const shellReceiptDirectory = (home: string) => join(home, "shell-jobs")

export interface ShellReserveRequest {
  readonly directory: string
  readonly jobID: string
  readonly scheduleID: string
  readonly runID: string
  readonly location: string
  readonly command: string
  readonly toolCallID: string
  readonly now: number
}

export interface ShellReserveResult {
  readonly state: string
}

export interface ShellLaunchRequest extends ShellReserveRequest {
  readonly shell: string
  readonly workdir: string
  readonly deadlineMs: number
  readonly waitMs: number
}

export interface ShellObservation {
  readonly state: "missing" | "reserved" | "running" | "completed" | "error" | "cancelled" | "uncertain"
  readonly exitCode?: number
  readonly reason?: string
  readonly output?: string
}

export type ShellLaunchResult =
  | {
      readonly outcome: "inline"
      readonly status: "succeeded" | "failed" | "skipped" | "uncertain"
      readonly exitCode?: number
      readonly reason?: string
      readonly output?: string
    }
  | { readonly outcome: "running" }

export interface ShellAuthorization {
  readonly allowed: boolean
  readonly status?: "blocked" | "skipped"
  readonly reason?: string
  readonly reasonCode?: RunReasonCode
}

export interface DispatcherOptions {
  readonly home: string
  readonly owner?: string
  readonly now?: () => number
  readonly trigger: (schedule: Schedule, run: ScheduleRun) => Effect.Effect<TriggerOutcome, unknown>
  readonly recover?: (schedule: Schedule, run: ScheduleRun, receipt: ScheduleRun["receipt"]) => Effect.Effect<TriggerOutcome, unknown>
  /** Reserves the durable shell receipt. Returns the receipt state after reconciliation. */
  readonly reserveShell?: (request: ShellReserveRequest) => Effect.Effect<ShellReserveResult, unknown>
  /** Reads policy immediately before spawn. A failure closes the occurrence without a process. */
  readonly authorizeShell?: (schedule: Schedule, run: ScheduleRun) => Effect.Effect<ShellAuthorization, unknown>
  /** Launches the already reserved job. Absent means the occurrence stays reserved. */
  readonly launchShell?: (request: ShellLaunchRequest) => Effect.Effect<ShellLaunchResult, unknown>
  /** Reads the receipt. A recovered occurrence uses this instead of spawning. */
  readonly observeShell?: (request: ShellReserveRequest) => Effect.Effect<ShellObservation, unknown>
  /** Reopens a receipt directory without signalling a pid this process did not spawn. */
  readonly recoverShell?: (directory: string) => Effect.Effect<void, unknown>
  /** Forwards cancellation to the supervisor. The slot stays until the receipt is terminal. */
  readonly cancelShell?: (request: ShellReserveRequest) => Effect.Effect<ShellObservation, unknown>
  /** Interactive wait. The approved deadline remains the process cap. */
  readonly shellWaitMs?: number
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
  readonly cancel: (runID: string) => Effect.Effect<DispatchOutcome, never, never>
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
    const recovered = yield* Effect.forEach(pending, ({ schedule, run }) => dispatchSchedule(schedule, run, store, true), {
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

  const cancel: Dispatcher["cancel"] = Effect.fn("ScheduleDispatcher.cancel")(function* (runID) {
    const intent = yield* store.shellIntent(runID).pipe(Effect.orElseSucceed(() => undefined))
    const schedules = yield* store.list().pipe(Effect.orElseSucceed(() => [] as readonly ScheduleWithNextRun[]))
    const schedule = schedules.find((item) => item.schedule.id === intent?.scheduleID)?.schedule
    if (!intent || !schedule) {
      return { scheduleID: intent?.scheduleID ?? runID, scheduleName: schedule?.name ?? runID, status: "skipped" as const, runID, detail: "shell run not found" }
    }
    const run = (yield* store.history(schedule.id).pipe(Effect.orElseSucceed(() => [] as readonly ScheduleRun[]))).find((item) => item.id === runID)
    if (!run || run.status !== "running") {
      return { scheduleID: schedule.id, scheduleName: schedule.name, status: "skipped" as const, runID, detail: "shell run is not active" }
    }
    if (!options.cancelShell) {
      return { scheduleID: schedule.id, scheduleName: schedule.name, status: "pending" as const, runID, detail: "shell cancel is unavailable" }
    }
    const request: ShellReserveRequest = {
      directory: intent.receiptDirectory,
      jobID: intent.jobID,
      scheduleID: schedule.id,
      runID,
      location: schedule.location ?? "",
      command: schedule.command ?? "",
      toolCallID: runID,
      now: run.startedAt,
    }
    const cancelled = yield* options.cancelShell(request).pipe(Effect.exit)
    if (Exit.isFailure(cancelled)) {
      return yield* close(store, schedule, run, "uncertain", `shell cancel failed; ${SHELL_UNCERTAIN}`)
    }
    const observed = cancelled.value
    if (observed.state === "running") {
      return { scheduleID: schedule.id, scheduleName: schedule.name, status: "pending" as const, runID, detail: `shell running ${runID}` }
    }
    if (observed.state === "reserved" || observed.state === "missing") {
      return yield* close(store, schedule, run, "skipped", "shell cancelled reason cancel")
    }
    const outcome = shellOutcome(observed)
    return yield* close(store, schedule, run, outcome.status, outcome.detail)
  })

  return { tick, runOne, cancel }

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
      if (claimed.run.status === "skipped") {
        return {
          scheduleID: schedule.id,
          scheduleName: schedule.name,
          status: "skipped" as const,
          runID: claimed.run.id,
          ...(claimed.run.detail ? { detail: claimed.run.detail } : {}),
        }
      }
      return yield* dispatchSchedule(claimed.schedule, claimed.run, store)
    })
  }

  function dispatchSchedule(schedule: Schedule, run: ScheduleRun, store: ScheduleStore, resume = false): Effect.Effect<DispatchOutcome> {
    return Effect.suspend<DispatchOutcome, never, never>(() => {
      if (inFlight.has(run.id) || notReplayable.has(run.id)) {
        return Effect.succeed({ scheduleID: schedule.id, scheduleName: schedule.name, status: "not-due" as const })
      }
      inFlight.add(run.id)
      return Effect.gen(function* () {
        if (schedule.action === "shell") return yield* (resume ? settleShell(schedule, run, store) : dispatchShell(schedule, run, store))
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

  function dispatchShell(schedule: Schedule, run: ScheduleRun, store: ScheduleStore): Effect.Effect<DispatchOutcome> {
    const authorization = authorizationState(schedule)
    if (authorization !== "current") {
      const status = authorization === "grants-absent" ? "blocked" as const : "skipped" as const
      const reasonCode = authorization === "grants-absent" ? "grants-absent" as const : "approval-stale" as const
      const detail = `schedule authorization is ${authorization}`
      return Effect.gen(function* () {
        const finished = yield* store.completeRun(run.id, status, detail, reasonCode).pipe(Effect.orElseSucceed(() => undefined))
        return {
          scheduleID: schedule.id,
          scheduleName: schedule.name,
          status: finished && finished.status !== "running" ? finished.status : "uncertain",
          runID: run.id,
          detail,
          reasonCode,
        }
      })
    }
    const request: ShellReserveRequest = {
      directory: shellReceiptDirectory(options.home),
      jobID: run.id,
      scheduleID: schedule.id,
      runID: run.id,
      location: schedule.location ?? "",
      command: schedule.command ?? "",
      toolCallID: run.id,
      now: run.startedAt,
    }
    return Effect.gen(function* () {
      const recorded = yield* store.recordShellIntent({
        runID: run.id,
        scheduleID: schedule.id,
        jobID: request.jobID,
        command: request.command,
        location: request.location,
        receiptDirectory: request.directory,
      }).pipe(Effect.exit)
      if (Exit.isFailure(recorded)) {
        const detail = "shell intent conflicts; automatic replay disabled"
        const finished = yield* store.completeRun(run.id, "uncertain", detail).pipe(Effect.orElseSucceed(() => undefined))
        return {
          scheduleID: schedule.id,
          scheduleName: schedule.name,
          status: finished && finished.status !== "running" ? finished.status : "uncertain",
          runID: run.id,
          detail,
        }
      }
      let reservedState = "reserved"
      if (options.reserveShell) {
        const reserved = yield* options.reserveShell(request).pipe(Effect.exit)
        if (Exit.isFailure(reserved)) {
          return yield* close(store, schedule, run, "uncertain", "shell reservation conflicts; automatic replay disabled")
        }
        reservedState = reserved.value.state
      }
      if (reservedState === "reserved") {
        const reviewed = yield* reviewShell(store, schedule, run)
        if (reviewed) return reviewed
      }
      if (!options.launchShell) {
        return {
          scheduleID: schedule.id,
          scheduleName: schedule.name,
          status: "pending" as const,
          runID: run.id,
          detail: "shell reserved",
        }
      }
      const launched = yield* options.launchShell({
        ...request,
        shell: schedule.shell ?? "",
        workdir: schedule.directory ?? "",
        deadlineMs: schedule.deadlineMs ?? 0,
        waitMs: Math.min(options.shellWaitMs ?? SHELL_INLINE_WAIT_MS, schedule.deadlineMs ?? SHELL_INLINE_WAIT_MS),
      }).pipe(Effect.exit)
      if (Exit.isFailure(launched)) {
        return yield* close(store, schedule, run, "uncertain", "shell launch failed; automatic replay disabled")
      }
      if (launched.value.outcome === "running") {
        return {
          scheduleID: schedule.id,
          scheduleName: schedule.name,
          status: "pending" as const,
          runID: run.id,
          detail: `shell running ${run.id}`,
        }
      }
      const inline = launched.value
      return yield* close(store, schedule, run, inline.status, shellDetail({
        state: inline.status === "succeeded" ? "completed" : inline.status === "failed" ? "error" : inline.status === "skipped" ? "cancelled" : "uncertain",
        ...(inline.exitCode === undefined ? {} : { exitCode: inline.exitCode }),
        ...(inline.reason === undefined ? {} : { reason: inline.reason }),
        ...(inline.output === undefined ? {} : { output: inline.output }),
      }))
    })

    function reviewShell(store: ScheduleStore, schedule: Schedule, run: ScheduleRun): Effect.Effect<DispatchOutcome | undefined> {
      return Effect.gen(function* () {
        const loaded = yield* store.get(schedule.name).pipe(Effect.exit)
        if (Exit.isFailure(loaded)) {
          return yield* close(store, schedule, run, "skipped", "schedule could not be reread")
        }
        const current = loaded.value.schedule
        const authorization = authorizationState(current)
        if (authorization !== "current" || current.action !== "shell") {
          const status = authorization === "grants-absent" ? "blocked" as const : "skipped" as const
          const reasonCode = authorization === "grants-absent" ? "grants-absent" as const : "approval-stale" as const
          return yield* close(store, schedule, run, status, `schedule authorization is ${authorization}`, reasonCode)
        }
        const observed = yield* Effect.tryPromise({
          try: () => observeDirectory(current.directory ?? ""),
          catch: (cause) => cause,
        }).pipe(Effect.exit)
        if (Exit.isFailure(observed) || observed.value !== current.directoryIdentity) {
          return yield* close(store, schedule, run, "skipped", "directory identity changed")
        }
        if (!options.authorizeShell) return undefined
        const decision = yield* options.authorizeShell(current, run).pipe(Effect.exit)
        if (Exit.isFailure(decision)) {
          return yield* close(store, schedule, run, "skipped", "policy could not be reread")
        }
        if (decision.value.allowed) return undefined
        return yield* close(
          store,
          schedule,
          run,
          decision.value.status ?? "skipped",
          decision.value.reason ?? "policy did not allow trigger",
          decision.value.reasonCode,
        )
      })
    }
  }

  function settleShell(schedule: Schedule, run: ScheduleRun, store: ScheduleStore): Effect.Effect<DispatchOutcome> {
    if (!options.observeShell) return dispatchShell(schedule, run, store)
    return Effect.gen(function* () {
      const intent = yield* store.shellIntent(run.id).pipe(Effect.orElseSucceed(() => undefined))
      const request: ShellReserveRequest = {
        directory: intent?.receiptDirectory ?? shellReceiptDirectory(options.home),
        jobID: intent?.jobID ?? run.id,
        scheduleID: schedule.id,
        runID: run.id,
        location: schedule.location ?? "",
        command: schedule.command ?? "",
        toolCallID: run.id,
        now: run.startedAt,
      }
      const read = () => options.observeShell!(request).pipe(Effect.exit)
      const first = yield* read()
      // A read failure is not an absent receipt. Closing it as "no effect" would free the slot and allow another spawn.
      if (Exit.isFailure(first)) {
        return yield* close(store, schedule, run, "uncertain", `shell observation failed; ${SHELL_UNCERTAIN}`)
      }
      let observed = first.value
      if (observed.state === "running" && options.recoverShell) {
        const recovered = yield* options.recoverShell(request.directory).pipe(Effect.exit)
        if (Exit.isSuccess(recovered)) {
          const again = yield* read()
          if (Exit.isFailure(again)) {
            return yield* close(store, schedule, run, "uncertain", `shell observation failed; ${SHELL_UNCERTAIN}`)
          }
          observed = again.value
        }
      }
      if (observed.state === "running") {
        return {
          scheduleID: schedule.id,
          scheduleName: schedule.name,
          status: "pending" as const,
          runID: run.id,
          detail: `shell running ${run.id}`,
        }
      }
      if (observed.state === "reserved" || observed.state === "missing") {
        return yield* close(store, schedule, run, "skipped", "shell reservation reconciled without effect")
      }
      const outcome = shellOutcome(observed)
      return yield* close(store, schedule, run, outcome.status, outcome.detail)
    })
  }
}

function close(
  store: ScheduleStore,
  schedule: Schedule,
  run: ScheduleRun,
  status: "succeeded" | "failed" | "skipped" | "blocked" | "uncertain",
  detail?: string,
  reasonCode?: RunReasonCode,
): Effect.Effect<DispatchOutcome> {
  return Effect.gen(function* () {
    const finished = yield* store.completeRun(run.id, status, detail, reasonCode).pipe(Effect.orElseSucceed(() => undefined))
    return {
      scheduleID: schedule.id,
      scheduleName: schedule.name,
      status: finished && finished.status !== "running" ? finished.status : "uncertain",
      runID: run.id,
      ...(detail ? { detail } : {}),
      ...(reasonCode ? { reasonCode } : {}),
    }
  })
}

function shellOutcome(observed: ShellObservation): { status: "succeeded" | "failed" | "skipped" | "uncertain"; detail: string } {
  const status = observed.state === "completed"
    ? "succeeded" as const
    : observed.state === "error"
      ? "failed" as const
      : observed.state === "cancelled"
        ? "skipped" as const
        : "uncertain" as const
  return { status, detail: shellDetail(observed) }
}

function shellDetail(observed: ShellObservation) {
  const output = observed.output?.slice(0, SHELL_OUTPUT_LIMIT)
  const parts = [
    `shell ${observed.state}`,
    observed.exitCode === undefined ? undefined : `exit ${observed.exitCode}`,
    observed.reason === undefined ? undefined : `reason ${observed.reason}`,
    observed.state === "uncertain" ? SHELL_UNCERTAIN : undefined,
  ].filter((part) => part !== undefined)
  return output ? `${parts.join(" ")}\n${output}` : parts.join(" ")
}

async function observeDirectory(directory: string) {
  const info = await stat(directory)
  if (!info.isDirectory()) throw new Error("directory must be an existing directory")
  return `${info.dev}:${info.ino}`
}

export const DispatcherLive = (options: DispatcherOptions): Dispatcher => makeDispatcher(options)

export * as Dispatcher from "./dispatcher"
