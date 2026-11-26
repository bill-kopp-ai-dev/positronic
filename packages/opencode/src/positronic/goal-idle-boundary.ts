import { Database } from "@opencode-ai/core/database/database"
import { makeLocationNode } from "@opencode-ai/core/effect/app-node"
import { llmClient } from "@opencode-ai/core/effect/app-node-platform"
import { EventV2 } from "@opencode-ai/core/event"
import { SessionV2 } from "@opencode-ai/core/session"
import { SessionIdleBoundary } from "@opencode-ai/core/session/idle-boundary"
import { SessionInput } from "@opencode-ai/core/session/input"
import { SessionRunnerModel } from "@opencode-ai/core/session/runner/model"
import { SessionStore } from "@opencode-ai/core/session/store"
import { SessionDelegationTable, SessionInputTable } from "@opencode-ai/core/session/sql"
import { holdsSlot } from "@opencode-ai/core/session/delegation-authority"
import { LLM, LLMClient, LLMResponse, type Model } from "@opencode-ai/llm"
import { Prompt } from "@opencode-ai/schema/prompt"
import { Origin } from "@opencode-ai/schema/session-input"
import { Goal } from "@positronic/goal"
import { and, eq, isNull } from "drizzle-orm"
import { Duration, Effect, Layer, Schema, Stream } from "effect"
import { clipHistory, continuationMessageID, reviewIdle, type ReviewAdmission } from "./goal-review"

const reviewTimeout = Duration.seconds(45)
const reviewMaxTokens = 1_024

export function reviewRequest(model: Model, objective: string, history: string) {
  return LLM.request({
    model,
    tools: [],
    toolChoice: "none",
    generation: { maxTokens: reviewMaxTokens },
    system: reviewInstructions,
    prompt: `Objective:\n${objective.slice(0, 2000)}\n\nRecent session:\n${history}`,
  })
}

const reviewInstructions = [
  "You review an active goal after the session has gone idle.",
  "Reply with one JSON object and no other text.",
  'The object is {"kind":"continue"|"pause"|"wait"|"propose_complete","reason":"...","evidence":{...}}.',
  "propose_complete includes evidence with summary, criteria, checks, and changedFiles.",
  "You have no tools. Do not ask to call one.",
].join(" ")

export const layer = Layer.effect(
  SessionIdleBoundary.Service,
  Effect.gen(function* () {
    const goal = yield* Goal.Service
    const sessions = yield* SessionStore.Service
    const models = yield* SessionRunnerModel.Service
    const llm = yield* LLMClient.Service
    const database = yield* Database.Service
    const events = yield* EventV2.Service
    return SessionIdleBoundary.Service.of({
      observe: (input) => {
        let resolved: Model | undefined
        return reviewIdle(input.sessionID, {
          read: (sessionID) => goal.read(sessionID),
          saveReview: (sessionID, receipt) => goal.saveReview(sessionID, receipt),
          recordUsage: (sessionID, usage) => goal.recordUsage(sessionID, usage),
          pause: (sessionID, reason) => goal.pause(sessionID, reason),
          complete: (sessionID, evidence) => goal.complete(sessionID, evidence),
          history: (sessionID) =>
            sessions.context(SessionV2.ID.make(sessionID)).pipe(
              Effect.map((messages) => clipHistory(messages)),
              Effect.catch(() => Effect.succeed("")),
            ),
          prepare: () =>
            Effect.gen(function* () {
              const session = yield* sessions.get(SessionV2.ID.make(input.sessionID))
              if (!session) return false
              const model = yield* models.resolve(session).pipe(
                Effect.catch((cause) => {
                  if (
                    cause instanceof SessionRunnerModel.ModelUnavailableError ||
                    cause instanceof SessionRunnerModel.ModelNotSelectedError ||
                    cause instanceof SessionRunnerModel.VariantUnavailableError
                  )
                    return Effect.succeed(undefined)
                  return Effect.fail(cause)
                }),
              )
              resolved = model
              return model !== undefined
            }).pipe(Effect.catch(() => Effect.succeed(false))),
          call: (request) =>
            Effect.gen(function* () {
              if (!resolved) return { outcome: { type: "unavailable" as const } }
              const collected = yield* llm.stream(reviewRequest(resolved, request.objective, request.history)).pipe(
                Stream.runCollect,
                Effect.timeout(reviewTimeout),
                Effect.catch(() => Effect.succeed(undefined)),
              )
              if (!collected) return { outcome: { type: "timeout" as const, tokens: 0 } }
              const streamed = Array.from(collected)
              const usage = LLMResponse.usage({ events: streamed })
              const tokens = usage?.totalTokens ?? (usage?.inputTokens ?? 0) + (usage?.outputTokens ?? 0) + (usage?.reasoningTokens ?? 0)
              return {
                outcome: {
                  type: "text" as const,
                  text: LLMResponse.text({ events: streamed }),
                  tokens: Number.isFinite(tokens) ? Math.max(0, Math.round(tokens)) : 0,
                },
              }
            }),
          admission: (row) => admitGoal(database.db, events, row),
          enforceBudget: (sessionID) => goal.enforceBudget(sessionID),
          files: (sessionID) =>
            sessions.context(SessionV2.ID.make(sessionID)).pipe(
              Effect.map(observedFiles),
              Effect.catch(() => Effect.succeed([])),
            ),
          noteStall: (sessionID, stamp, advance) => goal.noteStall(sessionID, stamp, advance),
          humanPending: () => pendingHuman(database.db, input.sessionID),
          delegationOpen: () => delegationOpen(database.db, input.sessionID),
          dispose: (row) =>
            SessionInput.dispose(database.db, events, {
              sessionID: SessionV2.ID.make(row.sessionID),
              id: continuationMessageID(row.origin.decisionID),
              disposition: "skipped",
              reason: "goal revision changed",
            }).pipe(Effect.asVoid, Effect.catch(() => Effect.void)),
        }, input.origin ? { ambiguous: input.origin.ambiguous, origin: input.origin.origin } : undefined).pipe(
          Effect.catch(() => Effect.succeed(false)),
        )
      },
    })
  }),
)

