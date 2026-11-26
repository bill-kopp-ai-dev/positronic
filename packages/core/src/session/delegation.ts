export * as SessionDelegation from "./delegation"

import { Context, Effect, Layer, Schema, Semaphore } from "effect"
import { and, desc, eq, isNotNull, isNull, ne, or } from "drizzle-orm"
import { AgentV2 } from "../agent"
import { Database } from "../database/database"
import { makeGlobalNode } from "../effect/app-node"
import { Hash } from "../util/hash"
import { Location } from "../location"
import { ModelV2 } from "../model"
import { ProviderV2 } from "../provider"
import { AbsolutePath } from "../schema"
import { SessionPlacementGuard } from "./placement-guard"
import { SessionMessage } from "./message"
import { SessionSchema } from "./schema"
import { SessionDelegationTable, SessionInputTable, SessionMessageTable, SessionTable } from "./sql"
import { SessionV2 } from "../session"
import { SessionAdmission } from "./admission"
import { SessionInput } from "./input"
import { Prompt } from "./prompt"
import { EventV2 } from "../event"
import { SessionExecution } from "./execution"
import * as DelegationAuthority from "./delegation-authority"
import { DelegationGate } from "./delegation-gate"

/**
 * The delegation row is the authority for one child task. Session replay and
 * `parent_id` do not rebuild it, and deleting a session does not remove it.
 * Receipts and the limited result stay for the life of this database. `result_id`
 * is the stable reference for a later read or retry. There is no shorter TTL.
 * Schedule children that predate this table stay on their original run receipts.
 */

export const states = ["registered", "linked", "admitted", "started", "terminal"] as const
export type State = (typeof states)[number]
export const RESULT_LIMIT = 2_000
export const phases = ["admitted", "progress", "active", "queued", "cancel_requested", "terminal"] as const
export type Phase = (typeof phases)[number]
export type Status = {
  readonly phase: Phase
  readonly receipt: Receipt
}

export const outcomes = ["success", "failure", "cancelled", "uncertain"] as const
export type Outcome = (typeof outcomes)[number]
export const modes = ["sync", "background"] as const
export type Mode = (typeof modes)[number]

export type Origin =
  | { readonly type: "tool"; readonly assistantMessageID: string; readonly toolCallID: string }
  | { readonly type: "schedule"; readonly scheduleID: string; readonly runID: string }

export type Placement = {
  readonly kind: "global" | "project"
  readonly key?: string
  readonly revision: number
}

export type OpenInput = {
  readonly id: string
  readonly parentID: SessionSchema.ID
  readonly childID: SessionSchema.ID
  readonly messageID: SessionMessage.ID
  readonly origin: Origin
  readonly location: Location.Ref
  readonly placement?: Placement
  readonly agent?: AgentV2.ID
  readonly model?: ModelV2.Ref
  readonly mode: Mode
  readonly deadline: number
  readonly payload: string
  readonly rules: DelegationGate.Rules
  /** Schedule-run grants. They are stored only where the delegable ceiling allows them. */
  readonly grants?: DelegationAuthority.Rules
}

export type Receipt = {
  readonly id: string
  readonly state: State
  readonly parentID: SessionSchema.ID
  readonly childID: SessionSchema.ID
  readonly messageID: SessionMessage.ID
  readonly origin: Origin
  readonly mode: Mode
  readonly deadline: number
  readonly payloadHash: string
  readonly authority: DelegationAuthority.Rules
  readonly agent?: AgentV2.ID
  readonly model?: ModelV2.Ref
  readonly placementRevision: number
  readonly outcome?: Outcome
  readonly resultID?: string
  readonly resultReason?: string
  readonly resultOutput?: string
  readonly resultMessageID?: string
  readonly cancelRequestedAt?: number
  readonly finishedAt?: number
  readonly deliveredAt?: number
}

const nextState: Record<State, State | undefined> = {
  registered: "linked",
  linked: "admitted",
  admitted: "started",
  started: "terminal",
  terminal: undefined,
}

export class NotFoundError extends Schema.TaggedErrorClass<NotFoundError>()("SessionDelegation.NotFoundError", {
  id: Schema.String,
}) {}

export class LimitError extends Schema.TaggedErrorClass<LimitError>()("SessionDelegation.LimitError", {
  id: Schema.String,
  limit: Schema.Literals(["depth", "parent", "aggregate", "agent", "chain", "deadline", "closed"]),
}) {}

export class ConflictError extends Schema.TaggedErrorClass<ConflictError>()("SessionDelegation.ConflictError", {
  id: Schema.String,
}) {}

export class TransitionError extends Schema.TaggedErrorClass<TransitionError>()("SessionDelegation.TransitionError", {
  id: Schema.String,
}) {}

