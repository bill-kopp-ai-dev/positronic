import { Context, Effect, Layer } from "effect"
import { makeGlobalNode } from "@positronic/runtime/app-node"
import { Paths } from "@positronic/projects"
import { ScheduleStore } from "./store"
import type { CreateInput, RunReasonCode, RunStatus, Schedule, ScheduleError, ScheduleReceipt, ScheduleReceiptStage, ScheduleRun } from "./schema"
import type { ScheduleAudit, ScheduleWithNextRun, ShellRevision } from "./store"

export interface Interface {
  /**
   * Persists a schedule definition and calculates its next eligible run.
   *
   * @capability experimental.positronic.schedule.create
   * @invoker operator
   * @input CreateInput { name, kind, trigger, prompt, cron?, intervalMs?, runAt?, projectKey?, projectPath?, sessionID?, skill?, grants? }
   * @output ScheduleWithNextRun
   * @example const schedule = yield* schedules.create({ name: "deploy-poll", kind: "cron", cron: everyFiveMinutes, trigger: "wake_session", sessionID: "ses_123", prompt: "Check deployment status." })
   * @adr 0010
   */
  readonly create: (input: CreateInput) => Effect.Effect<ScheduleWithNextRun, ScheduleError>
  /**
   * Reads one schedule definition by its slug name.
   *
   * @capability experimental.positronic.schedule.get
   * @invoker operator
   * @input { name: string }
   * @output ScheduleWithNextRun
   * @example const schedule = yield* schedules.get("deploy-poll")
   * @adr 0010
   */
  readonly get: (name: string) => Effect.Effect<ScheduleWithNextRun, ScheduleError>
  /**
   * Reads the authoritative Markdown definition and compares it with the SQLite index without reindexing the schedule.
   * @capability experimental.positronic.schedule.audit
   * @invoker operator
   * @input { name: string }
   * @output ScheduleAudit
   * @example const audit = yield* schedules.audit("daily-report")
   * @adr 0020
   */
  readonly audit: (name: string) => Effect.Effect<ScheduleAudit, ScheduleError>
  /**
   * Updates only the prompt when the canonical definition still matches the snapshot.
   * Changing a prompt with current approval requires explicit confirmation. The old
   * grants and fingerprint are retained for review and the result signals authorizationInvalidated.
   * @capability experimental.positronic.schedule.update-prompt
   * @invoker operator
   * @input { name: string, prompt: string, expected: Schedule, confirmAuthorizationInvalidation?: boolean }
   * @output ScheduleWithNextRun
   * @example const updated = yield* schedules.updatePrompt("deploy-poll", "Check again.", schedule.schedule)
   * @adr 0010
   */
  readonly updatePrompt: (
    name: string,
    prompt: string,
    expected: Schedule,
    confirmAuthorizationInvalidation?: boolean,
  ) => Effect.Effect<ScheduleWithNextRun, ScheduleError>
  readonly updateTarget: (name: string, target: Schedule["target"], expected: Schedule) => Effect.Effect<ScheduleWithNextRun, ScheduleError>
  /**
   * Approves exact tool permission/pattern grants for this schedule revision; an empty list revokes them.
   * @capability experimental.positronic.schedule.authorization
   * @invoker operator
   * @input { name, grants, expected }
   * @output ScheduleWithNextRun
   * @example yield* schedules.setGrants("daily-report", [{ permission: "agentmail_send_email", pattern: "*" }], current)
   * @adr 0020
   */
  readonly setGrants: (
    name: string,
    grants: readonly { permission: string; pattern: string }[],
    expected: Schedule,
  ) => Effect.Effect<ScheduleWithNextRun, ScheduleError>
  /**
   * Approves the exact fixed-shell revision without session tool grants.
   * The process still runs as the service user and can reach whatever that
   * user can reach, including the Docker Engine when ADR 0055 applies.
   * Approval stores the canonical directory and the device:inode observed now.
   * A later identity change does not rewrite this approval; launch refuses it.
   * @capability experimental.positronic.schedule.approve-shell
   * @invoker operator
   * @input { name: string, expected: Schedule }
   * @output ScheduleWithNextRun
   * @example yield* schedules.approveShell("fixture-report", current.schedule)
   * @adr 0020
   */
  readonly approveShell: (name: string, expected: Schedule) => Effect.Effect<ScheduleWithNextRun, ScheduleError>
  /**
   * Replaces the fixed-shell execution fields. A change that alters the
   * approval digest keeps the previous fingerprint for review and reports
   * approval-stale. The observed directory identity is cleared.
   * @capability experimental.positronic.schedule.update-shell
   * @invoker operator
   * @input { name: string, revision: ShellRevision, expected: Schedule, confirmAuthorizationInvalidation?: boolean }
   * @output ScheduleWithNextRun
   * @example yield* schedules.updateShell("fixture-report", revision, current.schedule, true)
   * @adr 0020
   */
  readonly updateShell: (
    name: string,
    revision: ShellRevision,
    expected: Schedule,
    confirmAuthorizationInvalidation?: boolean,
  ) => Effect.Effect<ScheduleWithNextRun, ScheduleError>
  /**
   * Lists durable schedule definitions with their next eligible runs.
   *
   * @capability experimental.positronic.schedule.list
   * @invoker operator
   * @input none
   * @output readonly ScheduleWithNextRun[]
   * @example const schedules = yield* schedules.list()
   * @adr 0010
   */
  readonly list: () => Effect.Effect<readonly ScheduleWithNextRun[], ScheduleError>
  /**
   * Disables a schedule without deleting its definition or run history.
   *
   * @capability experimental.positronic.schedule.pause
   * @invoker operator
   * @input { name: string }
   * @output ScheduleWithNextRun
   * @example const schedule = yield* schedules.pause("deploy-poll")
   * @adr 0010
   */
  readonly pause: (name: string) => Effect.Effect<ScheduleWithNextRun, ScheduleError>
  /**
   * Enables a schedule and recalculates its next eligible run.
   *
   * @capability experimental.positronic.schedule.resume
   * @invoker operator
   * @input { name: string }
   * @output ScheduleWithNextRun
   * @example const schedule = yield* schedules.resume("deploy-poll")
   * @adr 0010
   */
  readonly resume: (name: string) => Effect.Effect<ScheduleWithNextRun, ScheduleError>
  /**
   * Deletes a schedule definition while retaining its historical runs.
   *
   * @capability experimental.positronic.schedule.delete
   * @invoker operator
   * @input { name: string }
   * @output boolean
   * @example const removed = yield* schedules.delete("deploy-poll")
   * @adr 0010
   */
  readonly delete: (name: string) => Effect.Effect<boolean, ScheduleError>
  /**
   * Finds enabled schedule definitions whose next run is due.
   *
   * @capability experimental.positronic.schedule.due
   * @invoker scheduler
   * @input { now?: number }
   * @output readonly Schedule[]
   * @example const due = yield* schedules.due(Date.now())
   * @adr 0010
   */
  readonly due: (now?: number) => Effect.Effect<readonly Schedule[], ScheduleError>
  /**
   * Atomically claims one due schedule run for dispatch.
   *
   * @capability experimental.positronic.schedule.claim-due
   * @invoker scheduler
   * @input { scheduleID: string, now?: number }
   * @output ScheduleRun | undefined
   * @example const run = yield* schedules.claimDue(schedule.id)
   * @adr 0010
   */
  readonly claimDue: (scheduleID: string, now?: number) => Effect.Effect<ScheduleRun | undefined, ScheduleError>
  readonly acquireDispatcherLease: (owner: string, now?: number, durationMs?: number) => Effect.Effect<boolean, ScheduleError>
  readonly markRunningUncertain: () => Effect.Effect<number, ScheduleError>
  readonly recordV2Intent: (input: {
    readonly receipt: Omit<ScheduleReceipt, "payloadHash" | "updatedAt" | "stage"> & { readonly stage?: "intent-recorded" }
    readonly payload: string
  }) => Effect.Effect<ScheduleReceipt, ScheduleError>
  readonly transitionV2Receipt: (runID: string, expectedStage: ScheduleReceiptStage, stage: ScheduleReceiptStage, admissionSequence?: number) => Effect.Effect<ScheduleReceipt, ScheduleError>
  /**
   * Cancels one still-open V2 run by its original identity and closes its
   * receipt and run history atomically.
   * @capability experimental.positronic.schedule.cancel-v2-run
   * @invoker operator
   * @input { runID: string, detail?: string }
   * @output ScheduleRun
   * @example yield* schedules.cancelV2Run(runID, "operator deactivation")
   * @adr 0010
   */
  readonly cancelV2Run: (runID: string, detail?: string) => Effect.Effect<ScheduleRun, ScheduleError>
  readonly v2Intent: (runID: string) => Effect.Effect<{ readonly receipt: ScheduleReceipt; readonly payload: string } | undefined, ScheduleError>
  /**
   * Finalizes a claimed schedule run after policy-aware dispatch.
   *
   * @capability experimental.positronic.schedule.complete-run
   * @invoker scheduler
   * @input { runID: string, status: "succeeded" | "failed" | "skipped" | "blocked" | "uncertain", detail?: string, reasonCode?: RunReasonCode }
   * @output ScheduleRun
   * @example const run = yield* schedules.completeRun(runID, "succeeded")
   * @adr 0010
   */
  readonly completeRun: (
    runID: string,
    status: Exclude<RunStatus, "running">,
    detail?: string,
    reasonCode?: RunReasonCode,
  ) => Effect.Effect<ScheduleRun, ScheduleError>
  /**
   * Explicitly requeues a blocked run; uncertain runs require duplicate-effect acknowledgement.
   * @capability experimental.positronic.schedule.retry-run
   * @invoker operator
   * @input { runID, confirmPossibleDuplicate?, expectedScheduleID? }
   * @output ScheduleRun
   * @example yield* schedules.retryRun(runID)
   * @adr 0020
   */
  readonly retryRun: (
    runID: string,
    confirmPossibleDuplicate?: boolean,
    expectedScheduleID?: string,
    acknowledgedBy?: string,
  ) => Effect.Effect<ScheduleRun, ScheduleError>
  /**
   * Lists historical runs for a schedule ID.
   *
   * @capability experimental.positronic.schedule.history
   * @invoker operator
   * @input { scheduleID: string, limit?: number }
   * @output readonly ScheduleRun[]
   * @example const runs = yield* schedules.history(schedule.id)
   * @adr 0010
   */
  readonly history: (scheduleID: string, limit?: number) => Effect.Effect<readonly ScheduleRun[], ScheduleError>
  /**
   * Counts the runs of a schedule. The history read is bounded, so the
   * consumer of the history declares what the bound left out.
   *
   * @capability experimental.positronic.schedule.run-count
   * @invoker operator
   * @input { scheduleID: string }
   * @output number
   * @example const total = yield* schedules.countRuns(schedule.id)
   * @adr 0010
   */
  readonly countRuns: (scheduleID: string) => Effect.Effect<number, ScheduleError>
}

