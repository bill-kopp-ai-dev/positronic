import { SessionMessage } from "@opencode-ai/core/session/message"
import { SessionInput } from "@opencode-ai/core/session/input"
import { Goal, GoalError } from "@positronic/goal"
import { Effect, Schema } from "effect"

const reviewOutput = Schema.Struct({
  kind: Goal.Schema.GoalDecisionKind,
  reason: Schema.optional(Schema.String),
  evidence: Schema.optional(Schema.Unknown),
})

const historyLimit = 8
const historyChars = 6_000
const continuationPrompt = "Continue the active goal from the last settled turn."

export interface ReviewModel {
  readonly outcome:
    | { readonly type: "text"; readonly text: string; readonly tokens: number }
    | { readonly type: "unavailable" }
    | { readonly type: "timeout"; readonly tokens: number }
}

export interface ReviewAdmission {
  readonly messageID: string
  readonly sessionID: string
  readonly prompt: string
  readonly delivery: "queue"
  readonly origin: { readonly type: "goal"; readonly goalID: string; readonly decisionID: string; readonly revision: number }
}

/** `missing` inserts the row. `pending` is already waiting. `promoted` must not be admitted again. */
export type AdmissionState = "missing" | "pending" | "promoted"

export interface ReviewPorts {
  readonly read: (sessionID: string) => Effect.Effect<Goal.Schema.Goal | undefined, GoalError>
  readonly saveReview: (sessionID: string, input: unknown) => Effect.Effect<Goal.Schema.GoalReviewReceipt, GoalError>
  readonly recordUsage: (sessionID: string, usage: Goal.Schema.GoalUsage) => Effect.Effect<Goal.Schema.Goal, GoalError>
  readonly pause: (sessionID: string, reason?: string) => Effect.Effect<Goal.Schema.Goal, GoalError>
  readonly complete: (sessionID: string, evidence: Goal.Schema.GoalEvidence) => Effect.Effect<Goal.Schema.Goal, GoalError>
  readonly history: (sessionID: string) => Effect.Effect<string>
  /** Resolves the session model. False means the model is unavailable and must not be replaced. */
  readonly prepare: () => Effect.Effect<boolean>
  readonly call: (input: { readonly objective: string; readonly history: string }) => Effect.Effect<ReviewModel>
  readonly admission: (input: ReviewAdmission) => Effect.Effect<AdmissionState>
  /** Human steer or queue admitted while this review is in flight. */
  readonly humanPending?: () => Effect.Effect<boolean>
  /** Removes a goal continuation from selection. Plan 15 disposition. */
  readonly dispose?: (input: ReviewAdmission) => Effect.Effect<void>
  /** Applies stored ceilings before a new review. */
  readonly enforceBudget?: (sessionID: string) => Effect.Effect<Goal.Schema.Goal, GoalError>
  /** Files observed since the last continuation. Text length is not a stamp. */
  readonly files?: (sessionID: string) => Effect.Effect<readonly string[]>
  /** Records the stagnation stamp. `advance` counts an unchanged continue turn. */
  readonly noteStall?: (sessionID: string, stamp: string, advance: boolean) => Effect.Effect<Goal.Schema.Goal, GoalError>
  /** Starts a drain for an admitted row that is still pending after a crash. */
  readonly wake?: (sessionID: string) => Effect.Effect<void>
  /** True while this session has an open delegation. The review waits for the next idle boundary. */
  readonly delegationOpen?: () => Effect.Effect<boolean>
}

export interface Chain {
  readonly ambiguous: boolean
  readonly origin?: { readonly type: string }
}