export interface Interface {
  readonly open: (input: OpenInput) => Effect.Effect<Receipt, NotFoundError | ConflictError | LimitError>
  readonly reserve: (input: OpenInput) => Effect.Effect<Receipt, NotFoundError | ConflictError | LimitError>
  readonly link: (id: string) => Effect.Effect<Receipt, NotFoundError | ConflictError>
  readonly admit: (input: {
    id: string
    payload: string
    rules: DelegationGate.Rules
  }) => Effect.Effect<Receipt, NotFoundError | ConflictError | LimitError | SessionV2.PromptConflictError | SessionV2.NotFoundError | SessionAdmission.Closed>
  readonly authorizePromotion: (input: { sessionID: SessionSchema.ID; rules: DelegationGate.Rules }) => Effect.Effect<boolean>
  readonly authorizeTool: (input: {
    sessionID: SessionSchema.ID
    name: string
    action: string
    resource: string
    declared: boolean
    rules: DelegationGate.Rules
  }) => Effect.Effect<boolean>
  readonly inspect: (input: {
    id: string
    parentID: SessionSchema.ID
    location: Location.Ref
  }) => Effect.Effect<Receipt, NotFoundError>
  readonly status: (input: {
    id: string
    parentID: SessionSchema.ID
    location: Location.Ref
  }) => Effect.Effect<Status, NotFoundError>
  readonly list: (input: { parentID: SessionSchema.ID; location: Location.Ref }) => Effect.Effect<ReadonlyArray<Status>>
  readonly wait: (input: {
    id: string
    parentID: SessionSchema.ID
    location: Location.Ref
  }) => Effect.Effect<Receipt, NotFoundError>
  readonly cancel: (input: {
    id: string
    parentID: SessionSchema.ID
    location: Location.Ref
  }) => Effect.Effect<Receipt, NotFoundError>
  readonly get: (id: string) => Effect.Effect<Receipt, NotFoundError>
  readonly advance: (input: {
    id: string
    from: State
    to: State
    outcome?: Outcome
  }) => Effect.Effect<Receipt, NotFoundError | TransitionError>
  readonly requestCancel: (id: string) => Effect.Effect<Receipt, NotFoundError>
  readonly confirmCancel: (id: string) => Effect.Effect<Receipt, NotFoundError | TransitionError>
  readonly deliver: (input: { id: string; resultID: string }) => Effect.Effect<Receipt, NotFoundError | ConflictError>
  /** Adopts the original identity. Wakes only a pending input that has not crossed an effect boundary. */
  readonly recover: (id: string) => Effect.Effect<{ readonly receipt: Receipt; readonly wake: boolean }, NotFoundError | ConflictError>
  /** Closes a quiescent reservation. A known completion wins. An indeterminate effect stays uncertain. */
  readonly reconcile: (input: {
    id: string
    parentID: SessionSchema.ID
    location: Location.Ref
  }) => Effect.Effect<Receipt, NotFoundError>
  /** Stops live children of a session that is about to be removed. The delegation rows stay. */
  readonly retire: (sessionID: SessionSchema.ID) => Effect.Effect<void>
  /** Refuses new delegations. Inspection and cancellation of existing rows stay available. */
  readonly deactivate: () => Effect.Effect<void>
}

export class Service extends Context.Service<Service, Interface>()("@opencode/v2/SessionDelegation") {}

