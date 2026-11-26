export * as DelegationTool from "./delegation"

import { Effect, Layer, Schema } from "effect"
import { AgentV2 } from "../agent"
import { makeLocationNode } from "../effect/app-node"
import { Hash } from "../util/hash"
import type { Location } from "../location"
import { SessionV2 } from "../session"
import * as DelegationAuthority from "../session/delegation-authority"
import { SessionDelegation } from "../session/delegation"
import { SessionExecution } from "../session/execution"
import { SessionMessage } from "../session/message"
import { ToolRegistry } from "./registry"
import { Tool } from "./tool"
import { Tools } from "./tools"

export const name = "task"
export const waitName = "task_wait"
/** Interactive wait when the caller does not ask for an early handle. */
export const DEFAULT_WAIT_MS = 60_000
/** Upper bound for one wait. The child keeps its own 30-minute execution deadline. */
export const MAX_WAIT_MS = 10 * 60 * 1_000

const Input = Schema.Struct({
  prompt: Schema.String.annotate({ description: "Task for the child session" }),
  agent: Schema.String.annotate({ description: "Eligible agent to run the child" }),
  background: Schema.Literal(true)
    .pipe(Schema.optional)
    .annotate({
      description:
        "Return after durable admission. Omit it to wait. A later task_wait only observes; it does not cancel.",
    }),
  timeout: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1), Schema.isLessThanOrEqualTo(MAX_WAIT_MS))
    .pipe(Schema.optional)
    .annotate({
      description: `Sync wait in milliseconds. Defaults to ${DEFAULT_WAIT_MS} and may not exceed ${MAX_WAIT_MS}. Expiry returns the observed state and requests cancel. Ignored when background is true.`,
    }),
  deadline: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1), Schema.isLessThanOrEqualTo(DelegationAuthority.ABSOLUTE_MS))
    .pipe(Schema.optional)
    .annotate({
      description: `Child execution budget in milliseconds from admission. The absolute cap is ${DelegationAuthority.ABSOLUTE_MS}.`,
    }),
})

const WaitInput = Schema.Struct({
  id: Schema.String.annotate({ description: "Delegation id returned by task" }),
  timeout: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1), Schema.isLessThanOrEqualTo(MAX_WAIT_MS))
    .pipe(Schema.optional)
    .annotate({
      description: `How long to observe, in milliseconds. Defaults to ${DEFAULT_WAIT_MS}. Expiry returns the observed state and does not cancel.`,
    }),
})

const Output = Schema.Struct({
  id: Schema.String,
  childID: Schema.String,
  state: Schema.Literals(["registered", "linked", "admitted", "started", "terminal"]),
  outcome: Schema.Literals(["success", "failure", "cancelled", "uncertain"]).pipe(Schema.optional),
  cancelRequested: Schema.Boolean,
  wait: Schema.Literals(["pending", "expired", "done"]),
  phase: Schema.Literals(["admitted", "progress", "active", "queued", "cancel_requested", "terminal"]),
  resultID: Schema.String.pipe(Schema.optional),
  reason: Schema.String.pipe(Schema.optional),
  output: Schema.String.pipe(Schema.optional),
})

type Output = typeof Output.Type

const described = `Delegate one task to an eligible agent in this session's project and location. The default waits up to ${DEFAULT_WAIT_MS} ms. When that wait expires, or the wait is interrupted, the child is asked to cancel and the tool returns the observed state. Set background true to return as soon as the child and its first prompt are durable. Admitted means the prompt is stored and execution has not entered the runner, including when wake has not been processed. Started means the runner has entered. A later task_wait only observes. The child's absolute deadline is ${DelegationAuthority.ABSOLUTE_MS} ms in both modes.`