/** One idle-boundary review. True only when this drain should promote a goal continuation. */
export function reviewIdle(sessionID: string, ports: ReviewPorts, chain?: Chain) {
  return Effect.gen(function* () {
    if (ports.enforceBudget) yield* ports.enforceBudget(sessionID).pipe(Effect.catch(() => Effect.void))
    const goal = yield* ports.read(sessionID).pipe(Effect.catch(() => Effect.succeed(undefined)))
    if (!goal || goal.status !== "active" || goal.continuation !== "on") return false
    const revision = goal.revision ?? 1
    const open = goal.review
    if (open && open.goalID === goal.id && open.revision === revision && open.state === "started") {
      yield* settleUncertain(sessionID, goal, open, ports)
      return false
    }
    if (open && open.goalID === goal.id && open.decision === "continue") {
      if (open.state === "decided" || open.state === "admitted") {
        const settled = yield* reconcileContinue(sessionID, goal, open, ports, open.state === "admitted")
        if (settled === "pending") return true
        if (settled === "failed") return false
        if (settled === "promoted" && !chain) {
          yield* settleUncertain(sessionID, goal, open, ports)
          return false
        }
        if (settled === "promoted" && chain && (yield* stalled(sessionID, goal, ports))) return false
      }
      if (open.state === "promoted" && !chain) {
        yield* settleUncertain(sessionID, goal, open, ports)
        return false
      }
      if (open.state === "promoted" && chain && (yield* stalled(sessionID, goal, ports))) return false
    }
    if (waitsForHuman(chain)) {
      if (open?.reason === "waiting-human" && open.revision === revision && open.goalID === goal.id) return false
      yield* ports.saveReview(sessionID, {
        decisionID: `goaldec${crypto.randomUUID().replaceAll("-", "")}`,
        goalID: goal.id,
        revision,
        state: "decided",
        decision: "wait",
        reason: "waiting-human",
      })
      return false
    }
    if (open && open.goalID === goal.id && open.revision === revision && open.state === "started") return false
    if (yield* humanWaiting(ports)) return true
    if (ports.delegationOpen && (yield* ports.delegationOpen().pipe(Effect.catch(() => Effect.succeed(true))))) return false
    return yield* callReviewer(sessionID, goal, revision, ports)
  })
}

export function waitsForHuman(chain: Chain | undefined) {
  if (!chain) return false
  if (chain.ambiguous) return true
  return chain.origin?.type === "schedule"
}

export function clipHistory(messages: readonly unknown[]) {
  return messages
    .slice(-historyLimit)
    .map((message) => JSON.stringify(message))
    .join("\n")
    .slice(-historyChars)
}

export function continuationMessageID(decisionID: string) {
  return SessionMessage.ID.make(`msg_${decisionID}`)
}

function callReviewer(sessionID: string, goal: Goal.Schema.Goal, revision: number, ports: ReviewPorts) {
  const decisionID = `goaldec${crypto.randomUUID().replaceAll("-", "")}`
  const started: Goal.Schema.GoalReviewReceipt = {
    decisionID,
    goalID: goal.id,
    revision,
    state: "started",
  }
  return Effect.gen(function* () {
    const ready = yield* ports.prepare()
    if (!ready) {
      yield* ports.saveReview(sessionID, { ...started, state: "decided", decision: "wait", reason: "model-unavailable" })
      return false
    }
    yield* ports.saveReview(sessionID, started)
    const history = yield* ports.history(sessionID).pipe(Effect.catch(() => Effect.succeed("")))
    const model = yield* ports.call({ objective: goal.objective, history }).pipe(
      Effect.onInterrupt(() =>
        Effect.uninterruptible(
          ports.saveReview(sessionID, { ...started, state: "discarded", reason: "interrupted" }).pipe(
            Effect.catch(() => Effect.void),
          ),
        ),
      ),
    )
    if (yield* humanWaiting(ports)) {
      const tokens = model.outcome.type === "text" || model.outcome.type === "timeout" ? model.outcome.tokens : 0
      yield* account(sessionID, decisionID, tokens, ports)
      yield* ports.saveReview(sessionID, {
        ...started,
        state: "discarded",
        reason: "human-input",
        usage: reviewUsage(decisionID, tokens),
      })
      return true
    }
    const current = yield* ports.read(sessionID).pipe(Effect.catch(() => Effect.succeed(undefined)))
    if (!current || current.status !== "active" || current.continuation !== "on" || (current.revision ?? 1) !== revision) {
      const tokens = model.outcome.type === "text" || model.outcome.type === "timeout" ? model.outcome.tokens : 0
      yield* account(sessionID, decisionID, tokens, ports)
      if (current) {
        yield* ports.saveReview(sessionID, {
          decisionID,
          goalID: current.id,
          revision: current.revision ?? 1,
          state: "discarded",
          reason: "generation-changed",
          usage: reviewUsage(decisionID, tokens),
        }).pipe(Effect.catch(() => Effect.void))
      }
      return false
    }
    if (model.outcome.type === "timeout") {
      yield* account(sessionID, decisionID, model.outcome.tokens, ports)
      yield* ports.saveReview(sessionID, {
        ...started,
        state: "discarded",
        reason: "timeout",
        usage: reviewUsage(decisionID, model.outcome.tokens),
      })
      return false
    }
    if (model.outcome.type !== "text") {
      yield* ports.saveReview(sessionID, { ...started, state: "discarded", reason: "review-failed" })
      return false
    }
    const tokens = model.outcome.tokens
    yield* account(sessionID, decisionID, tokens, ports)
    const parsed = decodeReview(model.outcome.text)
    if (!parsed) {
      yield* ports.saveReview(sessionID, {
        ...started,
        state: "decided",
        reason: "invalid-decision",
        usage: reviewUsage(decisionID, tokens),
      })
      return false
    }
    const decided: Goal.Schema.GoalReviewReceipt = {
      ...started,
      state: "decided",
      decision: parsed.kind,
      usage: reviewUsage(decisionID, tokens),
      ...(parsed.reason ? { reason: parsed.reason } : {}),
      ...(parsed.kind === "propose_complete" && parsed.evidence ? { evidence: parsed.evidence } : {}),
    }
    yield* ports.saveReview(sessionID, decided)
    if (parsed.kind === "wait") return false
    if (parsed.kind === "pause") {
      yield* ports.pause(sessionID, parsed.reason ?? "goal review")
      return false
    }
    if (parsed.kind === "propose_complete") {
      if (!parsed.evidence) {
        yield* ports.saveReview(sessionID, { ...decided, reason: "invalid-evidence" })
        return false
      }
      const completed = yield* ports.complete(sessionID, parsed.evidence).pipe(Effect.catch(() => Effect.succeed(undefined)))
      if (!completed) yield* ports.saveReview(sessionID, { ...decided, reason: "invalid-evidence" })
      return false
    }
    const settled = yield* reconcileContinue(sessionID, current, decided, ports, false)
    if (settled === "pending") yield* rememberStall(sessionID, current, ports)
    return settled === "pending"
  })
}