const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const database = yield* Database.Service
    const db = database.db
    const sessions = yield* SessionV2.Service
    const execution = yield* SessionExecution.Service
    const placementGuard = yield* SessionPlacementGuard.Service
    const events = yield* EventV2.Service
    const slots = yield* Semaphore.make(1)
    let accepting = true

    const byChild = (sessionID: SessionSchema.ID) =>
      db
        .select()
        .from(SessionDelegationTable)
        .where(eq(SessionDelegationTable.child_session_id, sessionID))
        .get()
        .pipe(Effect.orDie)

    const withinDeadline = (row: DelegationRow) =>
      Date.now() <= DelegationAuthority.effectiveDeadline(row.deadline, row.time_created)

    const authorize = (row: DelegationRow, rules: DelegationGate.Rules) => {
      if (!withinDeadline(row)) return false
      if (row.origin === "schedule") return true
      const live = DelegationAuthority.ceiling(rules.parent, rules.child, rules.location)
      const grants = (row.authority ?? []).filter((rule) => rule.effect === "allow")
      return grants.length > 0 && grants.every((rule) => DelegationAuthority.allowed(live, rule.action, rule.resource))
    }

    const disposePending = (
      sessionID: SessionSchema.ID,
      disposition: "blocked" | "skipped",
      reason: string,
    ) =>
      Effect.gen(function* () {
        const pending = yield* db
          .select()
          .from(SessionInputTable)
          .where(and(eq(SessionInputTable.session_id, sessionID), isNull(SessionInputTable.promoted_seq), isNull(SessionInputTable.disposition)))
          .all()
          .pipe(Effect.orDie)
        yield* Effect.forEach(
          pending,
          (row) =>
            SessionInput.dispose(db, events, {
              sessionID,
              id: SessionMessage.ID.make(row.id),
              disposition,
              reason,
            }),
          { discard: true },
        )
      })

    const blockPending = (sessionID: SessionSchema.ID) => disposePending(sessionID, "blocked", "delegation-authority")

    const read = (id: string) =>
      db.select().from(SessionDelegationTable).where(eq(SessionDelegationTable.id, id)).get().pipe(Effect.orDie)

    const parentRow = (parentID: SessionSchema.ID) =>
      db.select().from(SessionTable).where(eq(SessionTable.id, parentID)).get().pipe(Effect.orDie)

    const refusalFor = (input: OpenInput, parent: ParentRow) =>
      Effect.gen(function* () {
        if (parent.parent_id) return "depth" as const
        const parentIsChild = yield* db
          .select({ id: SessionDelegationTable.id })
          .from(SessionDelegationTable)
          .where(eq(SessionDelegationTable.child_session_id, parent.id))
          .get()
          .pipe(Effect.orDie)
        if (parentIsChild) return "depth" as const
        if (input.origin.type === "tool") {
          if (!input.agent || !DelegationAuthority.delegationAllowed(input.rules.parent, input.agent)) return "agent" as const
          const inputs = yield* db
            .select({ origin: SessionInputTable.origin })
            .from(SessionInputTable)
            .where(eq(SessionInputTable.session_id, parent.id))
            .all()
            .pipe(Effect.orDie)
          if (!DelegationAuthority.humanChain(inputs.map((row) => row.origin))) return "chain" as const
        }
        const rows = yield* db.select().from(SessionDelegationTable).all().pipe(Effect.orDie)
        const holding = rows.filter((row) => row.id !== input.id && DelegationAuthority.holdsSlot(row.state, row.outcome))
        if (holding.filter((row) => row.parent_session_id === input.parentID).length >= DelegationAuthority.ACTIVE_PER_PARENT)
          return "parent" as const
        if (holding.length >= DelegationAuthority.ACTIVE_AGGREGATE) return "aggregate" as const
        return undefined
      })

    const reserveLocked = (input: OpenInput) =>
      Effect.gen(function* () {
        const existing = yield* read(input.id)
        if (existing) {
          if (!sameIntent(existing, input)) return yield* new ConflictError({ id: input.id })
          return toReceipt(existing)
        }
        if (!accepting) return yield* new LimitError({ id: input.id, limit: "closed" })
        const parent = yield* parentRow(input.parentID)
        if (!parent) return yield* new NotFoundError({ id: input.id })
        if (!parentMatches(parent, input)) return yield* new ConflictError({ id: input.id })
        const taken = yield* db
          .select({ id: SessionDelegationTable.id })
          .from(SessionDelegationTable)
          .where(
            input.origin.type === "tool"
              ? and(
                  eq(SessionDelegationTable.origin, "tool"),
                  eq(SessionDelegationTable.parent_session_id, input.parentID),
                  eq(SessionDelegationTable.assistant_message_id, input.origin.assistantMessageID),
                  eq(SessionDelegationTable.tool_call_id, input.origin.toolCallID),
                )
              : and(
                  eq(SessionDelegationTable.origin, "schedule"),
                  eq(SessionDelegationTable.schedule_id, input.origin.scheduleID),
                  eq(SessionDelegationTable.run_id, input.origin.runID),
                ),
          )
          .get()
          .pipe(Effect.orDie)
        if (taken) return yield* new ConflictError({ id: input.id })
        const childTaken = yield* db
          .select({ id: SessionDelegationTable.id })
          .from(SessionDelegationTable)
          .where(eq(SessionDelegationTable.child_session_id, input.childID))
          .get()
          .pipe(Effect.orDie)
        if (childTaken) return yield* new ConflictError({ id: input.id })
        const refusal = yield* refusalFor(input, parent)
        if (refusal) return yield* new LimitError({ id: input.id, limit: refusal })
        const now = Date.now()
        const inserted = yield* db
          .insert(SessionDelegationTable)
          .values(rowFrom(input, parent, now))
          .onConflictDoNothing()
          .returning()
          .get()
          .pipe(Effect.orDie)
        if (!inserted) return yield* new ConflictError({ id: input.id })
        return toReceipt(inserted)
      })

    const linkLocked = (id: string) =>
      Effect.gen(function* () {
        const existing = yield* read(id)
        if (!existing) return yield* new NotFoundError({ id })
        if (existing.state !== "registered") return toReceipt(existing)
        const parent = yield* parentRow(existing.parent_session_id)
        if (!parent || !parentStill(parent, existing)) return yield* new ConflictError({ id })
        const created = yield* sessions
          .create({
            id: existing.child_session_id,
            exact: true,
            parentID: existing.parent_session_id,
            agent: existing.agent ? AgentV2.ID.make(existing.agent) : undefined,
            model: modelRef(existing.model),
            location: Location.Ref.make({
              directory: AbsolutePath.make(existing.directory),
              workspaceID: existing.workspace_id ? existing.workspace_id : undefined,
            }),
          })
          .pipe(Effect.result)
        if (created._tag === "Failure") return yield* new ConflictError({ id })
        const child = created.success
        if (
          child.parentID !== existing.parent_session_id ||
          child.projectID !== existing.project_id ||
          child.location.directory !== existing.directory ||
          (child.location.workspaceID ?? undefined) !== (existing.workspace_id ?? undefined) ||
          (child.agent ?? undefined) !== (existing.agent ?? undefined) ||
          !sameModel(child.model, existing.model)
        )
          return yield* new ConflictError({ id })
        const parentAfter = yield* parentRow(existing.parent_session_id)
        if (!parentAfter || !parentStill(parentAfter, existing)) return yield* new ConflictError({ id })
        const linked = yield* db
          .update(SessionDelegationTable)
          .set({ state: "linked", time_updated: Date.now() })
          .where(and(eq(SessionDelegationTable.id, id), eq(SessionDelegationTable.state, "registered")))
          .returning()
          .get()
          .pipe(Effect.orDie)
        if (linked) return toReceipt(linked)
        const current = yield* read(id)
        if (current && current.state !== "registered") return toReceipt(current)
        return yield* new ConflictError({ id })
      })

    const withParent = <A, E>(parentID: SessionSchema.ID, effect: Effect.Effect<A, E>) =>
      placementGuard.withLock(parentID, effect)

    const visible = (input: { id: string; parentID: SessionSchema.ID; location: Location.Ref }) =>
      Effect.gen(function* () {
        const row = yield* read(input.id)
        if (!row || row.parent_session_id !== input.parentID || row.directory !== input.location.directory)
          return yield* new NotFoundError({ id: input.id })
        if ((row.workspace_id ?? undefined) !== (input.location.workspaceID ?? undefined))
          return yield* new NotFoundError({ id: input.id })
        return toReceipt(row)
      })

    const describe = (receipt: Receipt) =>
      Effect.gen(function* () {
        const active = yield* execution.active
        const queued = yield* SessionInput.hasPending(db, receipt.childID, "steer")
        const waiting = queued ? true : yield* SessionInput.hasPending(db, receipt.childID, "queue")
        const assistant = (yield* latestAssistant(receipt.childID)) as AssistantRow | undefined
        const open = assistant ? openTools(assistant) : false
        const phase = classify(receipt, { active: active.has(receipt.childID), queued: waiting, open })
        return { phase, receipt }
      })

    const settleChild = (sessionID: SessionSchema.ID, interrupted: boolean) =>
      Effect.gen(function* () {
        const row = yield* byChild(sessionID)
        if (!row || row.state === "terminal") return
        if ((row.state === "registered" || row.state === "linked") && row.cancel_requested_at === null) return
        const queued = yield* SessionInput.hasPending(db, sessionID, "steer")
        const waiting = queued ? true : yield* SessionInput.hasPending(db, sessionID, "queue")
        const assistant = (yield* latestAssistant(sessionID)) as AssistantRow | undefined
        const open = assistant ? openTools(assistant) : false
        if (waiting || open) return
        const finish = assistant?.data.finish
        const failed = assistant?.data.error !== undefined || finish === "error"
        const completed = finish === "stop" || finish === "completed"
        const outcome = outcomeFor({ interrupted, cancel: row.cancel_requested_at !== null, failed, completed })
        if (!outcome) return
        const text = assistantText(assistant)
        const now = Date.now()
        yield* db
          .update(SessionDelegationTable)
          .set({
            state: "terminal",
            outcome,
            result_id: `res_${row.id}`,
            result_reason: reasonFor(outcome, { interrupted, failed }),
            result_output: limitOutput(row.child_session_id, text),
            result_message_id: assistant?.id ?? null,
            finished_at: now,
            time_updated: now,
          })
          .where(and(eq(SessionDelegationTable.id, row.id), ne(SessionDelegationTable.state, "terminal")))
          .run()
          .pipe(Effect.orDie)
      })

    const latestAssistant = (sessionID: SessionSchema.ID) =>
      db
        .select()
        .from(SessionMessageTable)
        .where(and(eq(SessionMessageTable.session_id, sessionID), eq(SessionMessageTable.type, "assistant")))
        .orderBy(desc(SessionMessageTable.seq))
        .limit(1)
        .get()
        .pipe(Effect.orDie)

    const evidenceFor = (sessionID: SessionSchema.ID) =>
      Effect.gen(function* () {
        const queued = yield* SessionInput.hasPending(db, sessionID, "steer")
        const pending = queued ? true : yield* SessionInput.hasPending(db, sessionID, "queue")
        const promoted = yield* db
          .select({ id: SessionInputTable.id })
          .from(SessionInputTable)
          .where(and(eq(SessionInputTable.session_id, sessionID), isNotNull(SessionInputTable.promoted_seq)))
          .limit(1)
          .get()
          .pipe(Effect.orDie)
        const assistant = (yield* latestAssistant(sessionID)) as AssistantRow | undefined
        const finish = assistant?.data.finish
        return {
          pending,
          open: assistant ? openTools(assistant) : false,
          completed: finish === "stop" || finish === "completed",
          effect: promoted !== undefined || assistant !== undefined,
          text: assistantText(assistant),
          messageID: assistant?.id,
        }
      })

    const closeReservation = (
      id: string,
      outcome: Outcome,
      reason: string,
      text: string,
      messageID: string | undefined,
    ) =>
      Effect.gen(function* () {
        const row = yield* read(id)
        if (!row || row.state === "terminal") return
        const now = Date.now()
        yield* db
          .update(SessionDelegationTable)
          .set({
            state: "terminal",
            outcome,
            result_id: `res_${row.id}`,
            result_reason: reason,
            result_output: limitOutput(row.child_session_id, text),
            result_message_id: messageID ?? null,
            finished_at: now,
            time_updated: now,
          })
          .where(and(eq(SessionDelegationTable.id, id), ne(SessionDelegationTable.state, "terminal")))
          .run()
          .pipe(Effect.orDie)
      })

    yield* DelegationGate.install({
      promote: (sessionID, rules) =>
        Effect.gen(function* () {
          const row = yield* byChild(sessionID)
          if (!row) return true
          if (row.cancel_requested_at !== null || row.state === "terminal") {
            yield* disposePending(sessionID, "skipped", "delegation-cancel")
            return false
          }
          if (authorize(row, rules)) return true
          yield* blockPending(sessionID)
          return false
        }),
      scope: (sessionID) =>
        Effect.gen(function* () {
          const row = yield* byChild(sessionID)
          return row ? (row.authority ?? []) : undefined
        }),
      tool: (input) =>
        Effect.gen(function* () {
          const row = yield* byChild(input.sessionID)
          if (!row) return true
          if (!input.declared || DelegationAuthority.blocked(input.action) || DelegationAuthority.blocked(input.name)) return false
          if (DelegationAuthority.outsideDirectory(row.directory, input.resource)) return false
          if (!authorize(row, input.rules)) return false
          if (!scheduleToolAllowed(row, input)) return false
          const live = DelegationAuthority.ceiling(input.rules.parent, input.rules.child, input.rules.location)
          if (row.origin === "schedule" && !ceilingSupplied(input.rules)) return true
          return DelegationAuthority.allowed(live, input.action, input.resource) && DelegationAuthority.allowed(row.authority ?? [], input.action, input.resource)
        }),
      noteStarted: (sessionID) =>
        Effect.gen(function* () {
          const row = yield* byChild(sessionID)
          if (!row || row.state !== "admitted") return
          yield* db
            .update(SessionDelegationTable)
            .set({ state: "started", time_updated: Date.now() })
            .where(and(eq(SessionDelegationTable.id, row.id), eq(SessionDelegationTable.state, "admitted")))
            .run()
            .pipe(Effect.orDie)
        }),
      noteSettled: (sessionID, input) => settleChild(sessionID, input.interrupted),
      continueDrain: (sessionID) =>
        Effect.gen(function* () {
          const row = yield* byChild(sessionID)
          if (!row || (row.cancel_requested_at === null && row.state !== "terminal")) return true
          yield* disposePending(sessionID, "skipped", "delegation-cancel")
          return false
        }),
    })

    return Service.of({
      reserve: (input) => slots.withPermits(1)(withParent(input.parentID, reserveLocked(input))),
      link: (id) =>
        Effect.gen(function* () {
          const existing = yield* read(id)
          if (!existing) return yield* new NotFoundError({ id })
          return yield* withParent(existing.parent_session_id, linkLocked(id))
        }),
      open: (input) =>
        slots.withPermits(1)(withParent(
          input.parentID,
          Effect.gen(function* () {
            const reserved = yield* reserveLocked(input)
            if (reserved.state !== "registered") return reserved
            return yield* linkLocked(input.id)
          }),
        )),
      get: (id) =>
        Effect.gen(function* () {
          const row = yield* read(id)
          if (!row) return yield* new NotFoundError({ id })
          return toReceipt(row)
        }),
      advance: (input) =>
        Effect.gen(function* () {
          if (nextState[input.from] !== input.to) return yield* new TransitionError({ id: input.id })
          if (input.to === "terminal" && !input.outcome) return yield* new TransitionError({ id: input.id })
          if (input.to !== "terminal" && input.outcome) return yield* new TransitionError({ id: input.id })
          const now = Date.now()
          const updated = yield* db
            .update(SessionDelegationTable)
            .set({
              state: input.to,
              outcome: input.outcome ?? null,
              finished_at: input.to === "terminal" ? now : null,
              time_updated: now,
            })
            .where(and(eq(SessionDelegationTable.id, input.id), eq(SessionDelegationTable.state, input.from)))
            .returning()
            .get()
            .pipe(Effect.orDie)
          if (updated) return toReceipt(updated)
          const current = yield* read(input.id)
          if (!current) return yield* new NotFoundError({ id: input.id })
          if (current.state === input.to && (current.outcome ?? undefined) === input.outcome) return toReceipt(current)
          return yield* new TransitionError({ id: input.id })
        }),
      requestCancel: (id) =>
        Effect.gen(function* () {
          const now = Date.now()
          const updated = yield* db
            .update(SessionDelegationTable)
            .set({ cancel_requested_at: now, time_updated: now })
            .where(
              and(
                eq(SessionDelegationTable.id, id),
                ne(SessionDelegationTable.state, "terminal"),
                isNull(SessionDelegationTable.cancel_requested_at),
              ),
            )
            .returning()
            .get()
            .pipe(Effect.orDie)
          if (updated) return toReceipt(updated)
          const current = yield* read(id)
          if (!current) return yield* new NotFoundError({ id })
          return toReceipt(current)
        }),
      confirmCancel: (id) =>
        Effect.gen(function* () {
          const now = Date.now()
          const updated = yield* db
            .update(SessionDelegationTable)
            .set({ state: "terminal", outcome: "cancelled", finished_at: now, time_updated: now })
            .where(
              and(
                eq(SessionDelegationTable.id, id),
                ne(SessionDelegationTable.state, "terminal"),
                isNotNull(SessionDelegationTable.cancel_requested_at),
              ),
            )
            .returning()
            .get()
            .pipe(Effect.orDie)
          if (updated) return toReceipt(updated)
          const current = yield* read(id)
          if (!current) return yield* new NotFoundError({ id })
          if (current.state === "terminal") return toReceipt(current)
          return yield* new TransitionError({ id })
        }),
      admit: (input) =>
        Effect.gen(function* () {
          const existing = yield* read(input.id)
          if (!existing) return yield* new NotFoundError({ id: input.id })
          if (existing.payload_hash !== Hash.sha256(input.payload)) return yield* new ConflictError({ id: input.id })
          if (existing.cancel_requested_at !== null || existing.state === "terminal") return toReceipt(existing)
          if (existing.state === "admitted" || existing.state === "started") return toReceipt(existing)
          if (existing.state !== "linked") return yield* new LimitError({ id: input.id, limit: "chain" })
          if (!authorize(existing, input.rules)) {
            if (!withinDeadline(existing)) return yield* new LimitError({ id: input.id, limit: "deadline" })
            return yield* new LimitError({ id: input.id, limit: "agent" })
          }
          const origin =
            existing.origin === "schedule"
              ? { type: "schedule" as const, scheduleID: existing.schedule_id!, runID: existing.run_id! }
              : { type: "delegation" as const, delegationID: existing.id }
          yield* sessions.prompt({
            id: SessionMessage.ID.make(existing.message_id),
            sessionID: existing.child_session_id,
            prompt: Prompt.make({ text: input.payload }),
            delivery: "steer",
            origin,
            resume: false,
          })
          return yield* withParent(existing.parent_session_id, Effect.gen(function* () {
            const advanced = yield* db
              .update(SessionDelegationTable)
              .set({ state: "admitted", time_updated: Date.now() })
              .where(and(eq(SessionDelegationTable.id, input.id), eq(SessionDelegationTable.state, "linked")))
              .returning()
              .get()
              .pipe(Effect.orDie)
            if (advanced) return toReceipt(advanced)
            const current = yield* read(input.id)
            if (!current) return yield* new NotFoundError({ id: input.id })
            return toReceipt(current)
          }))
        }),
      authorizePromotion: (input) =>
        Effect.gen(function* () {
          const row = yield* byChild(input.sessionID)
          if (!row) return true
          if (authorize(row, input.rules)) return true
          yield* blockPending(input.sessionID)
          return false
        }),
      authorizeTool: (input) =>
        Effect.gen(function* () {
          const row = yield* byChild(input.sessionID)
          if (!row) return true
          if (!input.declared || DelegationAuthority.blocked(input.action) || DelegationAuthority.blocked(input.name)) return false
          if (DelegationAuthority.outsideDirectory(row.directory, input.resource)) return false
          if (!authorize(row, input.rules)) return false
          if (!scheduleToolAllowed(row, input)) return false
          const live = DelegationAuthority.ceiling(input.rules.parent, input.rules.child, input.rules.location)
          if (row.origin === "schedule" && !ceilingSupplied(input.rules)) return true
          return DelegationAuthority.allowed(live, input.action, input.resource) && DelegationAuthority.allowed(row.authority ?? [], input.action, input.resource)
        }),
      inspect: (input) => visible(input),
      status: (input) =>
        Effect.gen(function* () {
          const receipt = yield* visible(input)
          return yield* describe(receipt)
        }),
      list: (input) =>
        Effect.gen(function* () {
          const rows = yield* db
            .select()
            .from(SessionDelegationTable)
            .where(
              and(
                eq(SessionDelegationTable.parent_session_id, input.parentID),
                eq(SessionDelegationTable.directory, input.location.directory),
              ),
            )
            .all()
            .pipe(Effect.orDie)
          const visibleRows = rows.filter(
            (row) => (row.workspace_id ?? undefined) === (input.location.workspaceID ?? undefined),
          )
          return yield* Effect.forEach(visibleRows, (row) => describe(toReceipt(row)))
        }),
      wait: (input) => visible(input),
      cancel: (input) =>
        Effect.gen(function* () {
          const receipt = yield* visible(input)
          if (receipt.state === "terminal") return receipt
          yield* withParent(input.parentID, Effect.gen(function* () {
            const now = Date.now()
            yield* db
              .update(SessionDelegationTable)
              .set({ cancel_requested_at: now, time_updated: now })
              .where(and(eq(SessionDelegationTable.id, receipt.id), isNull(SessionDelegationTable.cancel_requested_at)))
              .run()
              .pipe(Effect.orDie)
          }))
          yield* execution.interrupt(receipt.childID)
          yield* disposePending(receipt.childID, "skipped", "delegation-cancel")
          const active = yield* execution.active
          if (!active.has(receipt.childID)) yield* settleChild(receipt.childID, true)
          return yield* visible(input)
        }),
      recover: (id) =>
        Effect.gen(function* () {
          const row = yield* read(id)
          if (!row) return yield* new NotFoundError({ id })
          if (row.state === "terminal") return { receipt: toReceipt(row), wake: false }
          if (row.state === "registered") return { receipt: yield* linkLocked(id), wake: false }
          const evidence = yield* evidenceFor(row.child_session_id).pipe(Effect.result)
          if (evidence._tag === "Failure") return { receipt: toReceipt(row), wake: false }
          const current = yield* read(id)
          if (!current) return yield* new NotFoundError({ id })
          if (current.cancel_requested_at !== null || current.state === "terminal" || current.state === "linked")
            return { receipt: toReceipt(current), wake: false }
          const active = yield* execution.active
          const wake =
            !active.has(current.child_session_id) &&
            evidence.success.pending &&
            !evidence.success.effect &&
            withinDeadline(current)
          return { receipt: toReceipt(current), wake }
        }),
      reconcile: (input) =>
        Effect.gen(function* () {
          const receipt = yield* visible(input)
          if (receipt.state === "terminal") return receipt
          const active = yield* execution.active
          if (active.has(receipt.childID)) return receipt
          const evidence = yield* evidenceFor(receipt.childID).pipe(Effect.result)
          if (evidence._tag === "Failure" || evidence.success.open) return receipt
          yield* disposePending(receipt.childID, "skipped", "delegation-reconcile")
          if (evidence.success.completed) {
            yield* settleChild(receipt.childID, false)
            return yield* visible(input)
          }
          if (!evidence.success.effect) {
            yield* closeReservation(receipt.id, "cancelled", "cancelled", evidence.success.text, evidence.success.messageID)
            return yield* visible(input)
          }
          yield* closeReservation(receipt.id, "uncertain", "interrupted", evidence.success.text, evidence.success.messageID)
          return yield* visible(input)
        }),
      retire: (sessionID) =>
        Effect.gen(function* () {
          const rows = yield* db
            .select()
            .from(SessionDelegationTable)
            .where(or(eq(SessionDelegationTable.parent_session_id, sessionID), eq(SessionDelegationTable.child_session_id, sessionID)))
            .all()
            .pipe(Effect.orDie)
          yield* Effect.forEach(rows, (row) =>
            Effect.gen(function* () {
              if (row.state === "terminal") return
              const now = Date.now()
              yield* db
                .update(SessionDelegationTable)
                .set({ cancel_requested_at: now, time_updated: now })
                .where(and(eq(SessionDelegationTable.id, row.id), isNull(SessionDelegationTable.cancel_requested_at)))
                .run()
                .pipe(Effect.orDie)
              yield* execution.interrupt(row.child_session_id)
              yield* disposePending(row.child_session_id, "skipped", "delegation-retire")
              const active = yield* execution.active
              if (!active.has(row.child_session_id)) yield* settleChild(row.child_session_id, true)
            }), { discard: true })
        }),
      deactivate: () => Effect.sync(() => {
        accepting = false
      }),
      deliver: (input) =>
        Effect.gen(function* () {
          const now = Date.now()
          const updated = yield* db
            .update(SessionDelegationTable)
            .set({ result_id: input.resultID, delivered_at: now, time_updated: now })
            .where(
              and(
                eq(SessionDelegationTable.id, input.id),
                eq(SessionDelegationTable.state, "terminal"),
                isNull(SessionDelegationTable.delivered_at),
              ),
            )
            .returning()
            .get()
            .pipe(Effect.orDie)
          if (updated) return toReceipt(updated)
          const current = yield* read(input.id)
          if (!current) return yield* new NotFoundError({ id: input.id })
          if (current.state !== "terminal") return yield* new ConflictError({ id: input.id })
          if (current.result_id === input.resultID) return toReceipt(current)
          return yield* new ConflictError({ id: input.id })
        }),
    })
  }),
)

