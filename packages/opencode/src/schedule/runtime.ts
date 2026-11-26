import { isAbsolute, relative, sep } from "node:path"
import { ShellJobReceipt } from "@opencode-ai/core/shell-job-receipt"
import { ChildProcess } from "effect/unstable/process"
import { Duration, Effect, Layer, Option, Scope } from "effect"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { AppProcess } from "@opencode-ai/core/process"
import { BackgroundJob } from "@opencode-ai/core/background-job"
import { ShellSupervisor } from "@opencode-ai/core/shell-supervisor"
import { Schedule } from "@positronic/schedule"
import { Paths } from "@positronic/projects"
import { Policy } from "@positronic/policy-hierarchy"
import { InstanceStore } from "@/project/instance-store"
import { ProjectV2 } from "@positronic/opencode-core/project"
import { Session } from "@/session/session"
import { SessionPrompt } from "@/session/prompt"
import { MessageID, PartID, SessionID } from "@/session/schema"
import { ScheduleAuthorization } from "./authorization-context"
import type { ScheduleAuthorizationContext } from "./authorization-context"
import { SessionV2 } from "@opencode-ai/core/session"
import { SessionMessage } from "@opencode-ai/core/session/message"
import { Projects } from "@positronic/projects"
import { V2Target } from "./v2-target"
import { FSUtil } from "@positronic/opencode-core/fs-util"
import { AbsolutePath } from "@positronic/opencode-core/schema"

const home = Paths.resolvePositronicPaths().home

let cancelFixedShellRun: ((runID: string) => Effect.Effect<Schedule.Dispatcher.DispatchOutcome, never, never>) | undefined

/** Forwards a fixed-shell job id to the supervisor started with this process. */
export const cancelFixedShell = (runID: string) =>
  cancelFixedShellRun
    ? cancelFixedShellRun(runID)
    : Effect.succeed({
        scheduleID: runID,
        scheduleName: runID,
        status: "skipped" as const,
        runID,
        detail: "shell supervisor is not running",
      })