/**
 * Reconciles receipts left by a crash, then wakes a session once when a
 * continuation is waiting in the inbox. Does not call the model.
 */
export function recoverStoredReviews(
  sessionIDs: readonly string[],
  ports: ReviewPorts,
  wake: (sessionID: string) => Effect.Effect<void>,
) {
  return Effect.gen(function* () {
    for (const sessionID of sessionIDs) {
      const pending = yield* recoverReview(sessionID, ports).pipe(Effect.catch(() => Effect.succeed(false)))
      if (pending) yield* wake(sessionID).pipe(Effect.catch(() => Effect.void))
    }
  })
}

/** Reads a receipt left by a crash. Does not run the model and does not replay a promoted turn. */
export function recoverReview(sessionID: string, ports: ReviewPorts) {
  return Effect.gen(function* () {
    const goal = yield* ports.read(sessionID).pipe(Effect.catch(() => Effect.succeed(undefined)))
    if (!goal || goal.status !== "active" || goal.continuation !== "on") return false
    const open = goal.review
    if (!open || open.goalID !== goal.id || open.revision !== (goal.revision ?? 1)) return false
    if (open.state === "started") {
      yield* settleUncertain(sessionID, goal, open, ports)
      return false
    }
    if (open.decision !== "continue") return false
    if (open.state === "decided") {
      const settled = yield* reconcileContinue(sessionID, goal, open, ports, false)
      return settled === "pending"
    }
    if (open.state === "admitted") {
      const settled = yield* reconcileContinue(sessionID, goal, open, ports, true)
      if (settled === "promoted") yield* settleUncertain(sessionID, goal, open, ports)
      return settled === "pending"
    }
    if (open.state === "promoted") {
      yield* settleUncertain(sessionID, goal, open, ports)
      return false
    }
    return false
  })
}