export const node = makeGlobalNode({
  service: Service,
  layer: layer.pipe(Layer.orDie),
  deps: [Database.node, SessionV2.node, SessionPlacementGuard.node, EventV2.node, SessionExecution.node],
})

type DelegationRow = typeof SessionDelegationTable.$inferSelect
type ParentRow = typeof SessionTable.$inferSelect

function ceilingSupplied(rules: DelegationGate.Rules) {
  return rules.parent.length > 0 || rules.child.length > 0 || rules.location.length > 0
}

function scheduleToolAllowed(
  row: DelegationRow,
  input: { readonly action: string; readonly resource: string },
) {
  if (row.origin !== "schedule") return true
  return DelegationAuthority.allowed(row.authority ?? [], input.action, input.resource)
}

function storedAuthority(input: OpenInput) {
  if (input.origin.type === "tool") return DelegationAuthority.ceiling(input.rules.parent, input.rules.child, input.rules.location)
  return DelegationAuthority.granted(input.rules.parent, input.rules.child, input.rules.location, input.grants ?? [])
}

function rowFrom(input: OpenInput, parent: ParentRow, now: number) {
  return {
    id: input.id,
    origin: input.origin.type,
    parent_session_id: input.parentID,
    assistant_message_id: input.origin.type === "tool" ? input.origin.assistantMessageID : null,
    tool_call_id: input.origin.type === "tool" ? input.origin.toolCallID : null,
    schedule_id: input.origin.type === "schedule" ? input.origin.scheduleID : null,
    run_id: input.origin.type === "schedule" ? input.origin.runID : null,
    child_session_id: input.childID,
    message_id: input.messageID,
    project_id: parent.project_id,
    directory: parent.directory,
    workspace_id: parent.workspace_id,
    placement_kind: parent.placement_kind,
    placement_key: parent.placement_key,
    placement_revision: parent.placement_revision,
    agent: input.agent ?? null,
    model: input.model
      ? { id: input.model.id, providerID: input.model.providerID, variant: input.model.variant }
      : null,
    mode: input.mode,
    deadline: input.deadline,
    payload_hash: Hash.sha256(input.payload),
    authority: storedAuthority(input) as DelegationRow["authority"],
    state: "registered" as const,
    time_created: now,
    time_updated: now,
  }
}