const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const tools = yield* Tools.Service
    const delegation = yield* SessionDelegation.Service
    const sessions = yield* SessionV2.Service
    const agents = yield* AgentV2.Service
    const execution = yield* SessionExecution.Service

    const observed = (input: { id: string; parentID: SessionV2.ID; location: Location.Ref }) =>
      delegation.wait(input).pipe(Effect.mapError(() => new Tool.Failure({ message: "Delegation was not found" })))

    const poll = (input: {
      id: string
      parentID: SessionV2.ID
      location: Location.Ref
      timeout: number
      cancelOnExpiry: boolean
    }) =>
      Effect.gen(function* () {
        const until = Date.now() + input.timeout
        while (true) {
          const receipt = yield* observed(input)
          if (receipt.state === "terminal") return view(receipt, "done")
          if (Date.now() >= until) {
            const current = input.cancelOnExpiry ? yield* delegation.cancel(input).pipe(Effect.orDie) : receipt
            return view(current, "expired")
          }
          yield* Effect.sleep("15 millis")
        }
      })

    const launch = (input: {
      prompt: string
      agent: string
      background?: true
      timeout?: number
      deadline?: number
      parentID: SessionV2.ID
      assistantMessageID: SessionMessage.ID
      toolCallID: string
    }, restore: <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>) =>
      Effect.gen(function* () {
        const parent = yield* sessions.get(input.parentID).pipe(Effect.mapError(() => refused("chain")))
        const parentAgent = parent.agent ? yield* agents.get(parent.agent) : undefined
        const childAgent = yield* agents.get(AgentV2.ID.make(input.agent))
        const now = Date.now()
        const budget = Math.min(input.deadline ?? DelegationAuthority.ABSOLUTE_MS, DelegationAuthority.ABSOLUTE_MS)
        const identity = ids(input.parentID, input.assistantMessageID, input.toolCallID)
        const previous = yield* delegation.get(identity.id).pipe(
          Effect.catchTag("SessionDelegation.NotFoundError", () => Effect.succeed(undefined)),
        )
        const receipt = yield* delegation
          .open({
            ...identity,
            parentID: input.parentID,
            origin: {
              type: "tool",
              assistantMessageID: input.assistantMessageID,
              toolCallID: input.toolCallID,
            },
            location: parent.location,
            agent: AgentV2.ID.make(input.agent),
            model: parent.model,
            mode: input.background ? "background" : "sync",
            deadline: previous && (input.deadline === undefined || previous.deadline === now + budget) ? previous.deadline : now + budget,
            payload: input.prompt,
            rules: {
              parent: parentAgent?.permissions ?? [],
              child: childAgent?.permissions ?? [],
              location: [],
            },
          })
          .pipe(Effect.mapError((error) => refused(error._tag === "SessionDelegation.LimitError" ? error.limit : "conflict")))
        const admitted = yield* delegation
          .admit({ id: receipt.id, payload: input.prompt, rules: {
            parent: parentAgent?.permissions ?? [],
            child: childAgent?.permissions ?? [],
            location: [],
          } })
          .pipe(Effect.mapError((error) => refused(error._tag === "SessionDelegation.LimitError" ? error.limit : "conflict")))
        const followed = yield* delegation
          .recover(admitted.id)
          .pipe(Effect.mapError(() => refused("conflict")))
        if (followed.wake) yield* execution.wake(followed.receipt.childID)
        if (input.background) return view(followed.receipt, "pending")
        return yield* Effect.onInterrupt(
          restore(
            poll({
              id: followed.receipt.id,
              parentID: input.parentID,
              location: parent.location,
              timeout: input.timeout ?? DEFAULT_WAIT_MS,
              cancelOnExpiry: true,
            }),
          ),
          () => delegation.cancel({ id: admitted.id, parentID: input.parentID, location: parent.location }).pipe(Effect.ignore),
        )
      })

    yield* tools
      .register({
        [name]: Tool.withPermission(
          Tool.make({
            description: described,
            input: Input,
            output: Output,
            toModelOutput: ({ output }) => [{ type: "text", text: modelText(output) }],
            execute: (input, context) =>
              Effect.uninterruptibleMask((restore) =>
                launch(
                  { ...input, parentID: context.sessionID, assistantMessageID: context.assistantMessageID, toolCallID: context.toolCallID },
                  restore,
                ),
              ),
          }),
          "delegation",
        ),
        [waitName]: Tool.withPermission(
          Tool.make({
            description:
              "Observe one delegation owned by this session. Expiry returns the observed state and does not cancel or start execution.",
            input: WaitInput,
            output: Output,
            toModelOutput: ({ output }) => [{ type: "text", text: modelText(output) }],
            execute: (input, context) =>
              Effect.gen(function* () {
                const parent = yield* sessions.get(context.sessionID).pipe(Effect.mapError(() => new Tool.Failure({ message: "Delegation was not found" })))
                return yield* poll({
                  id: input.id,
                  parentID: context.sessionID,
                  location: parent.location,
                  timeout: input.timeout ?? DEFAULT_WAIT_MS,
                  cancelOnExpiry: false,
                })
              }),
          }),
          "delegation",
        ),
      })
      .pipe(Effect.orDie)
  }),
)

export const node = makeLocationNode({
  name: "tool/delegation",
  layer,
  deps: [ToolRegistry.node, SessionDelegation.node, SessionV2.node, AgentV2.node, SessionExecution.node],
})

function view(receipt: SessionDelegation.Receipt, wait: Output["wait"]): Output {
  const phase = receipt.state === "terminal" ? "terminal" : receipt.cancelRequestedAt ? "cancel_requested" : receipt.state === "started" ? "progress" : "admitted"
  return {
    id: receipt.id,
    childID: receipt.childID,
    state: receipt.state,
    ...(receipt.outcome ? { outcome: receipt.outcome } : {}),
    cancelRequested: receipt.cancelRequestedAt !== undefined,
    wait,
    phase,
    ...(receipt.resultID ? { resultID: receipt.resultID, reason: receipt.resultReason, output: receipt.resultOutput } : {}),
  }
}

function modelText(output: Output) {
  const outcome = output.outcome ? ` ${output.outcome}` : ""
  const cancel = output.cancelRequested ? " Cancel was requested." : ""
  return `Delegation ${output.id} for ${output.childID} is ${output.state}${outcome}. Wait ${output.wait}.${cancel}${output.output ? `\n${output.output}` : ""}`
}

function refused(reason: string) {
  return new Tool.Failure({ message: `Delegation refused: ${reason}` })
}

function ids(parentID: string, assistantMessageID: string, toolCallID: string) {
  const digest = Hash.sha256(`${parentID}\0${assistantMessageID}\0${toolCallID}`)
  return {
    id: `del_${digest.slice(0, 32)}`,
    childID: SessionV2.ID.make(`ses_${digest.slice(0, 24)}`),
    messageID: SessionMessage.ID.make(`msg_${digest.slice(0, 24)}`),
  }
}
