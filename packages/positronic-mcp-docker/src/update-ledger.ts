export * as UpdateLedger from "./update-ledger"

import { constants } from "node:fs"
import { lstat, mkdir, open, rename, unlink } from "node:fs/promises"
import { join } from "node:path"
import { Schema } from "effect"
import { fileLock } from "./file-lock"
import { DeploymentSchema } from "./deployment-schema"

export const Request = DeploymentSchema.Request
export type Request = typeof Request.Type

export const State = DeploymentSchema.State
export type State = typeof State.Type

const terminal = DeploymentSchema.terminal

const transitions: Record<State, ReadonlyArray<State>> = {
  "awaiting-barrier": ["admitted", "finalizing-cancellation"],
  admitted: ["releasing", "finalizing-cancellation"],
  releasing: ["drained", "finalizing-cancellation", "needs-manual-recovery"],
  drained: ["switching", "finalizing-cancellation", "needs-manual-recovery"],
  switching: ["verifying", "rolling-back", "needs-manual-recovery"],
  verifying: ["finalizing-success", "rolling-back", "needs-manual-recovery"],
  "rolling-back": ["finalizing-rollback", "needs-manual-recovery"],
  "finalizing-success": ["succeeded"],
  "finalizing-rollback": ["rolled-back"],
  "finalizing-cancellation": ["cancelled"],
  "needs-manual-recovery": [],
  succeeded: [],
  "rolled-back": [],
  cancelled: [],
}

// Recording a transition does not perform or establish the safety of deployment effects.
const Entry = Schema.Struct({
  request: Request,
  state: State,
  createdAt: Schema.Number,
  authorization: Schema.optional(DeploymentSchema.Digest),
})
const Ledger = Schema.Struct({ version: Schema.Literal(2), active: Schema.optional(DeploymentSchema.ID), entries: Schema.Array(Entry) })
type Ledger = typeof Ledger.Type

const Intent = Schema.Struct({
  requestID: DeploymentSchema.ID,
  effect: Schema.String.check(Schema.isMinLength(1)),
  at: Schema.Number,
})
type Intent = typeof Intent.Type

export class Conflict extends Error {}

export class Store {
  constructor(private readonly directory: string) {}

  async submit(raw: unknown, authorization?: string) {
    const request = Schema.decodeUnknownSync(Request)(raw)
    return this.withLock(async (ledger) => {
      const existing = ledger.entries.find((entry) => entry.request.id === request.id)
      if (existing) {
        if (JSON.stringify(existing.request) !== JSON.stringify(request)) throw new Conflict("request ID already used")
        return existing
      }
      if (ledger.active) throw new Conflict("deployment has an active update")
      const entry = {
        request,
        state: "awaiting-barrier" as const,
        createdAt: Date.now(),
        ...(authorization ? { authorization } : {}),
      }
      await this.write({ version: 2, active: request.id, entries: [...ledger.entries, entry] })
      return entry
    })
  }

  async status(id: string) {
    const valid = Schema.decodeUnknownSync(DeploymentSchema.ID)(id)
    return this.withLock(async (ledger) => ledger.entries.find((entry) => entry.request.id === valid))
  }

  async active() {
    return this.withLock(async (ledger) => ledger.entries.find((entry) => entry.request.id === ledger.active))
  }

  async transition(id: string, from: State, to: State) {
    const valid = Schema.decodeUnknownSync(DeploymentSchema.ID)(id)
    const expected = Schema.decodeUnknownSync(State)(from)
    const next = Schema.decodeUnknownSync(State)(to)
    if (!transitions[expected].includes(next)) throw new Conflict("invalid update transition")
    return this.withLock(async (ledger) => {
      const entry = ledger.entries.find((item) => item.request.id === valid)
      if (!entry) throw new Conflict("update request not found")
      if (entry.state === next) return entry
      if (entry.state !== expected || ledger.active !== valid) throw new Conflict("update state changed")
      const updated = { ...entry, state: next }
      await this.write({
        version: 2,
        active: terminal.has(next) ? undefined : valid,
        entries: ledger.entries.map((item) => item.request.id === valid ? updated : item),
      })
      return updated
    })
  }

