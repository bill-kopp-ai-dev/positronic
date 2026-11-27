import { makeHarnessHandlers } from "./harness"
import { JournalContext } from "@/positronic/journal/context"
import { MemoryAccess } from "@/positronic/memory/access"
import { MemoryRuntime } from "@/positronic/memory/runtime"
import { GlobalStorage } from "@/positronic/memory/global-storage"
import { operationStatus } from "@/positronic/memory/navigator"
import { InstanceRef } from "@/effect/instance-ref"
import { InstanceStore } from "@/project/instance-store"
import { DreamReview } from "@/positronic/memory/dream-review"
import { MemoryGraph } from "@positronic/memory-graphify"
import { asMemoryError } from "../groups/memory"
import { DateTime, Effect } from "effect"
import { HttpServerRequest } from "effect/unstable/http"
import { HttpApiBuilder, HttpApiError } from "effect/unstable/httpapi"
import { Projects } from "@positronic/projects"
import { Paths } from "@positronic/projects"
import { Config } from "@/config/config"
import { Journal } from "@positronic/journal"
import { JournalAccess } from "@/positronic/journal/access"
import { SessionPlacementJournal } from "@/positronic/journal/session-placement"
import { makeJournalHandlers, legacyComposite, legacyEnvelope } from "./journal"
import { asJournalError } from "../groups/journal"
import { Goal } from "@positronic/goal"
import { Schedule } from "@positronic/schedule"
import { Heartbeat } from "@positronic/heartbeat"
import { Session } from "@/session/session"
import { SessionID } from "@/session/schema"
import { SessionV2 } from "@opencode-ai/core/session"
import { SessionDelegation } from "@opencode-ai/core/session/delegation"
import { SessionInput } from "@opencode-ai/core/session/input"
import { ShellJobReceipt } from "@opencode-ai/core/shell-job-receipt"
import { ShellJobQuery } from "@opencode-ai/core/shell-job-query"
import { ShellSupervisor } from "@opencode-ai/core/shell-supervisor"
import { Database } from "@opencode-ai/core/database/database"
import { ProjectV2 } from "@opencode-ai/core/project"
import { Location } from "@opencode-ai/core/location"
import { AbsolutePath } from "@opencode-ai/core/schema"
import { realpath } from "node:fs/promises"
import { resolve } from "node:path"
import { Policy } from "@positronic/policy-hierarchy"
import { GlobalAgent } from "@positronic/global-agent"
import { Tokens } from "@positronic/global-agent/tokens"
import { ServerAuth } from "@/server/auth"
import { PlacementAuthority } from "@/server/placement-authority"
import { McpDocker, McpSchema } from "@positronic/mcp-docker"
import { MCP } from "@/mcp"
import { RuntimeAccess } from "@/positronic/runtime/access"
import { AgentStats } from "@/positronic/agent-stats/collector"
import { SkillWorkshop } from "@positronic/skill-workshop"
import { Service as SkillManage } from "@positronic/skill-workshop/manage"
import { Dream } from "@/dream"
import * as InstanceState from "@/effect/instance-state"
import { InstanceHttpApi } from "../api"
import { requireAttachedMeasureOperator, requireMcpOperator } from "../middleware/authorization"
import type { McpManagedCommand, McpTransitionChoices, McpTransitionApply } from "../groups/positronic"
import { ServiceUnavailableError } from "../errors"
import { discoverManagedTools } from "../mcp-discovery"
import { V2Target } from "@/schedule/v2-target"
import { delegationCancelled, delegationOutcome, processConfirmed, processOutcome } from "@/positronic/activity-cancel"

const asInternal = (cause: unknown): HttpApiError.InternalServerError => {
  void cause
  return new HttpApiError.InternalServerError({})
}

/** How many entries of each activity list one read returns. */
const ACTIVITY_DEFAULT_LIMIT = 20

const inputView = (input: SessionInput.Admitted) => ({
  messageID: input.id,
  delivery: input.delivery,
  state:
    input.promotedSeq !== undefined
      ? ("promoted" as const)
      : input.disposition !== undefined
        ? ("dispositioned" as const)
        : ("admitted" as const),
  admittedAt: DateTime.toEpochMillis(input.timeCreated),
  ...(input.origin ? { origin: input.origin } : {}),
  ...(input.disposition ? { disposition: input.disposition } : {}),
})

const delegationView = (status: SessionDelegation.Status) => ({
  id: status.receipt.id,
  childSessionID: status.receipt.childID,
  state: status.receipt.state,
  phase: status.phase,
  origin: status.receipt.origin,
  mode: status.receipt.mode,
  ...(status.receipt.outcome ? { outcome: status.receipt.outcome } : {}),
  cancelRequested: status.receipt.cancelRequestedAt !== undefined,
})

const processView = (receipt: ShellJobReceipt.Receipt) => ({
  id: receipt.id,
  toolCallID: receipt.toolCallID,
  state: receipt.state,
  cancelRequested: receipt.cancelRequestedAt !== undefined,
  ...(receipt.reason ? { reason: receipt.reason } : {}),
})

const asHeartbeatError = (
  cause: Heartbeat.Schema.HeartbeatError,
): HttpApiError.BadRequest | HttpApiError.NotFound | HttpApiError.Conflict | HttpApiError.InternalServerError => {
  if (cause.reason === "invalid-input") return new HttpApiError.BadRequest({})
  if (cause.reason === "missing") return new HttpApiError.NotFound({})
  if (cause.reason === "busy") return new HttpApiError.Conflict({})
  return new HttpApiError.InternalServerError({})
}

export const asMcpReadError = (
  cause: unknown,
): HttpApiError.BadRequest | HttpApiError.NotFound | HttpApiError.InternalServerError => {
  if (cause instanceof McpSchema.McpDockerError) {
    if (cause.reason === "not-found") return new HttpApiError.NotFound({})
    if (cause.reason.startsWith("invalid-")) return new HttpApiError.BadRequest({})
  }
  return new HttpApiError.InternalServerError({})
}

const asMcpManagedError = (
  cause: unknown,
): HttpApiError.BadRequest | HttpApiError.NotFound | HttpApiError.Conflict | HttpApiError.InternalServerError => {
  if (cause instanceof McpSchema.McpDockerError) {
    if (cause.reason === "not-found") return new HttpApiError.NotFound({})
    if (
      cause.message.includes("revision conflict") ||
      cause.message.includes("preview conflict") ||
      cause.message.includes("registration changed") ||
      cause.message.includes("project path is unavailable")
    )
      return new HttpApiError.Conflict({})
    if (cause.reason.startsWith("invalid-")) return new HttpApiError.BadRequest({})
  }
  return new HttpApiError.InternalServerError({})
}

const asNotFoundOrInternal = (cause: unknown): HttpApiError.NotFound | HttpApiError.InternalServerError => {
  if (
    cause &&
    typeof cause === "object" &&
    "_tag" in cause &&
    (cause as { _tag: unknown })._tag === "ProjectRegistryError"
  ) {
    const tag = (cause as { reason?: string }).reason
    if (tag === "not-found" || tag === "outside-root") {
      return new HttpApiError.NotFound({})
    }
  }
  return new HttpApiError.InternalServerError({})
}

const asConflictOrInternal = (
  cause: unknown,
): HttpApiError.Conflict | HttpApiError.NotFound | HttpApiError.InternalServerError => {
  if (
    cause &&
    typeof cause === "object" &&
    "_tag" in cause &&
    (cause as { _tag: unknown })._tag === "ProjectRegistryError"
  ) {
    const reason = (cause as { reason?: string }).reason
    if (reason === "outside-root" || reason === "not-found") {
      return new HttpApiError.NotFound({})
    }
    const message = (cause as { message?: string }).message ?? ""
    if (message.includes("mtime conflict")) {
      return new HttpApiError.Conflict({})
    }
    if (message.includes("exceeds")) {
      return new HttpApiError.InternalServerError({})
    }
  }
  return new HttpApiError.InternalServerError({})
}

const asDeleteError = (
  cause: unknown,
): HttpApiError.Conflict | HttpApiError.NotFound | HttpApiError.InternalServerError => {
  if (
    cause &&
    typeof cause === "object" &&
    "_tag" in cause &&
    (cause as { _tag: unknown })._tag === "ProjectRegistryError"
  ) {
    const reason = (cause as { reason?: string }).reason
    if (reason === "not-found" || reason === "outside-root") {
      return new HttpApiError.NotFound({})
    }
    // `Projects.Service.delete()` reuses `reason: "io"` with the
    // message "delete refused" to signal that the project is open
    // and must be closed first.
    const message = (cause as { message?: string }).message ?? ""
    if (message.includes("delete refused")) {
      return new HttpApiError.Conflict({})
    }
  }
  return new HttpApiError.InternalServerError({})
}

const asCloneError = (
  cause: unknown,
): HttpApiError.BadRequest | HttpApiError.Conflict | HttpApiError.InternalServerError | ServiceUnavailableError => {
  if (cause && typeof cause === "object" && "_tag" in cause) {
    const tag = cause._tag
    const reason = "reason" in cause && typeof cause.reason === "string" ? cause.reason : undefined
    if (tag === "ProjectCloneError") {
      if (reason === "invalid-url") return new HttpApiError.BadRequest({})
      if (reason === "already-exists") return new HttpApiError.Conflict({})
      if (reason === "git-missing") return new ServiceUnavailableError({ message: "git is not available", service: "git" })
    }
    if (tag === "ProjectRegistryError") {
      if (reason === "outside-root") return new HttpApiError.BadRequest({})
      if (reason === "already-exists") return new HttpApiError.Conflict({})
    }
  }
  return new HttpApiError.InternalServerError({})
}

const asCloneAnalyzeError = (
  cause: unknown,
): HttpApiError.BadRequest | HttpApiError.InternalServerError => {
  if (
    cause &&
    typeof cause === "object" &&
    "_tag" in cause &&
    cause._tag === "ProjectRegistryError" &&
    "reason" in cause &&
    cause.reason === "outside-root"
  ) {
    return new HttpApiError.BadRequest({})
  }
  return new HttpApiError.InternalServerError({})
}

const asSkillError = (_cause: unknown): HttpApiError.InternalServerError => new HttpApiError.InternalServerError({})

type GoalMutationHttpError =
  | HttpApiError.BadRequest
  | HttpApiError.NotFound
  | HttpApiError.Conflict
  | HttpApiError.InternalServerError

type GoalReadHttpError = HttpApiError.BadRequest | HttpApiError.InternalServerError

type GoalClearHttpError = HttpApiError.BadRequest | HttpApiError.InternalServerError

type GoalCreateHttpError = HttpApiError.BadRequest | HttpApiError.Conflict | HttpApiError.InternalServerError

const isGoalError = (cause: unknown): cause is Goal.Schema.GoalError => {
  if (!cause || typeof cause !== "object") return false
  if (!("_tag" in cause)) return false
  const tag = (cause as { _tag: unknown })._tag
  return tag === "GoalError"
}

/**
 * Canonical `GoalError.reason → HTTP status` mapping. Used by every
 * lifecycle endpoint so the operator sees consistent error codes.
 *
 *   - `invalid-input`         → 400 Bad Request (malformed payload,
 *     empty project, etc.)
 *   - `missing`               → 404 Not Found (no shard for session)
 *   - `invalid-transition`    → 409 Conflict (wrong lifecycle for op)
 *   - `active-goal-exists`    → 409 Conflict (create against live)
 *   - `evidence-required`     → 400 Bad Request (invalid completion evidence)
 *   - `corrupt-state`, `io`   → 500 ISE
 *
 * Operators should not see `GoalError` in the wire payload; this
 * mapper is the only place that reasons about GoalError shape.
 */