function parentMatches(parent: ParentRow, input: OpenInput) {
  if (parent.time_archived) return false
  if (parent.directory !== input.location.directory) return false
  if ((parent.workspace_id ?? undefined) !== (input.location.workspaceID ?? undefined)) return false
  if (parent.placement_kind) {
    return (
      input.placement?.kind === parent.placement_kind &&
      (input.placement.key ?? undefined) === (parent.placement_key ?? undefined) &&
      input.placement.revision === parent.placement_revision
    )
  }
  return input.placement === undefined && parent.placement_revision === 0
}

function parentStill(parent: ParentRow, row: DelegationRow) {
  return (
    !parent.time_archived &&
    parent.directory === row.directory &&
    parent.project_id === row.project_id &&
    (parent.workspace_id ?? null) === (row.workspace_id ?? null) &&
    (parent.placement_kind ?? null) === (row.placement_kind ?? null) &&
    (parent.placement_key ?? null) === (row.placement_key ?? null) &&
    parent.placement_revision === row.placement_revision
  )
}

function sameIntent(row: DelegationRow, input: OpenInput) {
  const originMatches =
    input.origin.type === "tool"
      ? row.origin === "tool" &&
        row.assistant_message_id === input.origin.assistantMessageID &&
        row.tool_call_id === input.origin.toolCallID &&
        row.parent_session_id === input.parentID
      : row.origin === "schedule" &&
        row.schedule_id === input.origin.scheduleID &&
        row.run_id === input.origin.runID &&
        row.parent_session_id === input.parentID
  return (
    originMatches &&
    row.child_session_id === input.childID &&
    row.message_id === input.messageID &&
    row.directory === input.location.directory &&
    (row.workspace_id ?? undefined) === (input.location.workspaceID ?? undefined) &&
    (row.agent ?? undefined) === (input.agent ?? undefined) &&
    sameModel(input.model, row.model) &&
    row.mode === input.mode &&
    row.deadline === input.deadline &&
    row.payload_hash === Hash.sha256(input.payload) &&
    JSON.stringify(row.authority ?? []) ===
      JSON.stringify(
        storedAuthority(input),
      ) &&
    placementMatches(row, input.placement)
  )
}

