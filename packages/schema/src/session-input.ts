export * as SessionInput from "./session-input"

import { Schema } from "effect"
import { optional } from "./schema"
import { Prompt } from "./prompt"
import { DateTimeUtcFromMillis, NonNegativeInt } from "./schema"
import { SessionDelivery } from "./session-delivery"
import { SessionID } from "./session-id"
import { SessionMessage } from "./session-message"

export const Origin = Schema.Union([
  Schema.Struct({ type: Schema.Literal("human") }),
  Schema.Struct({ type: Schema.Literal("schedule"), scheduleID: Schema.String, runID: Schema.String }),
  Schema.Struct({ type: Schema.Literal("delegation"), delegationID: Schema.String }),
  Schema.Struct({
    type: Schema.Literal("goal"),
    goalID: Schema.String,
    decisionID: Schema.String,
    revision: Schema.Number,
  }),
]).annotate({ identifier: "SessionInput.Origin" })
export type Origin = Schema.Schema.Type<typeof Origin>

export const Disposition = Schema.Literals(["blocked", "skipped"])
export type Disposition = Schema.Schema.Type<typeof Disposition>

export const Delivery = SessionDelivery.Delivery
export type Delivery = SessionDelivery.Delivery

export interface Admitted extends Schema.Schema.Type<typeof Admitted> {}
export const Admitted = Schema.Struct({
  admittedSeq: NonNegativeInt,
  id: SessionMessage.ID,
  sessionID: SessionID,
  prompt: Prompt,
  delivery: Delivery,
  origin: Origin.pipe(optional),
  disposition: Disposition.pipe(optional),
  timeCreated: DateTimeUtcFromMillis,
  promotedSeq: NonNegativeInt.pipe(optional),
}).annotate({ identifier: "SessionInput.Admitted" })