const asGoalMutationError = (cause: unknown): GoalMutationHttpError => {
  if (isGoalError(cause)) {
    const reason = (cause as { reason?: string }).reason
    switch (reason) {
      case "invalid-input":
      case "evidence-required":
        return new HttpApiError.BadRequest({})
      case "missing":
        return new HttpApiError.NotFound({})
      case "invalid-transition":
      case "active-goal-exists":
        return new HttpApiError.Conflict({})
      default:
        return new HttpApiError.InternalServerError({})
    }
  }
  return new HttpApiError.InternalServerError({})
}

const asGoalReadOrClearError = (cause: unknown): GoalReadHttpError | GoalClearHttpError => {
  if (isGoalError(cause)) {
    const reason = (cause as { reason?: string }).reason
    switch (reason) {
      case "invalid-input":
        return new HttpApiError.BadRequest({})
      default:
        return new HttpApiError.InternalServerError({})
    }
  }
  return new HttpApiError.InternalServerError({})
}

/**
 * `create` cannot return `missing` (the session has no shard yet), so we
 * narrow the union to the subset the OpenAPI declaration allows:
 * `invalid-input → 400`, `active-goal-exists → 409`, anything else → 500.
 */
const asGoalCreateError = (cause: unknown): GoalCreateHttpError => {
  if (isGoalError(cause)) {
    const reason = (cause as { reason?: string }).reason
    switch (reason) {
      case "invalid-input":
        return new HttpApiError.BadRequest({})
      case "active-goal-exists":
        return new HttpApiError.Conflict({})
      default:
        return new HttpApiError.InternalServerError({})
    }
  }
  return new HttpApiError.InternalServerError({})
}

const asSkillReadError = (cause: unknown): HttpApiError.NotFound | HttpApiError.InternalServerError => {
  if (cause && typeof cause === "object" && "_tag" in cause && (cause as { _tag?: unknown })._tag === "WorkshopError") {
    if ((cause as { reason?: string }).reason === "missing") return new HttpApiError.NotFound({})
  }
  return new HttpApiError.InternalServerError({})
}

const isScheduleError = (cause: unknown): cause is Schedule.Schema.ScheduleError => {
  if (!cause || typeof cause !== "object") return false
  if (!("_tag" in cause)) return false
  return (cause as { _tag: unknown })._tag === "ScheduleError"
}

/**
 * Canonical `ScheduleError.reason → HTTP status` mapping used by every
 * schedule endpoint so the operator sees consistent error codes.
 *
 *   - `invalid-input`, `invalid-cron`, `corrupt-definition` → 400 Bad Request
 *   - `missing`                                             → 404 Not Found
 *   - `not-due`, `already-exists`, `stale-definition`,
 *     `authorization-confirmation-required`                → 409 Conflict
 *   - `io`                                                  → 500 Internal Server Error
 */
const asScheduleError = (
  cause: unknown,
): HttpApiError.BadRequest | HttpApiError.NotFound | HttpApiError.Conflict | HttpApiError.InternalServerError => {
  if (isScheduleError(cause)) {
    const reason = (cause as { reason?: string }).reason
    switch (reason) {
      case "invalid-input":
      case "invalid-cron":
      case "corrupt-definition":
        return new HttpApiError.BadRequest({})
      case "missing":
        return new HttpApiError.NotFound({})
      case "not-due":
      case "already-exists":
      case "stale-definition":
      case "authorization-confirmation-required":
        return new HttpApiError.Conflict({})
    }
  }
  return new HttpApiError.InternalServerError({})
}

/**
 * Maps a `SkillWorkshop.Service.list()` result into the shape declared
 * by `WorkshopListResponse`. Required because the service layer's
 * `ProposalSummary` carries extra fields the HTTP schema does not
 * accept (`schemaVersion`, optional `acknowledgeGlobal`).
 */
const listWorkshopProposals = (
  workshop: SkillWorkshop.Interface,
): Effect.Effect<
  ReadonlyArray<{
    readonly id: string
    readonly agentID: string
    readonly name: string
    readonly description?: string
    readonly scope: "global" | "project"
    readonly scopeLabel: "Global Skill" | "Local Skill"
    readonly projectPath?: string
    readonly status: "staged" | "approved" | "rejected"
    readonly operation: "create" | "update" | "delete"
    readonly createdAt: string
    readonly decidedAt?: string
    readonly decisionNote?: string
  }>,
  HttpApiError.InternalServerError
> =>
  workshop.list().pipe(
    Effect.mapError(asInternal),
    Effect.map((proposals) =>
      proposals.map((proposal) => ({
        id: proposal.id,
        agentID: proposal.agentID,
        name: proposal.name,
        ...(proposal.description !== undefined ? { description: proposal.description } : {}),
        scope: proposal.scope,
        scopeLabel: proposal.scopeLabel,
        ...(proposal.projectPath !== undefined ? { projectPath: proposal.projectPath } : {}),
        status: proposal.status,
        operation: proposal.operation,
        createdAt: proposal.createdAt,
        ...(proposal.decidedAt !== undefined ? { decidedAt: proposal.decidedAt } : {}),
        ...(proposal.decisionNote !== undefined ? { decisionNote: proposal.decisionNote } : {}),
      })),
    ),
  )

const asSkillWriteError = (
  cause: unknown,
): HttpApiError.Forbidden | HttpApiError.Conflict | HttpApiError.NotFound | HttpApiError.InternalServerError => {
  if (cause && typeof cause === "object" && "_tag" in cause) {
    const tag = (cause as { _tag: unknown })._tag
    if (tag === "WorkshopError") {
      const reason = (cause as { reason?: string }).reason
      if (reason === "forbidden-global-action") return new HttpApiError.Forbidden({})
      if (reason === "missing") return new HttpApiError.NotFound({})
      if (reason === "conflict" || reason === "already-exists") return new HttpApiError.Conflict({})
    }
  }
  return new HttpApiError.InternalServerError({})
}

