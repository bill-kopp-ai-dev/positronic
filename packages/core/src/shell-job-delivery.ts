export * as ShellJobDelivery from "./shell-job-delivery"

import { readFile, writeFile } from "fs/promises"
import path from "path"
import { Effect } from "effect"
import { ShellJobReceipt } from "./shell-job-receipt"

/** Shown to the owner when the outcome cannot be proved. The command is not launched again. */
export const UNCERTAIN_PHRASE = "A execução pode ter tido efeito e não será relançada."

export const REFUSAL = "Shell job is not available to this session."

export type Delivery = {
  readonly toolCallID: string
  readonly sessionID?: string
  readonly state: ShellJobReceipt.State
  readonly reason?: string
  readonly output: string
  readonly phrase?: string
}

const terminal = new Set<ShellJobReceipt.State>(["completed", "error", "cancelled", "uncertain"])

export const pathFor = (directory: string, id: string) => path.join(directory, `${id}.delivered`)

/** Writes the session record for this tool-call once. A second call leaves the first file in place. */
export const attach = (directory: string, receipt: ShellJobReceipt.Receipt) =>
  Effect.promise(async () => {
    if (!terminal.has(receipt.state)) return "skipped" as const
    // A schedule owner has no session part. The run history is the record.
    if (receipt.owner.type !== "session") return "skipped" as const
    const file = pathFor(directory, receipt.id)
    const output = await readFile(path.join(directory, `${receipt.id}.out`), "utf8").catch(() => "")
    const body: Delivery = {
      toolCallID: receipt.toolCallID,
      ...(receipt.owner.type === "session" ? { sessionID: receipt.owner.sessionID } : {}),
      state: receipt.state,
      ...(receipt.reason ? { reason: receipt.reason } : {}),
      output,
      ...(receipt.state === "uncertain" ? { phrase: UNCERTAIN_PHRASE } : {}),
    }
    try {
      await writeFile(file, JSON.stringify(body), { flag: "wx", mode: 0o600 })
      return "created" as const
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") return "kept" as const
      throw error
    }
  })

export const read = (directory: string, id: string) =>
  Effect.promise(async () => {
    const text = await readFile(pathFor(directory, id), "utf8").catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return undefined
      throw error
    })
    if (text === undefined) return undefined
    return JSON.parse(text) as Delivery
  })

export const owns = (receipt: ShellJobReceipt.Receipt, sessionID: string, location: string) =>
  receipt.owner.type === "session" && receipt.owner.sessionID === sessionID && receipt.location === location
