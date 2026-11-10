export * as UpdateLedger from "./update-ledger"

import { constants } from "node:fs"
import { lstat, mkdir, open, rename, unlink } from "node:fs/promises"
import { join } from "node:path"
import { Schema } from "effect"
import { fileLock } from "./file-lock"

const Digest = Schema.String.check(Schema.isPattern(/^sha256:[a-f0-9]{64}$/))
const ID = Schema.String.check(Schema.isPattern(/^[a-zA-Z0-9_-]{1,128}$/))
export const Request = Schema.Struct({
  id: ID,
  sessionID: ID,
  target: Schema.Literals(["agent", "executor"]),
  imageId: Digest,
  buildRecord: Digest,
  previousRelease: Digest,
  previousConfig: Digest,
})
export type Request = typeof Request.Type

const State = Schema.Literals([
  "awaiting-barrier", "admitted", "releasing", "drained", "switching", "verifying",
  "finalizing-success", "finalizing-rollback", "finalizing-cancellation",
  "rolling-back", "succeeded", "rolled-back", "cancelled", "needs-manual-recovery",
])
type State = typeof State.Type
const terminal = new Set<State>(["succeeded", "rolled-back", "cancelled"])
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
const Entry = Schema.Struct({ request: Request, state: State, createdAt: Schema.Number })
const Ledger = Schema.Struct({ version: Schema.Literal(1), active: Schema.optional(ID), entries: Schema.Array(Entry) })
type Ledger = typeof Ledger.Type

export class Conflict extends Error {}

export class Store {
  constructor(private readonly directory: string) {}

  async submit(raw: unknown) {
    const request = Schema.decodeUnknownSync(Request)(raw)
    return this.withLock(async (ledger) => {
      const existing = ledger.entries.find((entry) => entry.request.id === request.id)
      if (existing) {
        if (JSON.stringify(existing.request) !== JSON.stringify(request)) throw new Conflict("request ID already used")
        return existing
      }
      if (ledger.active) throw new Conflict("deployment has an active update")
      const entry = { request, state: "awaiting-barrier" as const, createdAt: Date.now() }
      await this.write({ version: 1, active: request.id, entries: [...ledger.entries, entry] })
      return entry
    })
  }

  async status(id: string) {
    const valid = Schema.decodeUnknownSync(ID)(id)
    return this.withLock(async (ledger) => ledger.entries.find((entry) => entry.request.id === valid))
  }

  async active() {
    return this.withLock(async (ledger) => ledger.entries.find((entry) => entry.request.id === ledger.active))
  }

  async transition(id: string, from: State, to: State) {
    const valid = Schema.decodeUnknownSync(ID)(id)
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
        version: 1,
        active: terminal.has(next) ? undefined : valid,
        entries: ledger.entries.map((item) => item.request.id === valid ? updated : item),
      })
      return updated
    })
  }

  private async withLock<T>(run: (ledger: Ledger) => Promise<T>) {
    await mkdir(this.directory, { recursive: true, mode: 0o700 })
    const info = await lstat(this.directory)
    if (!info.isDirectory() || info.uid !== process.getuid!() || (info.mode & 0o077))
      throw new Error("update ledger directory must be private and owned by the operator")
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
      const ledger = data === undefined ? { version: 1 as const, entries: [] } : Schema.decodeUnknownSync(Ledger)(JSON.parse(data))
      const pending = ledger.entries.filter((entry) => !terminal.has(entry.state))
      if (new Set(ledger.entries.map((entry) => entry.request.id)).size !== ledger.entries.length ||
        pending.length > 1 || pending[0]?.request.id !== ledger.active)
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
