export * as ShellJobReceipt from "./shell-job-receipt"

import { randomBytes } from "crypto"
import { mkdir, readFile, readdir, rename, rm, writeFile } from "fs/promises"
import path from "path"
import { Effect } from "effect"
import { Global } from "./global"
import { ToolOutputStore } from "./tool-output-store"
import { Hash } from "./util/hash"

/** Where the receipts of the shell jobs live. One directory per host. */
export const directory = () => path.join(Global.Path.tmp, "shell-jobs")

/** Terminal jobs leave ordinary listings after one day and stay readable by ID for seven days. */
export const LIST_RETENTION_MS = 24 * 60 * 60 * 1000
export const ID_RETENTION_MS = 7 * 24 * 60 * 60 * 1000

export const states = ["reserved", "running", "completed", "error", "cancelled", "uncertain"] as const
export type State = (typeof states)[number]

export type Owner =
  | { readonly type: "session"; readonly sessionID: string }
  | { readonly type: "schedule"; readonly scheduleID: string; readonly runID: string }

export type Receipt = {
  readonly id: string
  readonly owner: Owner
  readonly location: string
  readonly toolCallID: string
  readonly commandHash: string
  readonly state: State
  readonly reservedAt: number
  readonly startedAt?: number
  readonly completedAt?: number
  readonly pid?: number
  readonly identity?: string
  readonly cancelRequestedAt?: number
  readonly reason?: string
  readonly exitCode?: number
  readonly authorization: { readonly action: "bash"; readonly granted: true }
}

export type ReserveInput = {
  readonly id: string
  readonly owner: Owner
  readonly location: string
  readonly toolCallID: string
  readonly command: string
  readonly now: number
}

export class ConflictError extends Error {
  readonly _tag = "ShellJobReceiptConflict"
}

export class TransitionError extends Error {
  readonly _tag = "ShellJobReceiptTransition"
}

const terminal = new Set<State>(["completed", "error", "cancelled", "uncertain"])

const allowed: Record<State, readonly State[]> = {
  reserved: ["running", "uncertain"],
  running: ["completed", "error", "cancelled", "uncertain"],
  completed: [],
  error: [],
  cancelled: [],
  uncertain: [],
}

export const reserve = (directory: string, input: ReserveInput) =>
  Effect.promise(() =>
    locked(directory, async () => {
      const existing = await readRecord(directory, input.id)
      const commandHash = Hash.sha256(input.command)
      if (!existing) {
        const receipt = {
          id: input.id,
          owner: input.owner,
          location: input.location,
          toolCallID: input.toolCallID,
          commandHash,
          state: "reserved" as const,
          reservedAt: input.now,
          authorization: { action: "bash" as const, granted: true as const },
        }
        await writeRecord(directory, receipt, input.command)
        return receipt
      }
      if (!sameIntent(existing.receipt, input, commandHash) || existing.command !== input.command)
        throw new ConflictError(`shell job ${input.id} is already reserved for a different intent`)
      return existing.receipt
    }),
  )

export const transition = (
  directory: string,
  id: string,
  state: State,
  now: number,
  extra?: { readonly reason?: string; readonly exitCode?: number },
) =>
  Effect.promise(() =>
    locked(directory, async () => {
      const existing = await readRecord(directory, id)
      if (!existing) throw new TransitionError(`shell job ${id} does not exist`)
      if (existing.receipt.state === state) return existing.receipt
      if (!allowed[existing.receipt.state].includes(state))
        throw new TransitionError(`shell job ${id} cannot move from ${existing.receipt.state} to ${state}`)
      const receipt = {
        ...existing.receipt,
        state,
        ...(extra?.reason ? { reason: extra.reason } : {}),
        ...(extra?.exitCode === undefined ? {} : { exitCode: extra.exitCode }),
        ...(state === "running" ? { startedAt: existing.receipt.startedAt ?? now } : {}),
        ...(terminal.has(state) ? { completedAt: existing.receipt.completedAt ?? now } : {}),
      }
      await writeRecord(directory, receipt, existing.command)
      return receipt
    }),
  )

export const note = (
  directory: string,
  id: string,
  patch: { readonly pid?: number; readonly identity?: string; readonly cancelRequestedAt?: number; readonly reason?: string },
) =>
  Effect.promise(() =>
    locked(directory, async () => {
      const existing = await readRecord(directory, id)
      if (!existing) throw new TransitionError(`shell job ${id} does not exist`)
      const receipt = { ...existing.receipt, ...patch }
      await writeRecord(directory, receipt, existing.command)
      return receipt
    }),
  )