function placementMatches(row: DelegationRow, placement: Placement | undefined) {
  if (!row.placement_kind) return placement === undefined
  return (
    placement?.kind === row.placement_kind &&
    (placement.key ?? undefined) === (row.placement_key ?? undefined) &&
    placement.revision === row.placement_revision
  )
}

function modelRef(model: { id: string; providerID: string; variant?: string } | null) {
  if (!model) return undefined
  return ModelV2.Ref.make({
    id: ModelV2.ID.make(model.id),
    providerID: ProviderV2.ID.make(model.providerID),
    variant: model.variant ? ModelV2.VariantID.make(model.variant) : undefined,
  })
}

function sameModel(
  model: { id: string; providerID: string; variant?: string } | null | undefined,
  stored: { id: string; providerID: string; variant?: string } | null | undefined,
) {
  if (!model && !stored) return true
  if (!model || !stored) return false
  return model.id === stored.id && model.providerID === stored.providerID && (model.variant ?? undefined) === (stored.variant ?? undefined)
}

type AssistantRow = {
  readonly id: string
  readonly data: {
    readonly finish?: string
    readonly error?: unknown
    readonly content?: ReadonlyArray<{ readonly type?: string; readonly text?: string; readonly state?: { readonly status?: string } }>
  }
}

function classify(receipt: Receipt, evidence: { readonly active: boolean; readonly queued: boolean; readonly open: boolean }): Phase {
  if (receipt.state === "terminal") return "terminal"
  if (receipt.cancelRequestedAt !== undefined) return "cancel_requested"
  if (evidence.active) return "active"
  if (evidence.queued) return "queued"
  if (evidence.open || receipt.state === "started") return "progress"
  return "admitted"
}