function reconcileContinue(
  sessionID: string,
  goal: Goal.Schema.Goal,
  receipt: Goal.Schema.GoalReviewReceipt,
  ports: ReviewPorts,
  wakePending: boolean,
) {
  const messageID = continuationMessageID(receipt.decisionID)
  const admission: ReviewAdmission = {
    messageID,
    sessionID,
    prompt: continuationPrompt,
    delivery: "queue",
    origin: { type: "goal", goalID: goal.id, decisionID: receipt.decisionID, revision: receipt.revision },
  }
  return Effect.gen(function* () {
    const live = yield* ports.read(sessionID).pipe(Effect.catch(() => Effect.succeed(undefined)))
    if (!live || live.id !== receipt.goalID || live.status !== "active" || live.continuation !== "on" || (live.revision ?? 1) !== receipt.revision) {
      if (ports.dispose) yield* ports.dispose(admission)
      if (live) {
        yield* ports.saveReview(sessionID, {
          decisionID: receipt.decisionID,
          goalID: live.id,
          revision: live.revision ?? 1,
          state: "discarded",
          reason: "generation-changed",
        }).pipe(Effect.catch(() => Effect.void))
      }
      return "failed" as const
    }
    if (ports.delegationOpen && (yield* ports.delegationOpen().pipe(Effect.catch(() => Effect.succeed(true))))) return "failed" as const
    const state = yield* ports.admission(admission)
    if (state === "missing") return "failed" as const
    if (state === "promoted") {
      yield* ports.saveReview(sessionID, { ...receipt, state: "promoted", messageIDs: [messageID] }).pipe(
        Effect.catch(() => Effect.void),
      )
      return "promoted" as const
    }
    yield* ports.saveReview(sessionID, { ...receipt, state: "admitted", decision: "continue", messageIDs: [messageID] })
    if (wakePending && ports.wake) yield* ports.wake(sessionID).pipe(Effect.catch(() => Effect.void))
    return "pending" as const
  })
}

function settleUncertain(
  sessionID: string,
  goal: Goal.Schema.Goal,
  receipt: Goal.Schema.GoalReviewReceipt,
  ports: ReviewPorts,
) {
  const key = `review:${receipt.decisionID}`
  const recorded = goal.usageKeys?.includes(key) ?? false
  return Effect.gen(function* () {
    if (!recorded && receipt.usage) yield* account(sessionID, receipt.decisionID, receipt.usage.tokens, ports)
    yield* ports.saveReview(sessionID, { ...receipt, state: "uncertain", reason: "unsettled" }).pipe(
      Effect.catch(() => Effect.void),
    )
  })
}

function stalled(sessionID: string, goal: Goal.Schema.Goal, ports: ReviewPorts) {
  if (!ports.noteStall) return Effect.succeed(false)
  return Effect.gen(function* () {
    const stamp = yield* activityStamp(sessionID, goal, ports)
    const noted = yield* ports.noteStall!(sessionID, stamp, true).pipe(Effect.catch(() => Effect.succeed(undefined)))
    if (!noted || noted.stall === undefined || noted.stall.turns < goal.limits.maxNoProgressTurns) return false
    yield* ports.pause(sessionID, "no-progress").pipe(Effect.catch(() => Effect.void))
    return true
  })
}

function rememberStall(sessionID: string, goal: Goal.Schema.Goal, ports: ReviewPorts) {
  if (!ports.noteStall) return Effect.void
  return Effect.gen(function* () {
    const stamp = yield* activityStamp(sessionID, goal, ports)
    yield* ports.noteStall!(sessionID, stamp, false).pipe(Effect.catch(() => Effect.void))
  })
}

function activityStamp(sessionID: string, goal: Goal.Schema.Goal, ports: ReviewPorts) {
  return Effect.gen(function* () {
    const files = ports.files ? yield* ports.files(sessionID).pipe(Effect.catch(() => Effect.succeed([] as readonly string[]))) : []
    const evidence = goal.evidence ? JSON.stringify(goal.evidence) : ""
    return JSON.stringify({ status: goal.status, evidence, files: [...files].sort() })
  })
}

function humanWaiting(ports: ReviewPorts) {
  if (!ports.humanPending) return Effect.succeed(false)
  return ports.humanPending()
}

function account(sessionID: string, decisionID: string, tokens: number, ports: ReviewPorts) {
  return ports.recordUsage(sessionID, reviewUsage(decisionID, tokens)).pipe(Effect.catch(() => Effect.void))
}

function reviewUsage(decisionID: string, tokens: number): Goal.Schema.GoalUsage {
  return { turns: 1, tokens, operationID: decisionID, kind: "review" }
}

function decodeReview(text: string) {
  const json = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")
  const parsed = Schema.decodeUnknownOption(reviewOutput)(parseJson(json))
  if (parsed._tag === "None") return undefined
  if (parsed.value.kind !== "propose_complete") return { kind: parsed.value.kind, reason: parsed.value.reason }
  const evidence = Schema.decodeUnknownOption(Goal.Schema.GoalEvidence)(parsed.value.evidence)
  if (evidence._tag === "None") return { kind: "propose_complete" as const, reason: parsed.value.reason }
  return { kind: "propose_complete" as const, reason: parsed.value.reason, evidence: evidence.value }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

export function goalAdmission(row: ReviewAdmission): SessionInput.Origin {
  return row.origin
}