export const positronicHandlers = HttpApiBuilder.group(InstanceHttpApi, "positronic", (handlers) =>
  Effect.gen(function* () {
    const projects = yield* Projects.Service
    const runtimeAccess = yield* RuntimeAccess.Service
    const journal = yield* Journal.Service
    const journalAccess = yield* JournalAccess.Service
    const journalHttp = makeJournalHandlers(journalAccess)
    const goal = yield* Goal.Service
    const schedule = yield* Schedule.Service
    const heartbeat = yield* Heartbeat.Service
    const sessions = yield* Session.Service
    const sessionV2 = yield* SessionV2.Service
    const upstreamProjects = yield* ProjectV2.Service
    const policy = yield* Policy.Service
    const globalAgent = yield* GlobalAgent.Service
    const tokens = yield* Tokens.Service
    const retryAcknowledgedBy = Effect.gen(function* () {
      if (yield* ServerAuth.LocalOperator) return "operator:local"
      const request = yield* HttpServerRequest.HttpServerRequest
      const bearer = /^Bearer\s+(.+)$/i.exec(request.headers.authorization ?? "")?.[1]
      if (bearer) {
        if (!tokens.identify) return undefined
        const tokenID = yield* tokens.identify({ token: bearer }).pipe(Effect.mapError(asInternal))
        if (tokenID) return `operator:token:${tokenID}`
        return undefined
      }
      const config = yield* ServerAuth.Config
      if (ServerAuth.required(config)) return `operator:basic:${config.username}`
      return undefined
    })
    const mcpDocker = yield* McpDocker.Service
    const mcp = yield* MCP.Service
    const reconcileManagedMcp = (name: string) => mcp.reconcileManaged(name).pipe(
      Effect.catchCause(() => Effect.logWarning("managed MCP reconciliation failed", { server: name }).pipe(
        Effect.as({ [name]: { status: "degraded" as const, cause: "connection-failed" as const } }),
      )),
    )
    const workshop = yield* SkillWorkshop.Service
    const skillManage = yield* SkillManage
    const dream = yield* Dream.Service
    const memory = yield* MemoryAccess.Service
    const memoryConfig = yield* MemoryRuntime.status()
    const memoryStorage = yield* MemoryRuntime.Storage
    const dreamReview = yield* DreamReview.Service
    const agentStatsService = yield* AgentStats.Service
    // This authenticated HTTP surface is the operator entry point. Agent tools
    // and runtime jobs supply their own invoker internally, never in payloads.
    const actor = Effect.succeed({ invoker: "operator" as const })
    const listProjects = Effect.fn("PositronicHttpApi.listProjects")(function* () {
      yield* projects.restore()
      const items = yield* projects.list().pipe(Effect.mapError(asInternal))
      return { items }
    })

    const infoProject = Effect.fn("PositronicHttpApi.infoProject")(function* (ctx: { params: { keyOrName: string } }) {
      yield* projects.restore()
      // The result already carries the full `stats` block (computed by
      // `Registry.summaryFor`); we just need to forward every field
      // including `description` so the wire payload matches the
      // HTTP schema declared in `groups/positronic.ts`.
      const result = yield* projects.info(ctx.params.keyOrName).pipe(Effect.mapError(asNotFoundOrInternal))
      return {
        name: result.name,
        displayName: result.displayName,
        projectKey: result.projectKey,
        projectRoot: result.projectRoot,
        createdAt: result.createdAt,
        trust: result.trust,
        open: result.open,
        git: result.git,
        stats: result.stats,
        ...(result.description !== undefined ? { description: result.description } : {}),
      }
    })

    const openedProjects = Effect.fn("PositronicHttpApi.openedProjects")(function* () {
      yield* projects.restore()
      return { projects: yield* projects.opened() }
    })

    const requirePlacementOperator = Effect.fn("PositronicHttpApi.requirePlacementOperator")(function* () {
      if (yield* ServerAuth.LocalOperator) return
      const request = yield* HttpServerRequest.HttpServerRequest
      const contentLength = request.headers["content-length"]
      if (contentLength !== undefined && (!/^\d+$/.test(contentLength) || Number(contentLength) > 1_000_000))
        return yield* new HttpApiError.Forbidden({})
      const url = new URL(request.url, "https://placement.invalid")
      const body = request.method === "GET" || request.method === "HEAD"
        ? ""
        : new TextDecoder().decode(yield* request.arrayBuffer.pipe(Effect.mapError(() => new HttpApiError.Forbidden({}))))
      if (PlacementAuthority.verify({
        method: request.method,
        path: url.pathname + url.search,
        body,
        origin: request.headers.origin,
        value: request.headers["x-positronic-placement"],
      })) return
      return yield* new HttpApiError.Forbidden({})
    })
    const formatPlacement = Effect.fn("PositronicHttpApi.formatPlacement")(function* (sessionID: string) {
      const state = yield* sessionV2.placement(SessionV2.ID.make(sessionID))
      if (!state) {
        const session = yield* sessionV2.get(SessionV2.ID.make(sessionID))
        return {
          selection: "global" as const,
          revision: 0,
          projectID: session.projectID,
          directory: session.location.directory,
          ...(session.subpath ? { subpath: session.subpath } : {}),
          availability: "available" as const,
        }
      }
      if (state.selection === "global") {
        return {
          selection: state.selection,
          revision: state.revision,
          projectID: state.projectID,
          directory: state.location.directory,
          ...(state.subpath ? { subpath: state.subpath } : {}),
          availability: "available" as const,
        }
      }
      const available = yield* projects.owner(state.projectKey ?? "").pipe(
        Effect.as("available" as const),
        Effect.catch(() => Effect.succeed("unavailable" as const)),
      )
      return {
        selection: state.selection,
        ...(state.projectKey ? { projectKey: state.projectKey } : {}),
        revision: state.revision,
        projectID: state.projectID,
        directory: state.location.directory,
        ...(state.subpath ? { subpath: state.subpath } : {}),
        availability: available,
      }
    })
    const sessionProject = Effect.fn("PositronicHttpApi.sessionProject")(function* (ctx: { params: { sessionID: string } }) {
      yield* requirePlacementOperator()
      return yield* formatPlacement(ctx.params.sessionID).pipe(Effect.mapError(asNotFoundOrInternal))
    })
    const transitionSessionProject = Effect.fn("PositronicHttpApi.transitionSessionProject")(function* (ctx: {
      params: { sessionID: string }
      payload: { requestID: string; expectedRevision: number; selection: { kind: "global" } | { kind: "project"; keyOrName: string } }
    }) {
      yield* requirePlacementOperator()
      const target = ctx.payload.selection.kind === "global"
        ? {
            selection: "global" as const,
            projectID: ProjectV2.ID.global,
            location: Location.Ref.make({ directory: AbsolutePath.make(Paths.resolvePositronicPaths().home) }),
          }
        : yield* projects.owner(ctx.payload.selection.keyOrName).pipe(
            Effect.flatMap((owner) =>
              upstreamProjects.resolve(AbsolutePath.make(owner.projectRoot)).pipe(
                Effect.map((resolved) => ({
                  selection: "project" as const,
                  projectKey: owner.projectKey,
                  projectID: resolved.id,
                  location: Location.Ref.make({ directory: resolved.directory }),
                })),
              ),
            ),
            Effect.mapError(asNotFoundOrInternal),
          )
      const state = yield* sessionV2.transitionPlacement({
        sessionID: SessionV2.ID.make(ctx.params.sessionID),
        requestID: ctx.payload.requestID,
        expectedRevision: ctx.payload.expectedRevision,
        target,
      }).pipe(Effect.mapError((cause) => {
        if (cause instanceof SessionV2.NotFoundError) return new HttpApiError.NotFound({})
        if (cause instanceof SessionV2.PlacementBusyError || cause instanceof SessionV2.PlacementConflictError)
          return new HttpApiError.Conflict({})
        return asInternal(cause)
      }))
      const formatted = yield* formatPlacement(ctx.params.sessionID).pipe(Effect.mapError(asInternal))
      const journalResult = yield* SessionPlacementJournal.record({
        sessionID: ctx.params.sessionID,
        requestID: ctx.payload.requestID,
        revision: state.revision,
        selection: state.selection,
        ...(state.projectKey ? { projectKey: state.projectKey } : {}),
        journal,
        policy,
      })
      return { receipt: { requestID: ctx.payload.requestID, revision: state.revision }, state: formatted, journal: journalResult }
    })
    const sessionProjectRequest = Effect.fn("PositronicHttpApi.sessionProjectRequest")(function* (ctx: {
      params: { sessionID: string; requestID: string }
    }) {
      yield* requirePlacementOperator()
      const receipt = yield* sessionV2.placementReceipt({
        sessionID: SessionV2.ID.make(ctx.params.sessionID),
        requestID: ctx.params.requestID,
      }).pipe(Effect.mapError(asNotFoundOrInternal))
      if (!receipt) return yield* new HttpApiError.NotFound({})
      const state = yield* formatPlacement(ctx.params.sessionID).pipe(Effect.mapError(asInternal))
      const journalResult = yield* SessionPlacementJournal.record({
        sessionID: ctx.params.sessionID,
        requestID: receipt.requestID,
        revision: receipt.revision,
        selection: receipt.state.selection,
        ...(receipt.state.projectKey ? { projectKey: receipt.state.projectKey } : {}),
        journal,
        policy,
      })
      return { receipt: { requestID: receipt.requestID, revision: receipt.revision }, state, journal: journalResult }
    })
    const placementInstance = Effect.fn("PositronicHttpApi.placementInstance")(function* () {
      if (!PlacementAuthority.enabled()) return yield* new HttpApiError.Forbidden({})
      return { instance: PlacementAuthority.instanceID() }
    })

    const openProject = Effect.fn("PositronicHttpApi.openProject")(function* (ctx: { params: { keyOrName: string } }) {
      yield* projects.restore()
      return yield* projects.open(ctx.params.keyOrName).pipe(Effect.mapError(asInternal))
    })

    const closeProject = Effect.fn("PositronicHttpApi.closeProject")(function* (ctx: {
      params: { keyOrName: string }
    }) {
      yield* projects.restore()
      return { closed: yield* projects.close(ctx.params.keyOrName).pipe(Effect.mapError(asInternal)) }
    })

    const deleteProject = Effect.fn("PositronicHttpApi.deleteProject")(function* (ctx: {
      params: { keyOrName: string }
    }) {
      yield* projects.restore()
      return yield* projects.delete(ctx.params.keyOrName).pipe(Effect.mapError(asDeleteError))
    })

    const cloneProject = Effect.fn("PositronicHttpApi.cloneProject")(function* (ctx: {
      payload: Projects.Clone.CloneInput
    }) {
      yield* projects.restore()
      return yield* projects.clone(ctx.payload).pipe(Effect.mapError(asCloneError))
    })

    const cloneProjectAnalyze = Effect.fn("PositronicHttpApi.cloneProjectAnalyze")(function* (ctx: {
      payload: { projectRoot: string }
    }) {
      return yield* projects.analyzeClone(ctx.payload).pipe(Effect.mapError(asCloneAnalyzeError))
    })

    const projectTree = Effect.fn("PositronicHttpApi.projectTree")(function* (ctx: {
      params: { keyOrName: string }
      query: { depth?: number; includeHidden?: "true" | "false"; includeIgnored?: "true" | "false" }
    }) {
      yield* projects.restore()
      return yield* projects
        .tree(ctx.params.keyOrName, {
          depth: ctx.query.depth,
          includeHidden: ctx.query.includeHidden === "true",
          includeIgnored: ctx.query.includeIgnored === "true",
        })
        .pipe(Effect.mapError(asInternal))
    })

    const projectCapabilities = Effect.fn("PositronicHttpApi.projectCapabilities")(function* (ctx: {
      params: { keyOrName: string }
    }) {
      yield* projects.restore()
      const project = yield* projects.info(ctx.params.keyOrName).pipe(Effect.mapError(asNotFoundOrInternal))
      const result = yield* runtimeAccess.capabilities(
        { sessionID: "", directory: project.projectRoot, rules: [] },
        true,
        project.name,
      ).pipe(Effect.mapError(asInternal))
      const vcs =
        result.vcs.state === "available"
          ? {
              state: result.vcs.state,
              observedAt: result.vcs.observedAt,
              repositories: result.vcs.grants.repositories.map((repository) => ({
                repository: repository.repository,
                refs: repository.refs,
                truncated: repository.truncated,
              })),
              projectDiagnostics: (result.vcs.grants.projectDiagnostics ?? [])
                .filter((diagnostic) => diagnostic.project === project.name)
                .map(({ project: _project, ...diagnostic }) => diagnostic),
              truncated: result.vcs.grants.truncated,
            }
          : {
              state: result.vcs.state,
              observedAt: result.vcs.observedAt,
              code: result.vcs.code,
              repositories: [],
              projectDiagnostics: [],
              truncated: false,
            }
      const images =
        result.images.state === "available"
          ? {
              state: result.images.state,
              observedAt: result.images.observedAt,
              recipes: result.images.grants.recipes.map((recipe) => ({
                recipe: recipe.recipe,
                ...(recipe.serverId ? { serverId: recipe.serverId } : {}),
                ...(recipe.association ? { association: recipe.association } : {}),
                buildAvailable: recipe.buildAvailable !== false,
                ...(recipe.buildIssue ? { buildIssue: recipe.buildIssue } : {}),
                scanGate: recipe.scanGate,
                build: recipe.managedSubmit,
                scan: recipe.scan,
                authorize: recipe.authorize,
                remove: recipe.managedRemove,
              })),
              truncated: result.images.grants.truncated,
            }
          : {
              state: result.images.state,
              observedAt: result.images.observedAt,
              code: result.images.code,
              recipes: [],
              truncated: false,
            }
      return {
        project: {
          name: project.name,
          projectKey: project.projectKey,
          registered: result.selectedProject?.registered ?? false,
        },
        observedAt: new Date().toISOString(),
        vcs,
        images,
        sessionAuthorization: "rechecked-at-tool-call" as const,
      }
    })

    const readProjectFile = Effect.fn("PositronicHttpApi.readProjectFile")(function* (ctx: {
      params: { keyOrName: string }
      query: { path: string }
    }) {
      yield* projects.restore()
      return yield* projects.readFile(ctx.params.keyOrName, ctx.query.path).pipe(Effect.mapError(asNotFoundOrInternal))
    })

    const writeProjectFile = Effect.fn("PositronicHttpApi.writeProjectFile")(function* (ctx: {
      params: { keyOrName: string }
      payload: { path: string; content: string; expectedMtime: number }
    }) {
      yield* projects.restore()
      return yield* projects
        .writeFile(ctx.params.keyOrName, {
          relpath: ctx.payload.path,
          content: ctx.payload.content,
          expectedMtime: ctx.payload.expectedMtime,
        })
        .pipe(Effect.mapError(asConflictOrInternal))
    })

    const updateProjectMetadata = Effect.fn("PositronicHttpApi.updateProjectMetadata")(function* (ctx: {
      params: { keyOrName: string }
      payload: { metadata: Projects.Capsule.ProjectMetadata; expectedMtime: number }
    }) {
      yield* projects.restore()
      return yield* projects
        .updateMetadata(ctx.params.keyOrName, ctx.payload)
        .pipe(Effect.mapError(asConflictOrInternal))
    })

    const globalContext = Effect.fn("PositronicHttpApi.globalContext")(function* () {
      const payload = yield* globalAgent
        .context({ journal: JournalContext.provider(journalAccess, { invoker: "operator" }) })
        .pipe(Effect.mapError(asInternal))
      return { payload }
    })

    const identity = Effect.fn("PositronicHttpApi.identity")(function* () {
      return yield* globalAgent.identity().pipe(Effect.mapError(asInternal))
    })

    const harness = makeHarnessHandlers(globalAgent)

    const journalEntries = Effect.fn("PositronicHttpApi.journalEntries")(function* (ctx: {
      params: { keyOrName: string }
    }) {
      const composite =
        process.env.POSITRONIC_JOURNAL_OKF === "1"
          ? legacyComposite(journalAccess, ctx.params.keyOrName)
          : Effect.fail(Journal.Note.fail("disabled", "journal-disabled"))
      return yield* composite.pipe(
        Effect.mapError(asJournalError),
        Effect.flatMap((result) =>
          Effect.gen(function* () {
            const target =
              ctx.params.keyOrName === "global"
                ? undefined
                : yield* projects
                    .info(ctx.params.keyOrName)
                    .pipe(
                      Effect.mapError(() =>
                        asJournalError(new Journal.Note.Error({ reason: "io", code: "registry-unavailable" })),
                      ),
                    )
            const home = Paths.resolvePositronicPaths().home
            return legacyEnvelope(result, {
              schemaVersion: 1,
              projectKey: target?.projectKey ?? "global",
              journalPointer: Journal.Paths.bundlePath(home, target?.projectKey ?? "global"),
              projectPath: target?.projectRoot ?? home,
              displayName: target?.displayName ?? "Global",
            })
          }),
        ),
      )
    })

    const journalReconcile = Effect.fn("PositronicHttpApi.journalReconcile")(function* (ctx: {
      params: { keyOrName: string }
      payload: {
        sourceHash: string
        inventoryReportPath: string
        reviewedAt: string
        inventoryScan: {
          target: { home: string; relativePath?: string }
          entries: ReadonlyArray<{
            position: number
            sourceHash: string
            document: string
            documentHash: string
            noteId: string
          }>
          sourceHash: string
          format: "v1-markdown-marker" | "v1-heading" | "v1-frontmatter"
          scannedAt: string
        }
        dryRun: boolean
      }
    }) {
      const result = yield* journalHttp.reconcile({ params: ctx.params, payload: ctx.payload })
      return {
        sourceHash: result.sourceHash,
        dryRun: result.dryRun,
        reviewedAt: result.reviewedAt,
        published: result.published,
        skipped: result.skipped,
        rejected: result.rejected,
        projections: result.projections.map((item) => {
          const base = {
            noteId: item.noteId,
            operationId: item.operationId,
            documentRevision: item.documentRevision,
            destination: item.destination,
            requestKey: item.requestKey,
          }
          if ("reason" in item && typeof item.reason === "string") return { ...base, action: item.action, reason: item.reason }
          return { ...base, action: item.action }
        }),
      }
    })

    const formatGoal = (
      current: Goal.Schema.Goal,
    ): {
      schemaVersion: 1
      id: string
      sessionID: string
      projectKey: string
      projectPath: string
      displayName: string
      objective: string
      status: Goal.Schema.GoalStatus
      createdAt: number
      updatedAt: number
      progress: { turns: number; tokens: number; noProgressTurns: number }
      limits: {
        maxTurns: number
        maxDurationSeconds: number
        maxTokens: number
        maxNoProgressTurns: number
        minProgressTokens: number
      }
      reason?: string
      revision: number
      continuation: "off" | "on"
      review?: { state: string; decision?: string; reason?: string }
    } => ({
      schemaVersion: 1 as const,
      id: current.id,
      sessionID: current.sessionID,
      projectKey: current.projectKey,
      projectPath: current.projectPath,
      displayName: current.displayName,
      objective: current.objective,
      status: current.status,
      createdAt: current.createdAt,
      updatedAt: current.updatedAt,
      progress: {
        turns: current.progress.turns,
        tokens: current.progress.tokens,
        noProgressTurns: current.progress.noProgressTurns,
      },
      limits: {
        maxTurns: current.limits.maxTurns,
        maxDurationSeconds: current.limits.maxDurationSeconds,
        maxTokens: current.limits.maxTokens,
        maxNoProgressTurns: current.limits.maxNoProgressTurns,
        minProgressTokens: current.limits.minProgressTokens,
      },
      ...(current.reason !== undefined ? { reason: current.reason } : {}),
      ...(current.evidence !== undefined ? { evidence: current.evidence } : {}),
      revision: current.revision ?? 1,
      continuation: current.continuation ?? "off",
      ...(current.review
        ? {
            review: {
              state: current.review.state,
              ...(current.review.decision !== undefined ? { decision: current.review.decision } : {}),
              ...(current.review.reason !== undefined ? { reason: current.review.reason } : {}),
            },
          }
        : {}),
    })

    const goalStatus = Effect.fn("PositronicHttpApi.goalStatus")(function* (ctx: { params: { sessionID: string } }) {
      // A missing goal is a normal state for read (200 with goal: undefined),
      // not an error. The mapper is only consulted for actual failures, so
      // catch the missing case and surface everything else.
      const current = yield* goal.read(ctx.params.sessionID).pipe(
        Effect.catch((cause) => {
          if (isGoalError(cause) && (cause as { reason?: string }).reason === "missing") {
            return Effect.succeed(undefined as Goal.Schema.Goal | undefined)
          }
          return Effect.fail(
            asGoalReadOrClearError(cause) as HttpApiError.BadRequest | HttpApiError.InternalServerError,
          )
        }),
      )
      if (!current) return { goal: undefined }
      return { goal: formatGoal(current) }
    })

    /**
     * The location of one session, V2 or legacy. A session that does not
     * exist has no location, and an action scoped to a session needs one.
     */
    const sessionLocation = Effect.fn("PositronicHttpApi.sessionLocation")(function* (sessionID: string) {
      const id = SessionV2.ID.make(sessionID)
      const v2 = yield* sessionV2.get(id).pipe(
        Effect.catchTag("Session.NotFoundError", () => Effect.succeed(undefined)),
      )
      if (v2) return { sessionID: id, location: v2.location }
      const legacy = yield* sessions.get(SessionID.make(sessionID)).pipe(
        Effect.catchTag("NotFoundError", () => Effect.succeed(undefined)),
      )
      if (!legacy) return undefined
      return { sessionID: id, location: Location.Ref.make({ directory: AbsolutePath.make(legacy.directory) }) }
    })

    /**
     * The activity of one session: the inputs it still owes, the inputs it
     * already settled, the delegations it owns and the shell jobs it owns.
     *
     * Every list is bounded, every list is scoped to the session, and the
     * delegations and the shell jobs are filtered by the Location of the
     * session. The read never promotes, disposes, wakes or spawns.
     */
    const sessionActivity = Effect.fn("PositronicHttpApi.sessionActivity")(function* (ctx: {
      params: { sessionID: string }
      query: { limit?: number }
    }) {
      const limit = ctx.query.limit ?? ACTIVITY_DEFAULT_LIMIT
      const sessionID = SessionV2.ID.make(ctx.params.sessionID)
      const scope = yield* sessionLocation(ctx.params.sessionID)
      if (!scope) return yield* new HttpApiError.NotFound({})
      const location = scope.location
      const { db } = yield* Database.Service
      const [pending, settled, pendingTotal, settledTotal] = yield* Effect.all(
        [
          SessionInput.listPending(db, sessionID, limit),
          SessionInput.listSettled(db, sessionID, limit),
          SessionInput.countPending(db, sessionID),
          SessionInput.countSettled(db, sessionID),
        ],
        { concurrency: "unbounded" },
      )
      const delegation = yield* SessionDelegation.Service
      const delegations = yield* delegation.list({ parentID: sessionID, location })
      const receipts = yield* ShellJobReceipt.list(ShellJobReceipt.directory(), Date.now())
      const owned = receipts.filter(
        (receipt) =>
          receipt.owner.type === "session" &&
          receipt.owner.sessionID === ctx.params.sessionID &&
          resolve(receipt.location) === resolve(location.directory),
      )
      return {
        sessionID: ctx.params.sessionID,
        location: location.directory,
        inbox: {
          pending: pending.map(inputView),
          pendingTotal,
          settled: settled.map(inputView),
          settledTotal,
        },
        delegations: delegations.slice(0, limit).map(delegationView),
        delegationsTotal: delegations.length,
        processes: owned.slice(0, limit).map(processView),
        processesTotal: owned.length,
      }
    })

    /**
     * Cancel one delegation owned by the session.
     *
     * The delegation is authorized by the parent link and by the Location of
     * the session, so a delegation of another session or of another Location
     * is not reachable. The answer carries the state read back by the
     * original identity: a cancel that the child did not honour is reported
     * as requested, never as done.
     */
    const cancelSessionDelegation = Effect.fn("PositronicHttpApi.cancelSessionDelegation")(function* (ctx: {
      params: { sessionID: string; delegationID: string }
    }) {
      const scope = yield* sessionLocation(ctx.params.sessionID)
      if (!scope) return yield* new HttpApiError.NotFound({})
      const delegation = yield* SessionDelegation.Service
      const identity = {
        id: ctx.params.delegationID,
        parentID: scope.sessionID,
        location: scope.location,
      }
      const cancelled = yield* delegation.cancel(identity).pipe(Effect.result)
      if (cancelled._tag === "Failure" && cancelled.failure._tag !== "SessionDelegation.NotFoundError")
        return yield* new HttpApiError.InternalServerError({})
      const confirmed = yield* delegation
        .status(identity)
        .pipe(Effect.catchTag("SessionDelegation.NotFoundError", () => Effect.succeed(undefined)))
      if (!confirmed) return yield* new HttpApiError.NotFound({})
      return {
        delegation: delegationView(confirmed),
        confirmed: delegationCancelled(confirmed.receipt),
        detail: delegationOutcome(confirmed.receipt),
      }
    })

    /**
     * Cancel one shell job owned by the session.
     *
     * The job is authorized by its owner and by the Location of the session,
     * with the same rule the read uses. The supervisor that launched the
     * process stops it, and the answer carries the state read back from the
     * receipt, so a lost answer still shows the confirmed outcome.
     */
    const cancelSessionProcess = Effect.fn("PositronicHttpApi.cancelSessionProcess")(function* (ctx: {
      params: { sessionID: string; jobID: string }
    }) {
      const scope = yield* sessionLocation(ctx.params.sessionID)
      if (!scope) return yield* new HttpApiError.NotFound({})
      const directory = ShellJobReceipt.directory()
      const receipt = yield* ShellJobReceipt.get(directory, ctx.params.jobID, Date.now())
      if (!receipt) return yield* new HttpApiError.NotFound({})
      if (receipt.owner.type !== "session" || receipt.owner.sessionID !== ctx.params.sessionID)
        return yield* new HttpApiError.NotFound({})
      if (resolve(receipt.location) !== resolve(scope.location.directory)) return yield* new HttpApiError.NotFound({})
      const supervisor = yield* ShellSupervisor.Service
      yield* ShellJobQuery.cancel(directory, ctx.params.jobID, ctx.params.sessionID, receipt.location, supervisor.cancel).pipe(
        Effect.mapError(() => new HttpApiError.NotFound({})),
      )
      const after = yield* ShellJobReceipt.get(directory, ctx.params.jobID, Date.now())
      const state = after ?? receipt
      return {
        process: processView(state),
        confirmed: processConfirmed(state),
        detail: processOutcome(state),
      }
    })

    const goalPause = Effect.fn("PositronicHttpApi.goalPause")(function* (ctx: {
      params: { sessionID: string }
      payload: { reason?: string }
    }) {
      const updated = yield* goal
        .pause(ctx.params.sessionID, ctx.payload.reason)
        .pipe(Effect.mapError(asGoalMutationError))
      return { goal: formatGoal(updated) }
    })

    const goalResume = Effect.fn("PositronicHttpApi.goalResume")(function* (ctx: { params: { sessionID: string } }) {
      const updated = yield* goal.resume(ctx.params.sessionID).pipe(Effect.mapError(asGoalMutationError))
      return { goal: formatGoal(updated) }
    })

    const goalComplete = Effect.fn("PositronicHttpApi.goalComplete")(function* (ctx: {
      params: { sessionID: string }
      payload: { evidence: Goal.Schema.GoalEvidence }
    }) {
      const updated = yield* goal
        .complete(ctx.params.sessionID, ctx.payload.evidence)
        .pipe(Effect.mapError(asGoalMutationError))
      return { goal: formatGoal(updated) }
    })

    const goalBlock = Effect.fn("PositronicHttpApi.goalBlock")(function* (ctx: {
      params: { sessionID: string }
      payload: { reason: string }
    }) {
      const updated = yield* goal
        .block(ctx.params.sessionID, ctx.payload.reason)
        .pipe(Effect.mapError(asGoalMutationError))
      return { goal: formatGoal(updated) }
    })

    const clearGoal = Effect.fn("PositronicHttpApi.clearGoal")(function* (ctx: { params: { sessionID: string } }) {
      const cleared = yield* goal.clear(ctx.params.sessionID).pipe(Effect.mapError(asGoalReadOrClearError))
      return { cleared }
    })

    const createGoal = Effect.fn("PositronicHttpApi.createGoal")(function* (ctx: {
      params: { sessionID: string }
      payload: { projectKeyOrName?: string; objective: string; continuation?: "off" | "on" }
    }) {
      const created = yield* goal
        .create({
          sessionID: ctx.params.sessionID,
          ...(ctx.payload.projectKeyOrName !== undefined ? { projectKeyOrName: ctx.payload.projectKeyOrName } : {}),
          objective: ctx.payload.objective,
          ...(ctx.payload.continuation !== undefined ? { continuation: ctx.payload.continuation } : {}),
        })
        .pipe(Effect.mapError(asGoalCreateError))
      return { goal: formatGoal(created) }
    })

    const editGoal = Effect.fn("PositronicHttpApi.editGoal")(function* (ctx: {
      params: { sessionID: string }
      payload: { objective: string; continuation?: "off" | "on" }
    }) {
      const updated = yield* goal
        .edit(ctx.params.sessionID, ctx.payload.objective, undefined, ctx.payload.continuation)
        .pipe(Effect.mapError(asGoalMutationError))
      return { goal: formatGoal(updated) }
    })

    const updateGoalLimits = Effect.fn("PositronicHttpApi.updateGoalLimits")(function* (ctx: {
      params: { sessionID: string }
      payload: Goal.Schema.GoalLimitsUpdate
    }) {
      const updated = yield* goal
        .updateLimits(ctx.params.sessionID, ctx.payload)
        .pipe(Effect.mapError(asGoalMutationError))
      return { goal: formatGoal(updated) }
    })

    const listSchedules = Effect.fn("PositronicHttpApi.listSchedules")(function* () {
      const all = yield* schedule.list().pipe(Effect.mapError(asScheduleError))
      return {
        schedules: all.map((item) => ({
          schedule: {
            id: item.schedule.id,
            name: item.schedule.name,
            enabled: item.schedule.enabled,
            kind: item.schedule.kind,
            trigger: item.schedule.trigger,
            prompt: item.schedule.prompt,
            ...(item.schedule.action !== undefined ? { action: item.schedule.action } : {}),
            ...(item.schedule.command !== undefined ? { command: item.schedule.command } : {}),
            ...(item.schedule.shell !== undefined ? { shell: item.schedule.shell } : {}),
            ...(item.schedule.location !== undefined ? { location: item.schedule.location } : {}),
            ...(item.schedule.directory !== undefined ? { directory: item.schedule.directory } : {}),
            ...(item.schedule.deadlineMs !== undefined ? { deadlineMs: item.schedule.deadlineMs } : {}),
            ...(item.schedule.directoryIdentity !== undefined ? { directoryIdentity: item.schedule.directoryIdentity } : {}),
            ...(item.schedule.cron !== undefined ? { cron: item.schedule.cron } : {}),
            ...(item.schedule.intervalMs !== undefined ? { intervalMs: item.schedule.intervalMs } : {}),
            ...(item.schedule.runAt !== undefined ? { runAt: item.schedule.runAt } : {}),
            ...(item.schedule.projectKey !== undefined ? { projectKey: item.schedule.projectKey } : {}),
            ...(item.schedule.projectPath !== undefined ? { projectPath: item.schedule.projectPath } : {}),
            ...(item.schedule.sessionID !== undefined ? { sessionID: item.schedule.sessionID } : {}),
            ...(item.schedule.target !== undefined ? { target: item.schedule.target } : {}),
            ...(item.schedule.skill !== undefined ? { skill: item.schedule.skill } : {}),
            ...(item.schedule.grants !== undefined ? { grants: item.schedule.grants } : {}),
          },
          ...(item.nextRunAt !== undefined ? { nextRunAt: item.nextRunAt } : {}),
        })),
      }
    })

    const listScheduleSessions = Effect.fn("PositronicHttpApi.listScheduleSessions")(function* (ctx: { query: { projectKey: string } }) {
      const owner = yield* projects.owner(ctx.query.projectKey).pipe(Effect.mapError(() => new HttpApiError.NotFound({})))
      const canonicalProject = yield* Effect.tryPromise({
        try: () => realpath(owner.projectRoot),
        catch: () => new HttpApiError.Conflict({}),
      })
      const project = yield* upstreamProjects.resolve(AbsolutePath.make(canonicalProject))
      const candidates = yield* sessionV2.list({ project: project.id })
      const sessions = yield* Effect.forEach(candidates, (session) =>
        V2Target.resolveV2Target({
          sessionID: session.id,
          projectKey: owner.projectKey,
          projectPath: canonicalProject,
        }, sessionV2, projects, upstreamProjects).pipe(
          Effect.map((target) => ({
            id: target.sessionID,
            title: session.title,
            projectKey: target.projectKey,
            projectPath: target.projectPath,
            directory: target.sessionDirectory,
            updatedAt: DateTime.toEpochMillis(session.time.updated),
          })),
          Effect.catch(() => Effect.succeed(undefined)),
        ),
      )
      return { sessions: sessions.filter((session): session is NonNullable<typeof session> => session !== undefined) }
    })

    const resolveScheduleTarget = (target: Schedule.Schema.ScheduleTarget) => {
      if (target.generation !== "v2") return Effect.void
      return V2Target.resolveV2Target(target, sessionV2, projects, upstreamProjects).pipe(
        Effect.asVoid,
        Effect.mapError((cause) => cause === "session-unavailable" ? new HttpApiError.NotFound({}) :
          cause === "project-path-stale" || cause === "placement-unsupported" ? new HttpApiError.Conflict({}) : new HttpApiError.BadRequest({})),
      )
    }

    const createSchedule = Effect.fn("PositronicHttpApi.createSchedule")(function* (ctx: {
      payload: Schedule.Schema.CreateInput
    }) {
      const input = ctx.payload
      if (input.target?.generation === "v2") yield* resolveScheduleTarget(input.target)
      if (input.sessionID) {
        const sessionID = yield* Effect.try({
          try: () => SessionID.make(input.sessionID!),
          catch: () => new HttpApiError.BadRequest({}),
        })
        const session = yield* sessions.get(sessionID).pipe(Effect.mapError(() => new HttpApiError.BadRequest({})))
        const instance = yield* InstanceState.context
        if (resolve(session.directory) !== resolve(instance.directory)) return yield* new HttpApiError.BadRequest({})
      }
      const projectKey = input.projectKey
        ? yield* projects.info(input.projectKey).pipe(Effect.mapError(() => new HttpApiError.BadRequest({})))
        : undefined
      const projectPath = input.projectPath
        ? yield* projects.info(input.projectPath).pipe(Effect.mapError(() => new HttpApiError.BadRequest({})))
        : undefined
      if (projectKey && projectPath && projectKey.projectKey !== projectPath.projectKey) {
        return yield* new HttpApiError.BadRequest({})
      }
      const project = projectKey ?? projectPath
      return yield* schedule
        .create({
          ...input,
          ...(project ? { projectKey: project.projectKey, projectPath: project.projectRoot } : {}),
        })
        .pipe(Effect.mapError(asScheduleError))
    })
    const getSchedule = Effect.fn("PositronicHttpApi.getSchedule")(function* (ctx: { params: { name: string } }) {
      return yield* schedule.get(ctx.params.name).pipe(Effect.mapError(asScheduleError))
    })
    const updateSchedulePrompt = Effect.fn("PositronicHttpApi.updateSchedulePrompt")(function* (ctx: {
      params: { name: string }
      payload: { prompt: string; expected: Schedule.Schema.Schedule; confirmAuthorizationInvalidation?: boolean }
    }) {
      if (ctx.payload.expected.name !== ctx.params.name) return yield* new HttpApiError.BadRequest({})
      return yield* schedule
        .updatePrompt(
          ctx.params.name,
          ctx.payload.prompt,
          ctx.payload.expected,
          ctx.payload.confirmAuthorizationInvalidation,
        )
        .pipe(Effect.mapError(asScheduleError))
    })
    const updateScheduleTarget = Effect.fn("PositronicHttpApi.updateScheduleTarget")(function* (ctx: {
      params: { name: string }
      payload: { target?: Schedule.Schema.ScheduleTarget; expected: Schedule.Schema.Schedule }
    }) {
      if (ctx.payload.expected.name !== ctx.params.name) return yield* new HttpApiError.BadRequest({})
      if (ctx.payload.target?.generation === "v2") yield* resolveScheduleTarget(ctx.payload.target)
      return yield* schedule.updateTarget(ctx.params.name, ctx.payload.target, ctx.payload.expected).pipe(Effect.mapError(asScheduleError))
    })
    const updateScheduleAuthorization = Effect.fn("PositronicHttpApi.updateScheduleAuthorization")(function* (ctx: {
      params: { name: string }
      payload: { grants: readonly { permission: string; pattern: string }[]; expected: Schedule.Schema.Schedule }
    }) {
      if (ctx.payload.expected.name !== ctx.params.name) return yield* new HttpApiError.BadRequest({})
      return yield* schedule
        .setGrants(ctx.params.name, ctx.payload.grants, ctx.payload.expected)
        .pipe(Effect.mapError(asScheduleError))
    })
    const pauseSchedule = Effect.fn("PositronicHttpApi.pauseSchedule")(function* (ctx: { params: { name: string } }) {
      return yield* schedule.pause(ctx.params.name).pipe(Effect.mapError(asScheduleError))
    })
    const resumeSchedule = Effect.fn("PositronicHttpApi.resumeSchedule")(function* (ctx: { params: { name: string } }) {
      return yield* schedule.resume(ctx.params.name).pipe(Effect.mapError(asScheduleError))
    })
    const deleteSchedule = Effect.fn("PositronicHttpApi.deleteSchedule")(function* (ctx: { params: { name: string } }) {
      return {
        name: ctx.params.name,
        deleted: yield* schedule.delete(ctx.params.name).pipe(Effect.mapError(asScheduleError)),
      }
    })
    const scheduleHistory = Effect.fn("PositronicHttpApi.scheduleHistory")(function* (ctx: {
      params: { name: string }
      query: { limit?: number }
    }) {
      const item = yield* schedule.get(ctx.params.name).pipe(Effect.mapError(asScheduleError))
      const [runs, total] = yield* Effect.all(
        [schedule.history(item.schedule.id, ctx.query.limit ?? 50), schedule.countRuns(item.schedule.id)],
        { concurrency: "unbounded" },
      ).pipe(Effect.mapError(asScheduleError))
      return {
        runs,
        // The read is bounded. The total says how many occurrences the bound
        // left out, so the consumer does not present a cut list as the whole
        // history.
        total,
      }
    })
    const cancelScheduleRun = Effect.fn("PositronicHttpApi.cancelScheduleRun")(function* (ctx: {
      params: { name: string; runID: string }
    }) {
      const item = yield* schedule.get(ctx.params.name).pipe(Effect.mapError(asScheduleError))
      const runs = yield* schedule.history(item.schedule.id).pipe(Effect.mapError(asScheduleError))
      const recorded = runs.find((run) => run.id === ctx.params.runID)
      if (!recorded) return yield* new HttpApiError.NotFound({})
      const { cancelFixedShell } = yield* Effect.promise(() => import("@/schedule/runtime"))
      const outcome = yield* cancelFixedShell(ctx.params.runID)
      if (outcome.detail === "shell run not found" && recorded.receipt?.childSessionID && recorded.receipt.parentSessionID) {
        // The occurrence opened a child session. The cancel reaches the
        // delegation and the answer states what was read back by the original
        // identity, so a lost answer still shows the confirmed outcome.
        const delegation = yield* SessionDelegation.Service
        const identity = {
          id: `del_${ctx.params.runID.replaceAll("-", "")}`,
          parentID: SessionV2.ID.make(recorded.receipt.parentSessionID),
          location: Location.Ref.make({ directory: AbsolutePath.make(recorded.receipt.sessionDirectory) }),
        }
        const cancelled = yield* delegation.cancel(identity).pipe(Effect.result)
        if (cancelled._tag === "Failure" && cancelled.failure._tag !== "SessionDelegation.NotFoundError")
          return yield* new HttpApiError.InternalServerError({})
        // The answer states what was read back by the original identity. A
        // cancel that failed, or that the child is still running, is never
        // reported as a cancellation.
        const confirmed = yield* delegation
          .status(identity)
          .pipe(Effect.catchTag("SessionDelegation.NotFoundError", () => Effect.succeed(undefined)))
        if (!confirmed) return yield* new HttpApiError.NotFound({})
        const receipt = confirmed.receipt
        if (!delegationCancelled(receipt))
          return {
            ...outcome,
            scheduleID: item.schedule.id,
            status: "pending" as const,
            detail: delegationOutcome(receipt),
          }
        yield* schedule.cancelV2Run(ctx.params.runID).pipe(Effect.mapError(asScheduleError))
        const after = yield* schedule.history(item.schedule.id).pipe(Effect.mapError(asScheduleError))
        const run = after.find((entry) => entry.id === ctx.params.runID)
        return {
          ...outcome,
          scheduleID: item.schedule.id,
          status: "skipped" as const,
          detail: "delegation cancelled",
          ...(run ? { runID: run.id, reasonCode: run.reasonCode } : {}),
        }
      }
      if (outcome.scheduleID !== item.schedule.id) return yield* new HttpApiError.NotFound({})
      if (outcome.detail === "shell supervisor is not running") return yield* new HttpApiError.Conflict({})
      return outcome
    })
    const retryScheduleRun = Effect.fn("PositronicHttpApi.retryScheduleRun")(function* (ctx: {
      params: { name: string; runID: string }
      payload: { confirmPossibleDuplicate?: boolean }
    }) {
      const item = yield* schedule.get(ctx.params.name).pipe(Effect.mapError(asScheduleError))
      const acknowledgedBy = yield* retryAcknowledgedBy
      const run = yield* schedule
        .retryRun(ctx.params.runID, ctx.payload.confirmPossibleDuplicate, item.schedule.id, acknowledgedBy)
        .pipe(Effect.mapError(asScheduleError))
      yield* Effect.logInfo("schedule blocked run retry requested", {
        scheduleID: item.schedule.id,
        scheduleName: item.schedule.name,
        runID: run.id,
        attempt: run.attempts,
      })
      return { run }
    })

    const heartbeatSet = Effect.fn("PositronicHttpApi.heartbeatSet")(function* (ctx: {
      payload: { everyMs: number; prompt: string }
    }) {
      return yield* heartbeat.set(ctx.payload).pipe(Effect.mapError(asHeartbeatError))
    })
    const heartbeatGet = Effect.fn("PositronicHttpApi.heartbeatGet")(function* () {
      return { heartbeat: (yield* heartbeat.get().pipe(Effect.mapError(asHeartbeatError))) ?? null }
    })
    const heartbeatPause = Effect.fn("PositronicHttpApi.heartbeatPause")(function* () {
      return yield* heartbeat.pause().pipe(Effect.mapError(asHeartbeatError))
    })
    const heartbeatResume = Effect.fn("PositronicHttpApi.heartbeatResume")(function* () {
      return yield* heartbeat.resume().pipe(Effect.mapError(asHeartbeatError))
    })
    const heartbeatClear = Effect.fn("PositronicHttpApi.heartbeatClear")(function* () {
      return { cleared: yield* heartbeat.clear().pipe(Effect.mapError(asHeartbeatError)) }
    })
    const heartbeatHistory = Effect.fn("PositronicHttpApi.heartbeatHistory")(function* (ctx: {
      query: { limit?: number }
    }) {
      return { runs: yield* heartbeat.history({ limit: ctx.query.limit }).pipe(Effect.mapError(asHeartbeatError)) }
    })

    const authorize = Effect.fn("PositronicHttpApi.authorize")(function* (ctx: {
      payload: {
        permission: string
        pattern: string
        projectPath?: string
        workspaceID?: string
        sessionID?: string
        callID?: string
      }
    }) {
      const decision = yield* policy
        .authorize({
          permission: ctx.payload.permission,
          pattern: ctx.payload.pattern,
          ...(ctx.payload.projectPath !== undefined ? { projectPath: ctx.payload.projectPath } : {}),
          ...(ctx.payload.workspaceID !== undefined ? { workspaceID: ctx.payload.workspaceID } : {}),
          ...(ctx.payload.sessionID !== undefined ? { sessionID: ctx.payload.sessionID } : {}),
          ...(ctx.payload.callID !== undefined ? { callID: ctx.payload.callID } : {}),
        })
        .pipe(Effect.mapError(asInternal))
      const response: {
        action: "allow" | "deny" | "ask"
        scope: "global" | "project" | "workspace" | "session" | "schedule" | "inherited"
        trust: "full" | "minimal" | "default"
        matched?: { permission: string; pattern: string; action: "allow" | "deny" | "ask" | "inherit" }
      } = {
        action: decision.action,
        scope: decision.scope,
        trust: decision.trust,
        ...(decision.matched !== undefined ? { matched: decision.matched } : {}),
      }
      return response
    })

    const dreamStatus = Effect.fn("PositronicHttpApi.dreamStatus")(function* () {
      return yield* dreamReview.status(yield* actor).pipe(Effect.mapError(asMemoryError))
    })

    const mcpInstalled = Effect.fn("PositronicHttpApi.mcpInstalled")(function* () {
      const registry = yield* Effect.tryPromise({
        try: () => mcpDocker.managedServers.registry(),
        catch: asMcpReadError,
      })
      const directory = yield* InstanceState.directory
      const observed = yield* mcp.managedObservation()
      const legacy = yield* Effect.tryPromise(() => mcpDocker.managedServers.legacyServers()).pipe(Effect.option)
      const effective = yield* mcpDocker.activeConfigs(directory).pipe(Effect.catch(() => Effect.succeed(undefined)))
      const runtime = Object.fromEntries(registry.servers.map((server) => {
        const id = server.id
        const item = {
          ...(observed[id] ?? { status: "not-started" as const }),
          ...(legacy._tag === "None" ? { warnings: ["legacy-label-check-unavailable"] }
            : legacy.value.includes(id) ? { warnings: ["legacy-label-schema: Percival container is not managed by Positronic"] } : {}),
        }
        if (!observed[id]) return [id, item]
        const expected = effective?.[id]?.refreshKey
        if (expected === undefined) return [id, { ...item, status: "degraded" as const, cause: "observation-unavailable" as const }]
        if (Bun.hash(expected).toString(16) !== item.generation)
          return [id, { ...item, status: "degraded" as const, cause: "generation-mismatch" as const }]
        return [id, item]
      }))
      const currentProjectRoot = yield* Effect.tryPromise({
        try: () => McpDocker.Managed.projectRootForDirectory(directory),
        catch: asMcpReadError,
      })
      const statuses = Object.fromEntries(
        yield* Effect.forEach(
          registry.servers,
          (server) =>
            Effect.tryPromise({
              try: async () => [server.id, await mcpDocker.managedServers.status(server.id, directory)] as const,
              catch: () => new HttpApiError.InternalServerError({}),
            }),
          { concurrency: 4 },
        ),
      )
      const projectStatuses = Object.fromEntries(
        yield* Effect.forEach(
          registry.servers,
          (server) =>
            Effect.tryPromise({
              try: async () =>
                [
                  server.id,
                  Object.fromEntries(
                    await Promise.all(
                      server.allowedProjects.map(
                        async (project) =>
                          [
                            project.projectKey,
                            await mcpDocker.managedServers.status(server.id, project.projectRoot, false),
                          ] as const,
                      ),
                    ),
                  ),
                ] as const,
              catch: () => new HttpApiError.InternalServerError({}),
            }),
          { concurrency: 4 },
        ),
      )
      const retainedProjects = Object.fromEntries(
        yield* Effect.forEach(
          registry.servers,
          (server) =>
            Effect.tryPromise({
              try: async () => [server.id, await mcpDocker.managedServers.retainedProjects(server.id)] as const,
              catch: asMcpReadError,
            }),
          { concurrency: 4 },
        ),
      )
      return {
        servers: registry.servers,
        statuses,
        runtime,
        projectStatuses,
        retainedProjects,
        currentDirectory: directory,
        ...(currentProjectRoot ? { currentProjectRoot } : {}),
      }
    })

    const mcpImages = Effect.fn("PositronicHttpApi.mcpImages")(function* () {
      return yield* Effect.tryPromise({
        try: async () => ({ images: await mcpDocker.managedServers.localImages() }),
        catch: asMcpReadError,
      })
    })

    const mcpManagedInspect = Effect.fn("PositronicHttpApi.mcpManagedInspect")(function* (ctx: {
      payload: { id: string; projectRoot?: string }
    }) {
      return yield* Effect.tryPromise({
        try: async () => {
          const server = await mcpDocker.managedServers.inspect(ctx.payload.id)
          const config =
            server.scope === "local" && !ctx.payload.projectRoot
              ? undefined
              : await mcpDocker.managedServers.config(server.id, ctx.payload.projectRoot)
          return { server, ...(config ? { config: McpDocker.Managed.redactConfig(config) } : {}) }
        },
        catch: asMcpReadError,
      })
    })

    const mcpManagedCommand = Effect.fn("PositronicHttpApi.mcpManagedCommand")(function* (ctx: {
      payload: McpManagedCommand
    }) {
      yield* requireMcpOperator()
      const input = ctx.payload
      if (input.action === "reconnect") return yield* reconcileManagedMcp(input.id)
      const result = yield* Effect.tryPromise({
        try: async () => {
          switch (input.action) {
            case "install":
              return await mcpDocker.managedServers.install(input)
            case "activate":
              return await mcpDocker.managedServers.activate(input.id, input.activated, input.revision)
            case "image":
              return await mcpDocker.managedServers.image(input.id, input.source, input.revision)
            case "metadata":
              return await mcpDocker.managedServers.metadata(input.id, input, input.revision)
            case "save-config":
              return McpDocker.Managed.redactConfig(await mcpDocker.managedServers.saveConfig(
                input.id,
                input.projectRoot,
                {
                  network: input.network,
                  mounts: input.mounts,
                  env: input.env,
                  allowedTools: input.allowedTools,
                  requestPolicy: input.requestPolicy,
                  permissions: input.permissions,
                  resources: input.resources,
                },
                input.revision,
              ))
            case "forget-config": {
              await mcpDocker.managedServers.forgetRetainedConfig(input.id, input.projectRoot, input.revision)
              return { forgotten: true as const }
            }
            case "delete":
              return await mcpDocker.managedServers.delete(input.id, input.revision, input.confirmation)
            case "restore":
              return await mcpDocker.managedServers.restore(input.backup)
            case "recover-transition":
              return await mcpDocker.managedServers.recoverTransition(
                input.id,
                input.backup,
                input.revision,
                input.confirmation,
              )
            case "discover": {
              if ((input.network === undefined) !== (input.mounts === undefined))
                throw new McpSchema.McpDockerError({
                  reason: "invalid-profile",
                  message: "network and mounts must be provided together",
                })
              const command = await mcpDocker.managedServers
                .discoveryCommand(
                  input.id,
                  input.projectRoot,
                  input.network === undefined ? undefined : { network: input.network, mounts: input.mounts! },
                )
                .catch((cause) => {
                  if (cause instanceof McpSchema.McpDockerError) return cause
                  throw cause
                })
              if (command instanceof McpSchema.McpDockerError) return { tools: [], error: command.message }
              return await discoverManagedTools(command, mcpDocker.managedServers)
            }
            case "browse-path":
              return await mcpDocker.managedServers.browsePath(input.directory)
          }
        },
        catch: asMcpManagedError,
      })
      if (input.action === "activate" || input.action === "image" || input.action === "save-config" || input.action === "delete" || input.action === "recover-transition")
        yield* reconcileManagedMcp(input.id)
      if (input.action === "restore" && "id" in result) yield* reconcileManagedMcp(result.id)
      return result
    })

    const resolveTransitionProjects = (keys: readonly string[]) =>
      Effect.gen(function* () {
        yield* projects.restore()
        return yield* Effect.forEach(keys, (key) =>
          projects.info(key).pipe(
            Effect.map((project) => ({ projectKey: project.projectKey, projectRoot: project.projectRoot })),
            Effect.mapError(asMcpManagedError),
          ),
        )
      })

    const previewMcpTransition = (kind: "scope" | "projects", ctx: { payload: McpTransitionChoices }) =>
      Effect.gen(function* () {
        yield* requireMcpOperator()
        const input = ctx.payload
        const server = yield* Effect.tryPromise({
          try: () => mcpDocker.managedServers.inspect(input.id),
          catch: asMcpManagedError,
        })
        if (kind === "scope" && server.scope === input.targetScope) return yield* new HttpApiError.BadRequest({})
        if (kind === "projects" && (server.scope !== "local" || input.targetScope !== "local"))
          return yield* new HttpApiError.BadRequest({})
        const { projectKeys, ...proposal } = input
        const selected = yield* resolveTransitionProjects(projectKeys)
        return yield* Effect.tryPromise({
          try: async () => McpDocker.Managed.redactTransitionPreview(await mcpDocker.managedServers.previewTransition({
              ...proposal,
              projects: [...selected],
              mountDecisions: proposal.mountDecisions ? { ...proposal.mountDecisions } : undefined,
            })),
          catch: asMcpManagedError,
        })
      })

    const applyMcpTransition = (kind: "scope" | "projects", ctx: { payload: McpTransitionApply }) =>
      Effect.gen(function* () {
        yield* requireMcpOperator()
        const input = ctx.payload
        const server = yield* Effect.tryPromise({
          try: () => mcpDocker.managedServers.inspect(input.proposal.id),
          catch: asMcpManagedError,
        })
        if (kind === "projects" && (server.scope !== "local" || input.proposal.targetScope !== "local"))
          return yield* new HttpApiError.BadRequest({})
        const selected = yield* resolveTransitionProjects(input.proposal.projects.map((project) => project.projectKey))
        const result = yield* Effect.tryPromise({
          try: () =>
            mcpDocker.managedServers.applyTransition(
              {
                ...input.proposal,
                projects: [...selected],
                mountDecisions: input.proposal.mountDecisions ? { ...input.proposal.mountDecisions } : undefined,
              },
              input.previewToken,
              input.idempotencyKey,
              input.confirmationId,
            ),
          catch: asMcpManagedError,
        })
        const runtime = yield* reconcileManagedMcp(input.proposal.id)
        return { ...result, runtime }
      })

    const mcpIndexList = Effect.fn("PositronicHttpApi.mcpIndexList")(function* () {
      return { apps: yield* mcpDocker.indexApps().pipe(Effect.mapError(asMcpReadError)) }
    })
    const mcpIndexShow = Effect.fn("PositronicHttpApi.mcpIndexShow")(function* (ctx: {
      payload: { id: string }
    }) {
      return yield* mcpDocker.indexApp(ctx.payload.id).pipe(Effect.mapError(asMcpReadError))
    })
    const mcpIndexVerify = Effect.fn("PositronicHttpApi.mcpIndexVerify")(function* (ctx: {
      payload: { id: string; digest: string }
    }) {
      return yield* mcpDocker.indexVerify(ctx.payload.id, ctx.payload.digest).pipe(Effect.mapError(asMcpReadError))
    })
    const mcpIndexSnapshot = Effect.fn("PositronicHttpApi.mcpIndexSnapshot")(function* () {
      return yield* mcpDocker.indexSnapshot().pipe(Effect.mapError(asMcpReadError))
    })

    const workshopList = Effect.fn("PositronicHttpApi.workshopList")(function* () {
      return { proposals: yield* listWorkshopProposals(workshop) }
    })

    const workshopInspect = Effect.fn("PositronicHttpApi.workshopInspect")(function* (ctx: {
      params: { agentID: string; proposalID: string }
    }) {
      const proposal = yield* workshop.inspect({ agentID: ctx.params.agentID, proposalID: ctx.params.proposalID }).pipe(
        Effect.mapError((cause) => {
          if (
            cause &&
            typeof cause === "object" &&
            "_tag" in cause &&
            (cause as { _tag: unknown })._tag === "WorkshopError"
          ) {
            const reason = (cause as { reason?: string }).reason
            if (reason === "missing" || reason === "corrupt-staging") {
              return new HttpApiError.NotFound({})
            }
          }
          return new HttpApiError.InternalServerError({})
        }),
      )
      const scopeLabel: "Global Skill" | "Local Skill" = proposal.scope === "global" ? "Global Skill" : "Local Skill"
      return {
        id: proposal.id,
        agentID: proposal.agentID,
        name: proposal.name,
        scope: proposal.scope,
        scopeLabel,
        status: proposal.status,
        operation: proposal.operation,
        createdAt: proposal.createdAt,
        ...(proposal.decidedAt !== undefined ? { decidedAt: proposal.decidedAt } : {}),
        ...(proposal.decisionNote !== undefined ? { decisionNote: proposal.decisionNote } : {}),
        content: proposal.content,
        ...(proposal.acknowledgeGlobal ? { acknowledgeGlobal: true } : {}),
        ...(proposal.description !== undefined ? { description: proposal.description } : {}),
        ...(proposal.projectPath !== undefined ? { projectPath: proposal.projectPath } : {}),
      }
    })

    const workshopApprove = Effect.fn("PositronicHttpApi.workshopApprove")(function* (ctx: {
      params: { agentID: string; proposalID: string }
      payload: { note?: string; acknowledgeGlobal?: boolean }
    }) {
      yield* workshop
        .approve({
          agentID: ctx.params.agentID,
          proposalID: ctx.params.proposalID,
          ...(ctx.payload.note ? { note: ctx.payload.note } : {}),
          acknowledgeGlobal: ctx.payload.acknowledgeGlobal,
        })
        .pipe(Effect.mapError(asSkillWriteError))
      return { proposals: yield* listWorkshopProposals(workshop) }
    })

    const workshopReject = Effect.fn("PositronicHttpApi.workshopReject")(function* (ctx: {
      params: { agentID: string; proposalID: string }
      payload: { reason: string }
    }) {
      yield* workshop
        .reject({
          agentID: ctx.params.agentID,
          proposalID: ctx.params.proposalID,
          reason: ctx.payload.reason,
        })
        .pipe(Effect.mapError(asInternal))
      return { proposals: yield* listWorkshopProposals(workshop) }
    })

    const skillList = Effect.fn("PositronicHttpApi.skillList")(function* (ctx: {
      query: { scope: "global" | "local"; projectPath?: string }
    }) {
      const projectPath =
        ctx.query.scope === "local" ? (ctx.query.projectPath ?? (yield* InstanceState.context).directory) : undefined
      const skills = yield* skillManage
        .list({ scope: ctx.query.scope, ...(projectPath ? { projectPath } : {}) })
        .pipe(Effect.mapError(asSkillError))
      return { skills }
    })

    const skillShow = Effect.fn("PositronicHttpApi.skillShow")(function* (ctx: {
      query: { name: string; scope: "global" | "local"; projectPath?: string }
    }) {
      const projectPath =
        ctx.query.scope === "local" ? (ctx.query.projectPath ?? (yield* InstanceState.context).directory) : undefined
      const skill = yield* skillManage
        .show({
          name: ctx.query.name,
          scope: ctx.query.scope,
          ...(projectPath ? { projectPath } : {}),
        })
        .pipe(Effect.mapError(asSkillReadError))
      return {
        name: skill.name,
        scope: skill.scope,
        path: skill.path,
        ...(skill.description !== undefined ? { description: skill.description } : {}),
        content: skill.content,
        size: skill.size,
        mtime: skill.mtime,
      }
    })

    const skillEdit = Effect.fn("PositronicHttpApi.skillEdit")(function* (ctx: {
      payload: {
        name: string
        scope: "global" | "local"
        projectPath?: string
        content: string
        expectedMtime: number
        acknowledgeGlobal?: boolean
      }
    }) {
      const projectPath =
        ctx.payload.scope === "local"
          ? (ctx.payload.projectPath ?? (yield* InstanceState.context).directory)
          : undefined
      const skill = yield* skillManage
        .edit({
          name: ctx.payload.name,
          scope: ctx.payload.scope,
          ...(projectPath ? { projectPath } : {}),
          content: ctx.payload.content,
          expectedMtime: ctx.payload.expectedMtime,
          acknowledgeGlobal: ctx.payload.acknowledgeGlobal,
        })
        .pipe(Effect.mapError(asSkillWriteError))
      return {
        name: skill.name,
        scope: skill.scope,
        path: skill.path,
        ...(skill.description !== undefined ? { description: skill.description } : {}),
        content: skill.content,
        size: skill.size,
        mtime: skill.mtime,
      }
    })

    const skillDelete = Effect.fn("PositronicHttpApi.skillDelete")(function* (ctx: {
      payload: {
        name: string
        scope: "global" | "local"
        projectPath?: string
        acknowledgeGlobal?: boolean
      }
    }) {
      const projectPath =
        ctx.payload.scope === "local"
          ? (ctx.payload.projectPath ?? (yield* InstanceState.context).directory)
          : undefined
      const result = yield* skillManage
        .delete({
          name: ctx.payload.name,
          scope: ctx.payload.scope,
          ...(projectPath ? { projectPath } : {}),
          acknowledgeGlobal: ctx.payload.acknowledgeGlobal,
        })
        .pipe(Effect.mapError(asSkillWriteError))
      return {
        name: result.name,
        scope: result.scope,
        path: result.path,
        deletedAt: result.deletedAt,
      }
    })

    const tokenList = Effect.fn("PositronicHttpApi.tokenList")(function* () {
      return { tokens: yield* tokens.list().pipe(Effect.mapError(asInternal)) }
    })

    const agentStats = Effect.fn("PositronicHttpApi.agentStats")(function* () {
      return yield* agentStatsService.snapshot()
    })

    const mcpInventory = Effect.fn("PositronicHttpApi.mcpInventory")(function* (ctx: { query: { offset?: number; limit?: number } }) {
      yield* requireMcpOperator()
      return yield* mcp.managedInventory(ctx.query)
    })

    const agentStatsProjects = Effect.fn("PositronicHttpApi.agentStatsProjects")(function* (ctx: {
      query: { offset?: number; limit?: number; sessionID?: string }
    }) {
      if (ctx.query.sessionID) yield* requirePlacementOperator()
      const page = yield* projects.projection(ctx.query).pipe(Effect.mapError(asInternal))
      if (!ctx.query.sessionID) return page
      const placement = yield* sessionV2.placement(SessionV2.ID.make(ctx.query.sessionID)).pipe(
        Effect.catch(() => Effect.succeed(undefined)),
      )
      if (!placement || placement.selection !== "project" || !placement.projectKey) return page
      const effective = yield* projects.owner(placement.projectKey).pipe(
        Effect.map((owner) => owner.projectKey),
        Effect.catch(() => Effect.succeed(undefined)),
      )
      return effective ? { ...page, effectiveProjectKey: effective } : page
    })

    const agentStatsProjectMeasure = Effect.fn("PositronicHttpApi.agentStatsProjectMeasure")(function* (ctx: {
      params: { projectKey: string }
    }) {
      if ((yield* requireAttachedMeasureOperator()) === "placement") yield* requirePlacementOperator()
      const result = yield* projects.measureInventory(ctx.params.projectKey).pipe(
        Effect.mapError((cause) => cause instanceof Projects.RegistryError && cause.reason === "not-found"
          ? new HttpApiError.NotFound({})
          : asInternal(cause)),
      )
      if (result.status === "busy") return result
      return {
        status: result.status,
        observedAt: new Date().toISOString(),
        durationMs: result.durationMs,
        coverage: result.result.coverage,
        logicalBytes: result.result.logicalBytes,
        files: result.result.files,
        directories: result.result.directories,
        entriesVisited: result.result.entriesVisited,
        ...(result.result.reason ? { reason: result.result.reason } : {}),
      }
    })

    return handlers
      .handle("listProjects", listProjects)
      .handle("infoProject", infoProject)
      .handle("openedProjects", openedProjects)
      .handle("getSessionProject", sessionProject)
      .handle("getPlacementInstance", placementInstance)
      .handle("transitionSessionProject", transitionSessionProject)
      .handle("getSessionProjectRequest", sessionProjectRequest)
      .handle("openProject", openProject)
      .handle("closeProject", closeProject)
      .handle("deleteProject", deleteProject)
      .handle("cloneProject", cloneProject)
      .handle("cloneProjectAnalyze", cloneProjectAnalyze)
      .handle("projectTree", projectTree)
      .handle("projectCapabilities", projectCapabilities)
      .handle("readProjectFile", readProjectFile)
      .handle("writeProjectFile", writeProjectFile)
      .handle("updateProjectMetadata", updateProjectMetadata)
      .handle("globalContext", globalContext)
      .handle("identity", identity)
      .handleRaw("updateIdentity", harness.legacy)
      .handle("harnessDocument", harness.read)
      .handleRaw("writeHarnessDocument", harness.write)
      .handle("journalEntries", journalEntries)
      .handle("journalReconcile", journalReconcile)
      .handle("journalNoteList", journalHttp.list)
      .handle("journalNoteSearch", journalHttp.search)
      .handle("journalNoteRead", journalHttp.read)
      .handle("journalNoteHistory", journalHttp.history)
      .handle("journalNoteAppend", journalHttp.append)
      .handle("journalNoteUpdate", journalHttp.update)
      .handle("journalNoteArchive", journalHttp.archive)
      .handle("journalNoteProtection", journalHttp.protection)
      .handle("journalNoteLifecycle", journalHttp.lifecycle)
      .handle("journalNoteReviewFlag", journalHttp.flagReview)
      .handle("journalNoteReviewResolve", journalHttp.resolveReview)
      .handle("journalNoteReinforce", journalHttp.reinforce)
      .handle("journalNoteRestore", journalHttp.restore)
      .handle("journalStorageStats", journalHttp.storageStats)
      .handle("journalAgingCandidates", journalHttp.agingCandidates)
      .handle("journalRepoMaintenance", journalHttp.repoMaintenance)
      .handle("journalCompact", journalHttp.compact)
      .handle("journalNoteIndex", journalHttp.index)
      .handle("journalRequest", journalHttp.request)
      .handle("journalOperation", journalHttp.operation)
      .handle("journalOperationByRequest", journalHttp.byRequest)
      .handle("goalStatus", goalStatus)
      .handle("sessionActivity", sessionActivity)
      .handle("cancelSessionDelegation", cancelSessionDelegation)
      .handle("cancelSessionProcess", cancelSessionProcess)
      .handle("goalCreate", createGoal)
      .handle("goalEdit", editGoal)
      .handle("goalLimits", updateGoalLimits)
      .handle("goalPause", goalPause)
      .handle("goalResume", goalResume)
      .handle("goalComplete", goalComplete)
      .handle("goalBlock", goalBlock)
      .handle("clearGoal", clearGoal)
      .handle("listSchedules", listSchedules)
      .handle("listScheduleSessions", listScheduleSessions)
      .handle("createSchedule", createSchedule)
      .handle("getSchedule", getSchedule)
      .handle("updateSchedulePrompt", updateSchedulePrompt)
      .handle("updateScheduleTarget", updateScheduleTarget)
      .handle("updateScheduleAuthorization", updateScheduleAuthorization)
      .handle("pauseSchedule", pauseSchedule)
      .handle("resumeSchedule", resumeSchedule)
      .handle("deleteSchedule", deleteSchedule)
      .handle("scheduleHistory", scheduleHistory)
      .handle("cancelScheduleRun", cancelScheduleRun)
      .handle("retryScheduleRun", retryScheduleRun)
      .handle("heartbeatSet", heartbeatSet)
      .handle("heartbeatGet", heartbeatGet)
      .handle("heartbeatPause", heartbeatPause)
      .handle("heartbeatResume", heartbeatResume)
      .handle("heartbeatClear", heartbeatClear)
      .handle("heartbeatHistory", heartbeatHistory)
      .handle("authorize", authorize)
      .handle("dreamStatus", dreamStatus)
      .handle("memoryNavigatorStatus", () =>
        actor.pipe(Effect.flatMap(dream.navigatorStatus), Effect.mapError(asMemoryError)),
      )
      .handle("memoryGraphOperate", ({ payload }) =>
        actor.pipe(
          Effect.flatMap((identity) => dream.submitOperation(payload, identity)),
          Effect.mapError(asMemoryError),
        ),
      )
      .handle("memoryGraphOperation", ({ params }) =>
        actor.pipe(
          Effect.flatMap((identity) => dream.operation(params.id, identity)),
          Effect.map(operationStatus),
          Effect.mapError(asMemoryError),
        ),
      )
      .handle("memoryAdminArchive", () =>
        actor.pipe(
          Effect.flatMap(() =>
            Effect.gen(function* () {
              const config = yield* Config.Service
              const loaded = yield* config
                .getGlobal()
                .pipe(
                  Effect.mapError(
                    () =>
                      new MemoryGraph.MemoryGraphError({ reason: "io", message: "memory configuration unavailable" }),
                  ),
                )
              const paths = yield* Effect.try({
                try: () => Paths.resolvePositronicPaths(),
                catch: () =>
                  new MemoryGraph.MemoryGraphError({ reason: "io", message: "invalid server HOME configuration" }),
              })
              const storage = new GlobalStorage(paths, loaded.experimental?.positronic?.memory ?? {})
              const result = yield* storage.archiveLegacy()
              return result
            }),
          ),
          Effect.mapError(asMemoryError),
        ),
      )
      .handle("dreamProjectSettingsRetired", () =>
        Effect.fail(
          asMemoryError(
            new MemoryGraph.MemoryGraphError({
              reason: "invalid-input",
              message: "project Dream settings retired; version 3 global contract required",
            }),
          ),
        ),
      )
      .handle("dreamGlobalSettings", ({ payload }) =>
        actor.pipe(
          Effect.flatMap((identity) => dream.setEnabled(payload.dreamEnabled, payload.expectedRevision, identity)),
          Effect.map((value) => ({
            target: "global" as const,
            dreamEnabled: value.enabled,
            settingsRevision: value.revision,
            auditFailed: value.auditFailed,
          })),
          Effect.mapError(asMemoryError),
        ),
      )
      .handle("memoryQuery", ({ payload }) =>
        Effect.gen(function* () {
          return yield* memory.query(payload, yield* actor).pipe(Effect.mapError(asMemoryError))
        }),
      )
      .handle("memoryGet", ({ payload }) =>
        Effect.gen(function* () {
          return yield* memory.get(payload, yield* actor).pipe(Effect.mapError(asMemoryError))
        }),
      )
      .handle("memoryUpsert", ({ payload }) =>
        Effect.gen(function* () {
          return yield* memory.upsert(payload, yield* actor).pipe(Effect.mapError(asMemoryError))
        }),
      )
      .handle("memoryDelete", ({ payload }) =>
        Effect.gen(function* () {
          return yield* memory
            .delete(payload.evidenceID, payload.expectedRevision, payload.confirmation, yield* actor)
            .pipe(Effect.mapError(asMemoryError))
        }),
      )
      .handle("memoryRestore", ({ payload }) =>
        Effect.gen(function* () {
          return yield* memory.restore(payload, yield* actor).pipe(Effect.mapError(asMemoryError))
        }),
      )
      .handle("memorySuppressions", ({ payload }) =>
        Effect.gen(function* () {
          return yield* memory
            .suppressions(payload.context, yield* actor, { limit: payload.limit, cursor: payload.cursor })
            .pipe(Effect.mapError(asMemoryError))
        }),
      )
      .handle("memoryTraverse", ({ payload }) =>
        Effect.gen(function* () {
          return {
            edges: yield* memory
              .traverse(payload.ref, payload.options, yield* actor)
              .pipe(Effect.mapError(asMemoryError)),
          }
        }),
      )
      .handle("memoryExplorer", ({ payload }) =>
        Effect.gen(function* () {
          const identity = yield* actor
          const graph = yield* memory.explorer(payload, identity).pipe(Effect.mapError(asMemoryError))
          const status = yield* dream.navigatorStatus(identity).pipe(Effect.catch(() => Effect.succeed(undefined)))
          return { ...graph, coverage: status?.coverage }
        }),
      )
      .handle("memoryStatus", () =>
        Effect.gen(function* () {
          const identity = yield* actor
          yield* memory.authorize({ scope: "global" }, "memory_retrieve", identity).pipe(Effect.mapError(asMemoryError))
          const storage = yield* memoryStorage.global().pipe(Effect.mapError(asMemoryError))
          const preferences = yield* storage.settings().pipe(Effect.mapError(asMemoryError))
          return {
            target: "global" as const,
            backend: memoryConfig.backend,
            diagnostic: memoryConfig.diagnostic,
            recallEnabled: memoryConfig.recall.enabled,
            dreamEnabled: preferences.dreamEnabled && !memoryConfig.diagnostic,
            dreamSettingsRevision: preferences.revision,
            restartRequired: true,
          }
        }),
      )
      .handle("dreamRun", ({ payload }) =>
        actor.pipe(
          Effect.flatMap((identity) => dream.submitOperation({ ...payload, action: "update" }, identity)),
          Effect.map((value) => ({ runID: value.operationID })),
          Effect.mapError(asMemoryError),
        ),
      )
      .handle("dreamRuns", ({ query }) =>
        Effect.gen(function* () {
          return { runs: yield* dreamReview.runs(yield* actor).pipe(Effect.mapError(asMemoryError)) }
        }),
      )
      .handle("dreamRunDetail", ({ params }) =>
        Effect.gen(function* () {
          return yield* dreamReview.get(params.runID, yield* actor).pipe(Effect.mapError(asMemoryError))
        }),
      )
      .handle("dreamSuggestions", () =>
        Effect.gen(function* () {
          return { items: yield* dreamReview.suggestions(yield* actor).pipe(Effect.mapError(asMemoryError)) }
        }),
      )
      .handle("dreamResolve", ({ params, payload }) =>
        Effect.gen(function* () {
          return yield* dreamReview.resolve(params.id, payload, yield* actor).pipe(Effect.mapError(asMemoryError))
        }),
      )
      .handle("mcpInstalled", mcpInstalled)
      .handle("mcpImages", mcpImages)
      .handle("mcpManagedInspect", mcpManagedInspect)
      .handle("mcpManagedCommand", mcpManagedCommand)
      .handle("mcpPreviewScopeTransition", (ctx) => previewMcpTransition("scope", ctx))
      .handle("mcpApplyScopeTransition", (ctx) => applyMcpTransition("scope", ctx))
      .handle("mcpPreviewProjectSelection", (ctx) => previewMcpTransition("projects", ctx))
      .handle("mcpApplyProjectSelection", (ctx) => applyMcpTransition("projects", ctx))
      .handle("mcpIndexList", mcpIndexList)
      .handle("mcpIndexShow", mcpIndexShow)
      .handle("mcpIndexVerify", mcpIndexVerify)
      .handle("mcpIndexSnapshot", mcpIndexSnapshot)
      .handle("workshopList", workshopList)
      .handle("workshopInspect", workshopInspect)
      .handle("workshopApprove", workshopApprove)
      .handle("workshopReject", workshopReject)
      .handle("skillList", skillList)
      .handle("skillShow", skillShow)
      .handle("skillEdit", skillEdit)
      .handle("skillDelete", skillDelete)
      .handle("tokenList", tokenList)
      .handle("agentStats", agentStats)
      .handle("mcpInventory", mcpInventory)
      .handle("agentStatsProjects", agentStatsProjects)
      .handle("agentStatsProjectMeasure", agentStatsProjectMeasure)
  }),
)