export class Service extends Context.Service<Service, Interface>()("@positronic/Schedule") {}

export const make = (paths: Paths.PositronicPaths, options?: { now?: () => number }): Interface => {
  const store = new ScheduleStore({ home: paths.home, ...(options?.now ? { now: options.now } : {}) })
  return {
    create: store.create.bind(store),
    get: store.get.bind(store),
    audit: store.audit.bind(store),
    updatePrompt: store.updatePrompt.bind(store),
    updateTarget: store.updateTarget.bind(store),
    setGrants: store.setGrants.bind(store),
    approveShell: store.approveShell.bind(store),
    updateShell: store.updateShell.bind(store),
    list: store.list.bind(store),
    pause: store.pause.bind(store),
    resume: store.resume.bind(store),
    delete: store.delete.bind(store),
    due: store.due.bind(store),
    claimDue: store.claimDue.bind(store),
    acquireDispatcherLease: store.acquireDispatcherLease.bind(store),
    markRunningUncertain: store.markRunningUncertain.bind(store),
    recordV2Intent: store.recordV2Intent.bind(store),
    transitionV2Receipt: store.transitionV2Receipt.bind(store),
    cancelV2Run: store.cancelV2Run.bind(store),
    v2Intent: store.v2Intent.bind(store),
    completeRun: store.completeRun.bind(store),
    retryRun: store.retryRunWithAcknowledgement.bind(store),
    history: store.history.bind(store),
    countRuns: store.countRuns.bind(store),
  }
}

export const makeLayer = (paths: Paths.PositronicPaths): Layer.Layer<Service> => Layer.succeed(Service, make(paths))

export const layer = makeLayer(Paths.resolvePositronicPaths())

export const node = makeGlobalNode({
  service: Service,
  layer: layer as Layer.Layer<Service, never, never>,
  deps: [],
})

export * from "./paths"
export * from "./schema"
export * from "./store"
export * from "./dispatcher"
export * from "./policy-decision"