function outcomeFor(input: { readonly interrupted: boolean; readonly cancel: boolean; readonly failed: boolean; readonly completed: boolean }) {
  if (input.completed && !input.failed) return "success" as const
  if (input.failed) return "failure" as const
  if (input.cancel) return "cancelled" as const
  if (input.interrupted) return "uncertain" as const
  return undefined
}

function reasonFor(outcome: Outcome, input: { readonly interrupted: boolean; readonly failed: boolean }) {
  if (outcome === "success") return "completed"
  if (outcome === "failure") return "provider-error"
  if (outcome === "cancelled") return "cancelled"
  if (input.interrupted) return "interrupted"
  return "uncertain"
}

function openTools(message: { readonly data: { readonly content?: ReadonlyArray<{ readonly type?: string; readonly state?: { readonly status?: string } }> } }) {
  return (message.data.content ?? []).some(
    (part) => part.type === "tool" && (part.state?.status === "pending" || part.state?.status === "running"),
  )
}

function assistantText(message: { readonly data: { readonly content?: ReadonlyArray<{ readonly type?: string; readonly text?: string }> } } | undefined) {
  return (message?.data.content ?? [])
    .filter((part) => part.type === "text" && part.text)
    .map((part) => part.text)
    .join("\n")
}

function limitOutput(childID: string, text: string) {
  const body = `Delegated child ${childID} tool data:\n${text}`
  if (body.length <= RESULT_LIMIT) return body
  return `${body.slice(0, RESULT_LIMIT)}\n[truncated]`
}