export const get = (directory: string, id: string, now: number) =>
  Effect.promise(async () => {
    const existing = await readRecord(directory, id)
    if (!existing) return undefined
    if (expired(existing.receipt, now, ID_RETENTION_MS)) return undefined
    return existing.receipt
  })

export const list = (directory: string, now: number) =>
  Effect.promise(async () => {
    const names = await readdir(directory).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return []
      throw error
    })
    const receipts: Receipt[] = []
    for (const name of names) {
      if (!name.endsWith(".json")) continue
      const existing = await readRecord(directory, name.slice(0, -".json".length))
      if (!existing) continue
      if (expired(existing.receipt, now, LIST_RETENTION_MS)) continue
      receipts.push(existing.receipt)
    }
    return receipts
  })

export const appendOutput = (directory: string, id: string, chunk: Uint8Array) =>
  Effect.promise(() =>
    locked(directory, async () => {
      const existing = await readRecord(directory, id)
      if (!existing) throw new TransitionError(`shell job ${id} does not exist`)
      if (terminal.has(existing.receipt.state))
        throw new TransitionError(`shell job ${id} no longer accepts output`)
      const file = outputPath(directory, id)
      const current = await readFile(file).catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return Buffer.alloc(0)
        throw error
      })
      const room = ToolOutputStore.MAX_STORED_BYTES - current.length
      if (room <= 0) return current.length
      const next = Buffer.concat([current, Buffer.from(chunk.subarray(0, room))])
      await writeFile(file, next, { mode: 0o600 })
      return next.length
    }),
  )

export const readOutput = (directory: string, id: string) =>
  Effect.promise(async () => {
    const data = await readFile(outputPath(directory, id)).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return Buffer.alloc(0)
      throw error
    })
    return new Uint8Array(data)
  })

export const readCommand = (directory: string, id: string) =>
  Effect.promise(async () => readFile(commandPath(directory, id), "utf8"))

export const remove = (directory: string, id: string) =>
  Effect.promise(async () => {
    await rm(recordPath(directory, id), { force: true })
    await rm(commandPath(directory, id), { force: true })
    await rm(outputPath(directory, id), { force: true })
  })

function sameIntent(receipt: Receipt, input: ReserveInput, commandHash: string) {
  return (
    receipt.commandHash === commandHash &&
    receipt.location === input.location &&
    receipt.toolCallID === input.toolCallID &&
    sameOwner(receipt.owner, input.owner)
  )
}

function sameOwner(left: Owner, right: Owner) {
  if (left.type !== right.type) return false
  if (left.type === "session" && right.type === "session") return left.sessionID === right.sessionID
  if (left.type === "schedule" && right.type === "schedule")
    return left.scheduleID === right.scheduleID && left.runID === right.runID
  return false
}

function expired(receipt: Receipt, now: number, retention: number) {
  if (!terminal.has(receipt.state) || receipt.completedAt === undefined) return false
  return now - receipt.completedAt > retention
}

async function readRecord(directory: string, id: string) {
  const text = await readFile(recordPath(directory, id), "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return undefined
    throw error
  })
  if (text === undefined) return undefined
  let receipt: Receipt
  try {
    receipt = JSON.parse(text) as Receipt
  } catch {
    return undefined
  }
  const command = await readFile(commandPath(directory, id), "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return undefined
    throw error
  })
  if (command === undefined) return undefined
  return { receipt, command }
}

async function writeRecord(directory: string, receipt: Receipt, command: string) {
  await mkdir(directory, { recursive: true })
  await writeAtomic(recordPath(directory, receipt.id), JSON.stringify(receipt))
  await writeAtomic(commandPath(directory, receipt.id), command)
}

async function writeAtomic(file: string, text: string) {
  const tmp = `${file}.${randomBytes(4).toString("hex")}.tmp`
  await writeFile(tmp, text, { mode: 0o600 })
  await rename(tmp, file)
}

function recordPath(directory: string, id: string) {
  return path.join(directory, `${id}.json`)
}

function commandPath(directory: string, id: string) {
  return path.join(directory, `${id}.command`)
}

function outputPath(directory: string, id: string) {
  return path.join(directory, `${id}.out`)
}

async function locked<A>(directory: string, body: () => Promise<A>) {
  await mkdir(directory, { recursive: true })
  const lock = path.join(directory, ".lock")
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      await mkdir(lock)
      try {
        return await body()
      } finally {
        await rm(lock, { recursive: true, force: true })
      }
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (code !== "EEXIST") throw error
      await new Promise<void>((resolve) => setTimeout(resolve, 10))
    }
  }
  throw new Error(`shell job receipt lock timed out in ${directory}`)
}
