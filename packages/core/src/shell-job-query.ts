export * as ShellJobQuery from "./shell-job-query"

import { Effect } from "effect"
import { ToolFailure } from "@opencode-ai/llm"
import { ShellJobDelivery } from "./shell-job-delivery"
import { ShellJobReceipt } from "./shell-job-receipt"

export type View = {
  readonly id: string
  readonly state: ShellJobReceipt.State
  readonly output: string
  readonly reason?: string
  readonly phrase?: string
  readonly cancelRequested: boolean
}

export const read = (directory: string, id: string, sessionID: string, location: string) =>
  Effect.gen(function* () {
    const receipt = yield* visible(directory, id, sessionID, location)
    return view(receipt, yield* text(directory, id))
  })

export const cancel = (
  directory: string,
  id: string,
  sessionID: string,
  location: string,
  stop: (directory: string, id: string) => Effect.Effect<ShellJobReceipt.Receipt | undefined>,
) =>
  Effect.gen(function* () {
    yield* visible(directory, id, sessionID, location)
    yield* stop(directory, id)
    const receipt = yield* ShellJobReceipt.get(directory, id, Date.now())
    if (!receipt) return yield* Effect.fail(new ToolFailure({ message: ShellJobDelivery.REFUSAL }))
    return view(receipt, yield* text(directory, id))
  })

const visible = (directory: string, id: string, sessionID: string, location: string) =>
  Effect.gen(function* () {
    const receipt = yield* ShellJobReceipt.get(directory, id, Date.now())
    if (!receipt || !ShellJobDelivery.owns(receipt, sessionID, location))
      return yield* Effect.fail(new ToolFailure({ message: ShellJobDelivery.REFUSAL }))
    return receipt
  })

const text = (directory: string, id: string) =>
  ShellJobReceipt.readOutput(directory, id).pipe(Effect.map((bytes) => new TextDecoder().decode(bytes)))

const view = (receipt: ShellJobReceipt.Receipt, output: string): View => ({
  id: receipt.id,
  state: receipt.state,
  output,
  ...(receipt.reason ? { reason: receipt.reason } : {}),
  ...(receipt.state === "uncertain" ? { phrase: ShellJobDelivery.UNCERTAIN_PHRASE } : {}),
  cancelRequested: receipt.cancelRequestedAt !== undefined,
})