function toReceipt(row: DelegationRow): Receipt {
  const origin: Origin =
    row.origin === "tool"
      ? { type: "tool", assistantMessageID: row.assistant_message_id!, toolCallID: row.tool_call_id! }
      : { type: "schedule", scheduleID: row.schedule_id!, runID: row.run_id! }
  return {
    id: row.id,
    state: row.state,
    parentID: row.parent_session_id,
    childID: row.child_session_id,
    messageID: SessionMessage.ID.make(row.message_id),
    origin,
    mode: row.mode,
    deadline: row.deadline,
    payloadHash: row.payload_hash,
    authority: row.authority ?? [],
    agent: row.agent ? AgentV2.ID.make(row.agent) : undefined,
    model: row.model
      ? {
          id: ModelV2.ID.make(row.model.id),
          providerID: row.model.providerID as ModelV2.Ref["providerID"],
          variant: row.model.variant ? ModelV2.VariantID.make(row.model.variant) : undefined,
        }
      : undefined,
    placementRevision: row.placement_revision,
    outcome: row.outcome ?? undefined,
    resultID: row.result_id ?? undefined,
    resultReason: row.result_reason ?? undefined,
    resultOutput: row.result_output ?? undefined,
    resultMessageID: row.result_message_id ?? undefined,
    cancelRequestedAt: row.cancel_requested_at ?? undefined,
    finishedAt: row.finished_at ?? undefined,
    deliveredAt: row.delivered_at ?? undefined,
  }
}