function observedFiles(messages: readonly unknown[]) {
  const found = new Set<string>()
  for (const message of messages) collectFiles(message, found)
  return [...found].sort()
}

function collectFiles(value: unknown, found: Set<string>) {
  if (!value || typeof value !== "object") return
  if (Array.isArray(value)) {
    for (const item of value) collectFiles(item, found)
    return
  }
  for (const [key, item] of Object.entries(value)) {
    if ((key === "filePath" || key === "path" || key === "file") && typeof item === "string" && item.includes("/")) found.add(item)
    else collectFiles(item, found)
  }
}

function delegationOpen(db: Database.Interface["db"], sessionID: string) {
  return db
    .select({ state: SessionDelegationTable.state, outcome: SessionDelegationTable.outcome })
    .from(SessionDelegationTable)
    .where(eq(SessionDelegationTable.parent_session_id, SessionV2.ID.make(sessionID)))
    .all()
    .pipe(
      Effect.map((rows) => rows.some((row) => holdsSlot(row.state, row.outcome))),
      Effect.catch(() => Effect.succeed(true)),
    )
}

function pendingHuman(db: Database.Interface["db"], sessionID: string) {
  return Effect.gen(function* () {
    const rows = yield* db
      .select({ origin: SessionInputTable.origin, delivery: SessionInputTable.delivery })
      .from(SessionInputTable)
      .where(
        and(
          eq(SessionInputTable.session_id, SessionV2.ID.make(sessionID)),
          isNull(SessionInputTable.promoted_seq),
          isNull(SessionInputTable.disposition),
        ),
      )
      .all()
      .pipe(Effect.orDie)
    return rows.some((row) => {
      if (row.delivery !== "steer" && row.delivery !== "queue") return false
      if (!row.origin) return true
      const origin = Schema.decodeUnknownOption(Origin)(row.origin)
      return origin._tag === "Some" && origin.value.type === "human"
    })
  }).pipe(Effect.catch(() => Effect.succeed(false)))
}

function admitGoal(
  db: Database.Interface["db"],
  events: EventV2.Interface,
  row: ReviewAdmission,
) {
  const messageID = continuationMessageID(row.origin.decisionID)
  return Effect.gen(function* () {
    const existing = yield* SessionInput.find(db, messageID)
    // A skipped row is not selectable. Treating it as pending makes the drain
    // loop: the hook says it admitted work, and the runner never finds a queue.
    if (existing?.disposition !== undefined) return "missing" as const
    if (existing?.promotedSeq !== undefined) return "promoted" as const
    if (existing) return "pending" as const
    yield* SessionInput.admit(db, events, {
      id: messageID,
      sessionID: SessionV2.ID.make(row.sessionID),
      prompt: Prompt.fromUserMessage({ text: row.prompt }),
      delivery: "queue",
      origin: row.origin,
    })
    return "pending" as const
  }).pipe(Effect.catch(() => Effect.succeed("missing" as const)))
}

export const node = makeLocationNode({
  service: SessionIdleBoundary.Service,
  layer,
  deps: [Goal.node, SessionStore.node, SessionRunnerModel.node, llmClient, Database.node, EventV2.node],
})

export * as GoalIdleBoundary from "./goal-idle-boundary"