export const layer = Layer.effectDiscard(Effect.gen(function* () {
  const schedules = yield* Schedule.Service
  const policy = yield* Policy.Service
  const instances = yield* InstanceStore.Service
  const sessions = yield* Session.Service
  const prompts = yield* SessionPrompt.Service
  const sessionsV2 = yield* SessionV2.Service
  const projects = yield* Projects.Service
  const upstreamProjects = yield* ProjectV2.Service
  const fs = yield* FSUtil.Service
  const scope = yield* Scope.Scope
  const owner = crypto.randomUUID()
  const supervisor = yield* ShellSupervisor.make().pipe(
    Effect.provide(Layer.mergeAll(LayerNode.compile(AppProcess.node), LayerNode.compile(BackgroundJob.node))),
  )

  const dispatcher = Schedule.Dispatcher.makeDispatcher({
    home,
    owner,
    reserveShell: (request) =>
      ShellJobReceipt.reserve(request.directory, {
        id: request.jobID,
        owner: { type: "schedule", scheduleID: request.scheduleID, runID: request.runID },
        location: request.location,
        toolCallID: request.toolCallID,
        command: request.command,
        now: request.now,
      }).pipe(Effect.map((receipt) => ({ state: receipt.state }))),
    authorizeShell: (schedule, run) =>
      Schedule.Policy.gateTrigger(
        policy,
        schedule.name,
        schedule.trigger,
        undefined,
        schedule.projectPath,
        run.id,
        [{ permission: `schedule.trigger.${schedule.trigger}`, pattern: schedule.name, action: "allow" as const }],
        schedule.id,
      ).pipe(Effect.map((decision) => decision.allowed
        ? { allowed: true as const }
        : {
            allowed: false as const,
            status: decision.status ?? "skipped" as const,
            reason: decision.reason ?? "policy did not allow trigger",
            reasonCode: decision.status === "blocked" ? "policy-ask" as const : "policy-deny" as const,
          })),
    launchShell: (request) => Effect.gen(function* () {
      const launched = yield* supervisor.launch({
        directory: request.directory,
        id: request.jobID,
        owner: { type: "schedule", scheduleID: request.scheduleID, runID: request.runID },
        location: request.location,
        toolCallID: request.toolCallID,
        commandText: request.command,
        command: ChildProcess.make(request.command, [], {
          cwd: request.workdir,
          shell: request.shell,
          stdin: "ignore",
          detached: process.platform !== "win32",
          forceKillAfter: Duration.seconds(3),
        }),
        wait: Duration.millis(request.waitMs),
        deadline: Duration.millis(request.deadlineMs),
      })
      if (launched.outcome === "running") return { outcome: "running" as const }
      const state = launched.receipt.state
      const status = state === "completed"
        ? "succeeded" as const
        : state === "uncertain"
          ? "uncertain" as const
          : state === "cancelled"
            ? "skipped" as const
            : "failed" as const
      const output = new TextDecoder().decode(yield* ShellJobReceipt.readOutput(request.directory, request.jobID))
      return {
        outcome: "inline" as const,
        status,
        ...(launched.exitCode === undefined ? {} : { exitCode: launched.exitCode }),
        ...(launched.receipt.reason === undefined ? {} : { reason: launched.receipt.reason }),
        output,
      }
    }),
    observeShell: (request) => Effect.gen(function* () {
      const receipt = yield* ShellJobReceipt.get(request.directory, request.jobID, Date.now())
      if (!receipt) return { state: "missing" as const }
      const output = new TextDecoder().decode(yield* ShellJobReceipt.readOutput(request.directory, request.jobID))
      return {
        state: receipt.state,
        ...(receipt.exitCode === undefined ? {} : { exitCode: receipt.exitCode }),
        ...(receipt.reason === undefined ? {} : { reason: receipt.reason }),
        output,
      }
    }),
    recoverShell: (directory) => supervisor.recover(directory),
    cancelShell: (request) => Effect.gen(function* () {
      const receipt = (yield* supervisor.cancel(request.directory, request.jobID)) ?? (yield* ShellJobReceipt.get(request.directory, request.jobID, Date.now()))
      if (!receipt) return { state: "missing" as const }
      const output = new TextDecoder().decode(yield* ShellJobReceipt.readOutput(request.directory, request.jobID))
      return {
        state: receipt.state,
        ...(receipt.exitCode === undefined ? {} : { exitCode: receipt.exitCode }),
        ...(receipt.reason === undefined ? {} : { reason: receipt.reason }),
        output,
      }
    }),
    trigger: (schedule, run) => Effect.gen(function* () {
      if (schedule.trigger !== "wake_session") {
        return { status: "skipped" as const, detail: `${schedule.trigger} has no runtime adapter` }
      }
      if (schedule.target?.generation === "v2") {
        const resolved = yield* V2Target.resolveV2Target(
          schedule.target,
          sessionsV2,
          projects,
          upstreamProjects,
        ).pipe(Effect.provideService(FSUtil.Service, fs), Effect.option)
        if (Option.isNone(resolved)) return { status: "skipped" as const, detail: "V2 target unavailable" }

        const authorization = Schedule.Authorization.authorizationState(schedule)
        const approved = authorization === "current"
        const grants = approved ? schedule.grants ?? [] : []
        if (!approved) {
          return {
            status: authorization === "grants-absent" ? "blocked" as const : "skipped" as const,
            detail: `schedule authorization is ${authorization}`,
            reasonCode: authorization === "grants-absent" ? "grants-absent" as const : "approval-stale" as const,
          }
        }
        const decision = yield* Schedule.Policy.gateTrigger(
          policy,
          schedule.name,
          schedule.trigger,
          resolved.value.sessionID,
          resolved.value.projectPath,
          run.id,
          [
            ...grants.map((grant) => ({ ...grant, action: "allow" as const })),
            ...(approved ? [{ permission: `schedule.trigger.${schedule.trigger}`, pattern: schedule.name, action: "allow" as const }] : []),
          ],
          schedule.id,
        )
        if (!decision.allowed) {
          const reasonCode = decision.status === "skipped"
            ? "policy-deny" as const
            : authorization === "current" ? "policy-ask" as const : authorization
          return {
            status: decision.status ?? "skipped",
            detail: decision.reason ?? "policy did not allow trigger",
            reasonCode,
          }
        }

        const parent = yield* sessionsV2.get(resolved.value.sessionID).pipe(Effect.option)
        if (Option.isNone(parent)) return { status: "skipped" as const, detail: "V2 parent session unavailable" }
        const childSessionID = SessionV2.SessionSchema.ID.make(`ses_schedule_${run.id.replaceAll("-", "")}`)
        const messageID = SessionMessage.ID.make(`msg_${run.id.replaceAll("-", "")}`)
        const receipt = yield* schedules.recordV2Intent({
          receipt: {
            scheduleID: schedule.id,
            runID: run.id,
            occurrenceAt: run.startedAt,
            action: "wake_session",
            generation: "v2",
            revision: schedule.approvalFingerprint!,
            authorizationScope: schedule.id,
            sessionID: childSessionID,
            parentSessionID: resolved.value.sessionID,
            childSessionID,
            sessionDirectory: resolved.value.sessionDirectory,
            projectKey: resolved.value.projectKey,
            projectPath: resolved.value.projectPath,
            ...(resolved.value.placementRevision === undefined ? {} : { placementRevision: resolved.value.placementRevision }),
            messageID,
            delivery: "queue",
          },
          payload: schedule.prompt,
        })
        const child = yield* sessionsV2.create({
          id: childSessionID,
          exact: true,
          parentID: resolved.value.sessionID,
          ...(parent.value.agent ? { agent: parent.value.agent } : {}),
          ...(parent.value.model ? { model: parent.value.model } : {}),
          location: { directory: AbsolutePath.make(resolved.value.sessionDirectory) },
        }).pipe(Effect.option)
        if (Option.isNone(child) || child.value.parentID !== resolved.value.sessionID ||
          child.value.projectID !== parent.value.projectID || child.value.location.directory !== resolved.value.sessionDirectory ||
          child.value.agent !== parent.value.agent || JSON.stringify(child.value.model) !== JSON.stringify(parent.value.model)) {
          yield* schedules.transitionV2Receipt(run.id, receipt.stage, "failed")
          return { status: "failed" as const, detail: "V2 child session identity did not match its parent" }
        }
        const authorizationState: ScheduleAuthorizationContext["state"] = { hadAuthorizedTool: false }
        const context: ScheduleAuthorizationContext = {
          scheduleID: schedule.id,
          runID: run.id,
          projectPath: resolved.value.projectPath,
          grants,
          state: authorizationState,
          validate: () => Effect.gen(function* () {
            const current = yield* schedules.get(schedule.name)
            if (
              !current.schedule.enabled ||
              !Schedule.Authorization.hasCurrentAuthorization(current.schedule) ||
              JSON.stringify(current.schedule.target) !== JSON.stringify(schedule.target) ||
              current.schedule.approvalFingerprint !== schedule.approvalFingerprint ||
              current.schedule.target?.generation !== "v2"
            ) return false
            const fresh = yield* V2Target.resolveV2Target(current.schedule.target, sessionsV2, projects, upstreamProjects).pipe(
              Effect.provideService(FSUtil.Service, fs),
              Effect.option,
            )
            return Option.isSome(fresh) &&
              fresh.value.sessionID === resolved.value.sessionID &&
              fresh.value.sessionDirectory === resolved.value.sessionDirectory &&
              fresh.value.projectPath === resolved.value.projectPath
          }).pipe(Effect.catch(() => Effect.succeed(false))),
        }
        const admittedExit = yield* sessionsV2.prompt({
          id: messageID,
          sessionID: childSessionID,
          prompt: { text: schedule.prompt },
          delivery: "queue",
          origin: { type: "schedule", scheduleID: schedule.id, runID: run.id },
          resume: false,
        }).pipe(Effect.provideService(ScheduleAuthorization, context), Effect.exit)
        if (admittedExit._tag === "Failure") {
          yield* schedules.transitionV2Receipt(run.id, "intent-recorded", "failed")
          return { status: "failed" as const, detail: "V2 session input admission failed" }
        }
        const admitted = admittedExit.value
        yield* schedules.transitionV2Receipt(run.id, receipt.stage, "admitted", admitted.admittedSeq)
        yield* schedules.transitionV2Receipt(run.id, "admitted", "promoted")
        yield* schedules.transitionV2Receipt(run.id, "promoted", "running")
        const resumed = yield* sessionsV2.resume(childSessionID).pipe(
          Effect.provideService(ScheduleAuthorization, context),
          Effect.exit,
        )
        if (authorizationState.blocked) {
          const detail = `tool permission ${authorizationState.blocked.permission} was ${authorizationState.blocked.action === "ask" ? "not preapproved" : "denied"}`
          if (authorizationState.hadAuthorizedTool) {
            yield* schedules.transitionV2Receipt(run.id, "running", "uncertain")
            return { status: "uncertain" as const, detail: `${detail}; an earlier tool may already have had an effect` }
          }
          const status = authorizationState.blocked.action === "ask" ? "blocked" as const : "skipped" as const
          yield* schedules.transitionV2Receipt(run.id, "running", status)
          return { status, detail }
        }
        if (resumed._tag === "Failure") {
          const detail = "V2 session execution failed"
          const status = authorizationState.hadAuthorizedTool ? "uncertain" as const : "failed" as const
          yield* schedules.transitionV2Receipt(run.id, "running", status)
          return status === "uncertain"
            ? { status, detail: `${detail}; operator review required` }
            : { status, detail }
        }
        yield* schedules.transitionV2Receipt(run.id, "running", "succeeded")
        return { status: "succeeded" as const, detail: `V2 child session turn completed for ${childSessionID}` }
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
      if (schedule.projectPath && target.value.projectID !== ProjectV2.ID.global) {
        const path = relative(schedule.projectPath, directory)
        if (path === ".." || path.startsWith(`..${sep}`) || isAbsolute(path)) {
          yield* Effect.logWarning("schedule target session outside project", {
            scheduleID: schedule.id,
            runID: run.id,
            sessionID: schedule.sessionID,
            sessionProjectID: target.value.projectID,
            relativePath: path,
          })
          return { status: "skipped" as const, detail: "target session belongs to another project" }
        }
      }
      const instance = yield* instances.load({ directory })
      const authorization = Schedule.Authorization.authorizationState(schedule)
      const approved = authorization === "current"
      const grants = approved ? schedule.grants ?? [] : []
      const decision = yield* Schedule.Policy.gateTrigger(
        policy,
        schedule.name,
        schedule.trigger,
        sessionID.value,
        schedule.projectPath ?? (instance.worktree === "/" ? directory : instance.worktree),
        run.id,
        [
          ...grants.map((grant) => ({ ...grant, action: "allow" as const })),
          ...(approved ? [{ permission: `schedule.trigger.${schedule.trigger}`, pattern: schedule.name, action: "allow" as const }] : []),
        ],
        schedule.id,
      )
      if (!decision.allowed) {
        const reasonCode = decision.status === "skipped"
          ? "policy-deny" as const
          : authorization === "current" ? "policy-ask" as const : authorization
        yield* Effect.logWarning("schedule trigger rejected", {
          scheduleID: schedule.id,
          runID: run.id,
          authorization,
          grantsCount: schedule.grants?.length ?? 0,
          fingerprintPresent: Boolean(schedule.approvalFingerprint),
          fingerprintMatch: Boolean(schedule.approvalFingerprint && schedule.approvalFingerprint === Schedule.Authorization.authorizationFingerprint(schedule)),
          reasonCode,
          status: decision.status ?? "skipped",
        })
        return {
          status: decision.status ?? "skipped",
          detail: decision.reason ?? "policy did not allow trigger",
          reasonCode,
        }
      }

      const timestamp = ((BigInt(run.startedAt) * 4096n) & 0xffffffffffffn).toString(16).padStart(12, "0")
      const deliveryID = `${timestamp}${run.id.replaceAll("-", "")}`
      const authorizationState: ScheduleAuthorizationContext["state"] = { hadAuthorizedTool: false }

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
      })).pipe(Effect.provideService(ScheduleAuthorization, {
        scheduleID: schedule.id,
        runID: run.id,
        projectPath: schedule.projectPath,
        grants,
        state: authorizationState,
      }))
      if (authorizationState.blocked) {
        const detail = `tool permission ${authorizationState.blocked.permission} was ${authorizationState.blocked.action === "ask" ? "not preapproved" : "denied"}`
        if (authorizationState.hadAuthorizedTool) {
          return { status: "uncertain" as const, detail: `${detail}; an earlier tool may already have had an effect` }
        }
        return authorizationState.blocked.action === "ask"
          ? { status: "blocked" as const, detail }
          : { status: "skipped" as const, detail }
      }
      if (result.info.role === "assistant" && result.info.error) {
        return authorizationState.hadAuthorizedTool
          ? { status: "uncertain" as const, detail: "session turn failed after tool permissions were allowed; operator review required" }
          : { status: "failed" as const, detail: "session turn ended with an assistant error" }
      }
      return { status: "succeeded" as const, detail: `session turn completed for ${schedule.sessionID}` }
    }),
    recover: (schedule, run, receipt) => Effect.gen(function* () {
      if (schedule.target?.generation !== "v2" || !receipt) return { status: "uncertain" as const, detail: "missing V2 recovery identity" }
      const resolved = yield* V2Target.resolveV2Target(
        schedule.target,
        sessionsV2,
        projects,
        upstreamProjects,
      ).pipe(Effect.provideService(FSUtil.Service, fs), Effect.option)
      const childSessionID = receipt.childSessionID
        ? SessionV2.SessionSchema.ID.make(receipt.childSessionID)
        : SessionV2.SessionSchema.ID.make(receipt.sessionID)
      const existingChild = receipt.childSessionID
        ? yield* sessionsV2.get(childSessionID).pipe(Effect.option)
        : Option.none()
      const validChild = Option.isSome(resolved) && Option.isSome(existingChild) &&
        existingChild.value.parentID === resolved.value.sessionID &&
        existingChild.value.projectID === resolved.value.projectID &&
        existingChild.value.location.directory === resolved.value.sessionDirectory
      if (Option.isNone(resolved) ||
        receipt.scheduleID !== schedule.id ||
        receipt.runID !== run.id ||
        receipt.revision !== schedule.approvalFingerprint ||
        (receipt.childSessionID
          ? receipt.parentSessionID !== resolved.value.sessionID ||
            (Option.isNone(existingChild) && receipt.stage !== "intent-recorded") ||
            (Option.isSome(existingChild) && !validChild)
          : receipt.sessionID !== resolved.value.sessionID) ||
        receipt.sessionDirectory !== resolved.value.sessionDirectory ||
        receipt.projectPath !== resolved.value.projectPath ||
        Schedule.Authorization.authorizationState(schedule) !== "current") {
        if (receipt.stage !== "intent-recorded") yield* schedules.transitionV2Receipt(run.id, receipt.stage, "uncertain")
        return { status: "uncertain" as const, detail: "V2 recovery identity or authorization changed" }
      }

      if (receipt.childSessionID && Option.isNone(existingChild)) {
        const parent = yield* sessionsV2.get(resolved.value.sessionID).pipe(Effect.option)
        if (Option.isNone(parent)) return { status: "uncertain" as const, detail: "V2 parent session unavailable during child creation recovery" }
        const adopted = yield* sessionsV2.create({
          id: childSessionID,
          exact: true,
          parentID: resolved.value.sessionID,
          ...(parent.value.agent ? { agent: parent.value.agent } : {}),
          ...(parent.value.model ? { model: parent.value.model } : {}),
          location: { directory: AbsolutePath.make(resolved.value.sessionDirectory) },
        }).pipe(Effect.option)
        if (Option.isNone(adopted) || adopted.value.parentID !== resolved.value.sessionID ||
          adopted.value.projectID !== resolved.value.projectID || adopted.value.location.directory !== resolved.value.sessionDirectory ||
          adopted.value.agent !== parent.value.agent || JSON.stringify(adopted.value.model) !== JSON.stringify(parent.value.model))
          return { status: "uncertain" as const, detail: "V2 child creation recovery found a conflicting identity" }
      }

      const grants = schedule.grants ?? []
      const state: ScheduleAuthorizationContext["state"] = { hadAuthorizedTool: false }
      const context: ScheduleAuthorizationContext = {
        scheduleID: schedule.id,
        runID: run.id,
        projectPath: resolved.value.projectPath,
        grants,
        state,
      }
      const input = yield* sessionsV2.input(SessionMessage.ID.make(receipt.messageID))
      const payloadHash = new Bun.CryptoHasher("sha256").update(schedule.prompt).digest("hex")
      if (receipt.payloadHash !== payloadHash) {
        if (receipt.stage !== "intent-recorded") yield* schedules.transitionV2Receipt(run.id, receipt.stage, "uncertain")
        return { status: "uncertain" as const, detail: "V2 recovery payload changed" }
      }
      if (!input && receipt.stage === "intent-recorded") {
        const admitted = yield* sessionsV2.prompt({
          id: SessionMessage.ID.make(receipt.messageID),
          sessionID: childSessionID,
          prompt: { text: schedule.prompt },
          delivery: "queue",
          origin: { type: "schedule", scheduleID: schedule.id, runID: run.id },
          resume: false,
        }).pipe(Effect.provideService(ScheduleAuthorization, context))
        yield* schedules.transitionV2Receipt(run.id, "intent-recorded", "admitted", admitted.admittedSeq)
        yield* sessionsV2.resume(childSessionID).pipe(
          Effect.provideService(ScheduleAuthorization, context),
          Effect.forkIn(scope, { startImmediately: true }),
        )
        return { status: "pending" as const, detail: "V2 admission recovered; execution wake requested" }
      }
      if (input?.promotedSeq === undefined && receipt.stage === "admitted") {
        yield* sessionsV2.resume(childSessionID).pipe(
          Effect.provideService(ScheduleAuthorization, context),
          Effect.forkIn(scope, { startImmediately: true }),
        )
        return { status: "pending" as const, detail: "V2 input remains pending; execution wake requested" }
      }
      if (yield* sessionsV2.active.pipe(Effect.map((active) => active.has(childSessionID))))
        return { status: "pending" as const, detail: "V2 execution is still active" }
      if (receipt.stage !== "uncertain") yield* schedules.transitionV2Receipt(run.id, receipt.stage, "uncertain")
      return { status: "uncertain" as const, detail: "V2 execution was promoted before restart; operator review required" }
    }),
  })
  cancelFixedShellRun = dispatcher.cancel
  yield* Effect.addFinalizer(() => Effect.sync(() => {
    if (cancelFixedShellRun === dispatcher.cancel) cancelFixedShellRun = undefined
  }))

  let recoveryChecked = false
  yield* Effect.gen(function* () {
    while (true) {
      const now = Date.now()
      const acquired = yield* schedules.acquireDispatcherLease(owner, now).pipe(
        Effect.catchCause((cause) => Effect.logError("schedule lease failed", { cause }).pipe(Effect.as(false))),
      )
      if (acquired) {
        let canDispatch = recoveryChecked
        if (!recoveryChecked) {
          canDispatch = yield* schedules.markRunningUncertain().pipe(
            Effect.tap((count) => Effect.logWarning("interrupted schedule runs marked uncertain; automatic replay disabled", { count })),
            Effect.as(true),
            Effect.catchCause((cause) => Effect.logError("schedule recovery review marking failed; dispatch paused", { cause }).pipe(Effect.as(false))),
          )
          recoveryChecked = canDispatch
        }
        if (canDispatch) {
          yield* Effect.tryPromise({ try: () => Schedule.RuntimeStatus.mark(home, now), catch: (cause) => cause }).pipe(
            Effect.catchCause((cause) => Effect.logError("schedule status update failed", { cause })),
          )
          yield* dispatcher.tick(now).pipe(Effect.forkIn(scope, { startImmediately: true }))
        }
      }
      yield* Effect.sleep("5 seconds")
    }
  }).pipe(Effect.forkScoped)
}))