  /**
   * Records the intent to perform an effect before the effect happens, so a
   * controller that dies mid-effect can be reconciled by observation instead of
   * by replaying the effect.
   */
  async intent(requestID: string, effect: string) {
    const valid = Schema.decodeUnknownSync(DeploymentSchema.ID)(requestID)
    const value = Schema.decodeUnknownSync(Intent)({ requestID: valid, effect, at: Date.now() })
    await mkdir(this.directory, { recursive: true, mode: 0o700 })
    await this.assertPrivate()
    const handle = await open(join(this.directory, "intents.jsonl"), constants.O_WRONLY | constants.O_APPEND | constants.O_CREAT | constants.O_NOFOLLOW, 0o600)
    try {
      await handle.writeFile(JSON.stringify(value) + "\n")
      await handle.sync()
    } finally {
      await handle.close()
    }
    return value
  }

  async intents(requestID: string) {
    const valid = Schema.decodeUnknownSync(DeploymentSchema.ID)(requestID)
    const data = await Bun.file(join(this.directory, "intents.jsonl"))
      .text()
      .catch(() => "")
    return data
      .split("\n")
      .filter((line) => line.trim().length > 0)
      .flatMap((line) => {
        const parsed = Schema.decodeUnknownOption(Intent)(JSON.parse(line))
        return parsed._tag === "Some" && parsed.value.requestID === valid ? [parsed.value] : []
      })
  }

  private async assertPrivate() {
    const info = await lstat(this.directory)
    if (!info.isDirectory() || info.uid !== process.getuid!() || (info.mode & 0o077))
      throw new Error("update ledger directory must be private and owned by the operator")
  }

  private async withLock<T>(run: (ledger: Ledger) => Promise<T>) {
    await mkdir(this.directory, { recursive: true, mode: 0o700 })
    await this.assertPrivate()
    const lock = await fileLock(join(this.directory, "update.lock"))
    try {
      const handle = await open(join(this.directory, "ledger.json"), constants.O_RDONLY | constants.O_NOFOLLOW).catch(
        (error: NodeJS.ErrnoException) => {
          if (error.code === "ENOENT") return undefined
          throw error
        },
      )
      const data = await (async () => {
        if (!handle) return undefined
        try {
          const info = await handle.stat()
          if (!info.isFile() || info.uid !== process.getuid!() || (info.mode & 0o077))
            throw new Error("update ledger must be a private regular file owned by the operator")
          return await handle.readFile("utf8")
        } finally {
          await handle.close()
        }
      })()
      const ledger = data === undefined ? { version: 2 as const, entries: [] } : Schema.decodeUnknownSync(Ledger)(JSON.parse(data))
      const pending = ledger.entries.filter((entry) => !terminal.has(entry.state))
      if (
        new Set(ledger.entries.map((entry) => entry.request.id)).size !== ledger.entries.length ||
        pending.length > 1 ||
        pending[0]?.request.id !== ledger.active
      )
        throw new Error("invalid update ledger active request")
      return await run(ledger)
    } finally {
      await lock.close()
    }
  }

  private async write(ledger: Ledger) {
    const temporary = join(this.directory, `ledger.${crypto.randomUUID()}.tmp`)
    const handle = await open(temporary, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600)
    try {
      await handle.writeFile(JSON.stringify(ledger))
      await handle.sync()
    } finally {
      await handle.close()
    }
    try {
      await rename(temporary, join(this.directory, "ledger.json"))
      const directory = await open(this.directory, constants.O_RDONLY | constants.O_DIRECTORY)
      try {
        await directory.sync()
      } finally {
        await directory.close()
      }
    } finally {
      await unlink(temporary).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") throw error
      })
    }
  }
}
