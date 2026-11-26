export * as SessionDelegation from "./delegation"

import { Context, Effect, Layer, Schema } from "effect"
import { and, eq, isNotNull, isNull, ne } from "drizzle-orm"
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
import { SessionDelegationTable, SessionTable } from "./sql"
import { SessionV2 } from "../session"

/**
 * The delegation row is the authority for one child task. Session replay and
 * `parent_id` do not rebuild it, and deleting a session does not remove it.
 * Schedule children that predate this table stay on their original run receipts.
 */

export const states = ["registered", "linked", "admitted", "started", "terminal"] as const
export type State = (typeof states)[number]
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
  readonly agent?: AgentV2.ID
  readonly model?: ModelV2.Ref
  readonly placementRevision: number
  readonly outcome?: Outcome
  readonly resultID?: string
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

export class ConflictError extends Schema.TaggedErrorClass<ConflictError>()("SessionDelegation.ConflictError", {
  id: Schema.String,
}) {}

export class TransitionError extends Schema.TaggedErrorClass<TransitionError>()("SessionDelegation.TransitionError", {
  id: Schema.String,
}) {}

export interface Interface {
  readonly open: (input: OpenInput) => Effect.Effect<Receipt, NotFoundError | ConflictError>
  readonly reserve: (input: OpenInput) => Effect.Effect<Receipt, NotFoundError | ConflictError>
  readonly link: (id: string) => Effect.Effect<Receipt, NotFoundError | ConflictError>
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
}

export class Service extends Context.Service<Service, Interface>()("@opencode/v2/SessionDelegation") {}

const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const database = yield* Database.Service
    const db = database.db
    const sessions = yield* SessionV2.Service
    const placementGuard = yield* SessionPlacementGuard.Service

    const read = (id: string) =>
      db.select().from(SessionDelegationTable).where(eq(SessionDelegationTable.id, id)).get().pipe(Effect.orDie)

    const parentRow = (parentID: SessionSchema.ID) =>
      db.select().from(SessionTable).where(eq(SessionTable.id, parentID)).get().pipe(Effect.orDie)

    const reserveLocked = (input: OpenInput) =>
      Effect.gen(function* () {
        const existing = yield* read(input.id)
        if (existing) {
          if (!sameIntent(existing, input)) return yield* new ConflictError({ id: input.id })
          return toReceipt(existing)
        }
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

    return Service.of({
      reserve: (input) => withParent(input.parentID, reserveLocked(input)),
      link: (id) =>
        Effect.gen(function* () {
          const existing = yield* read(id)
          if (!existing) return yield* new NotFoundError({ id })
          return yield* withParent(existing.parent_session_id, linkLocked(id))
        }),
      open: (input) =>
        withParent(
          input.parentID,
          Effect.gen(function* () {
            const reserved = yield* reserveLocked(input)
            if (reserved.state !== "registered") return reserved
            return yield* linkLocked(input.id)
          }),
        ),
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
  deps: [Database.node, SessionV2.node, SessionPlacementGuard.node],
})

type DelegationRow = typeof SessionDelegationTable.$inferSelect
type ParentRow = typeof SessionTable.$inferSelect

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
    cancelRequestedAt: row.cancel_requested_at ?? undefined,
    finishedAt: row.finished_at ?? undefined,
    deliveredAt: row.delivered_at ?? undefined,
  }
}
