export * as UpdateLedger from "./update-ledger"

import { constants } from "node:fs"
import type { KeyObject } from "node:crypto"
import { lstat, mkdir, open, rename, unlink } from "node:fs/promises"
import { join } from "node:path"
import { Schema } from "effect"
import { fileLock } from "./file-lock"
import { DeploymentSchema } from "./deployment-schema"
import { DeploymentAuthorization } from "./deployment-authorization"
import { RuntimePolicyAuthorization } from "./runtime-policy-authorization"
import { DeploymentRelease } from "./deployment-release"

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
  updatedAt: Schema.optional(Schema.Number),
  transitions: Schema.optional(Schema.Array(DeploymentSchema.Transition)),
  authorization: Schema.optional(DeploymentSchema.Digest),
  acceptedClaim: Schema.optional(DeploymentAuthorization.Claim),
})
const Ledger = Schema.Struct({ version: Schema.Literal(2), active: Schema.optional(DeploymentSchema.ID), entries: Schema.Array(Entry) })
type Ledger = typeof Ledger.Type

const LegacyRequest = Schema.Struct({
  id: DeploymentSchema.ID, sessionID: DeploymentSchema.ID, target: DeploymentSchema.Target,
  imageId: DeploymentSchema.Digest, buildRecord: DeploymentSchema.Digest,
  previousRelease: DeploymentSchema.Digest, previousConfig: DeploymentSchema.Digest,
})
const LegacyLedger = Schema.Struct({
  version: Schema.Literal(1), active: Schema.optional(DeploymentSchema.ID),
  entries: Schema.Array(Schema.Struct({ request: LegacyRequest, state: State, createdAt: Schema.Number })),
})

const Intent = Schema.Struct({
  requestID: DeploymentSchema.ID,
  effect: Schema.String.check(Schema.isMinLength(1)),
  at: Schema.Number,
})
type Intent = typeof Intent.Type

export class Conflict extends Error {}

export class Store {
  constructor(private readonly directory: string) {}

  /** Explicit offline migration: active legacy effects have no verifiable claim or
   * intent log and must be reconciled separately, never silently replayed. */
  async migrateLegacy(releases: Readonly<Record<string, string>>) {
    await this.assertPrivate()
    const lock = await fileLock(join(this.directory, "update.lock"))
    try {
      const handle = await open(join(this.directory, "ledger.json"), constants.O_RDONLY | constants.O_NOFOLLOW)
      const bytes = await (async () => {
        try {
          const info = await handle.stat()
          if (!info.isFile() || info.uid !== process.getuid!() || (info.mode & 0o077)) throw new Error("update ledger must be private")
          return await handle.readFile()
        } finally { await handle.close() }
      })()
      const legacy = Schema.decodeUnknownSync(LegacyLedger)(JSON.parse(bytes.toString()))
      if (legacy.active || legacy.entries.some((entry) => !terminal.has(entry.state))) throw new Error("active legacy update requires manual recovery")
      if (new Set(legacy.entries.map((entry) => entry.request.id)).size !== legacy.entries.length) throw new Error("duplicate legacy request")
      const entries = await Promise.all(legacy.entries.map(async (entry) => {
        const directory = releases[entry.request.id]
        if (!directory) throw new Error("legacy release evidence required")
        const candidate = await DeploymentRelease.verifiedCandidate(directory)
        if (candidate.imageId !== entry.request.imageId || candidate.buildRecord !== entry.request.buildRecord) throw new Error("legacy release evidence mismatch")
        return {
          request: { id: entry.request.id, sessionID: entry.request.sessionID, target: entry.request.target, candidate,
            previous: { release: entry.request.previousRelease, config: entry.request.previousConfig } },
          state: entry.state, createdAt: entry.createdAt,
        }
      }))
      const backup = await open(join(this.directory, "ledger-v1.json"), constants.O_RDWR | constants.O_CREAT | constants.O_NOFOLLOW, 0o600)
      try {
        const info = await backup.stat()
        if (!info.isFile() || info.uid !== process.getuid!() || (info.mode & 0o077)) throw new Error("legacy backup must be private")
        const saved = await backup.readFile()
        if (saved.length && !saved.equals(bytes)) throw new Error("legacy backup mismatch")
        if (!saved.length) { await backup.writeFile(bytes); await backup.sync() }
      } finally { await backup.close() }
      const dir = await open(this.directory, constants.O_RDONLY | constants.O_DIRECTORY)
      try { await dir.sync() } finally { await dir.close() }
      await this.write({ version: 2, entries })
    } finally { await lock.close() }
  }

  async submit(raw: unknown, authorization?: string) {
    const request = Schema.decodeUnknownSync(Request)(raw)
    const accepted = authorization === undefined ? undefined : Schema.decodeUnknownSync(DeploymentSchema.Digest)(authorization)
    return this.withLock(async (ledger) => {
      const existing = ledger.entries.find((entry) => entry.request.id === request.id)
      if (existing) {
        if (JSON.stringify(existing.request) !== JSON.stringify(request)) throw new Conflict("request ID already used")
        return existing
      }
      if (ledger.active) throw new Conflict("deployment has an active update")
      const createdAt = Date.now()
      const entry = {
        request,
        state: "awaiting-barrier" as const,
        createdAt,
        updatedAt: createdAt,
        transitions: [{ state: "awaiting-barrier" as const, at: createdAt }],
        ...(accepted === undefined ? {} : { authorization: accepted }),
      }
      await this.write({ version: 2, active: request.id, entries: [...ledger.entries, entry] })
      return entry
    })
  }

  /** Accepts a signed request and its proof in the same durable ledger write. */
  async submitAuthorized(raw: unknown, key: KeyObject) {
    return this.withLock(async (ledger) => {
      const accepted = DeploymentAuthorization.check(key, "submit", raw, Request)
      const request = accepted.input as Request
      const existing = ledger.entries.find((entry) => entry.request.id === request.id)
      if (existing) {
        if (JSON.stringify(existing.request) !== JSON.stringify(request)) throw new Conflict("request ID already used")
        if (!existing.acceptedClaim) throw new Conflict("request has no accepted authorization")
        this.verifyAuthorization(existing, key)
        return existing
      }
      if (ledger.active) throw new Conflict("deployment has an active update")
      const createdAt = Date.now()
      DeploymentAuthorization.verifyClaim(key, "submit", request, accepted.claim, createdAt)
      const entry = {
        request,
        state: "awaiting-barrier" as const,
        createdAt,
        updatedAt: createdAt,
        transitions: [{ state: "awaiting-barrier" as const, at: createdAt }],
        authorization: `sha256:${RuntimePolicyAuthorization.hash(accepted.claim)}`,
        acceptedClaim: accepted.claim,
      }
      await this.write({ version: 2, active: request.id, entries: [...ledger.entries, entry] })
      return entry
    })
  }

  verifyAuthorization(entry: typeof Entry.Type, key: KeyObject) {
    if (!entry.acceptedClaim || entry.authorization !== `sha256:${RuntimePolicyAuthorization.hash(entry.acceptedClaim)}`)
      throw new DeploymentAuthorization.DeploymentDenied("deployment-denied")
    DeploymentAuthorization.verifyClaim(key, "submit", entry.request, entry.acceptedClaim, entry.createdAt)
  }

  async status(id: string) {
    const valid = Schema.decodeUnknownSync(DeploymentSchema.ID)(id)
    return this.withLock(async (ledger) => ledger.entries.find((entry) => entry.request.id === valid))
  }

  async deploymentStatus(id: string) {
    const entry = await this.status(id)
    if (!entry) return undefined
    return {
      requestId: entry.request.id,
      state: entry.state,
      request: entry.request,
      ...(entry.authorization ? { authorization: entry.authorization } : {}),
      createdAt: entry.createdAt,
      ...(entry.updatedAt === undefined ? {} : { updatedAt: entry.updatedAt }),
      transitions: entry.transitions ?? [],
    }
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
      const at = Date.now()
      const updated = {
        ...entry,
        state: next,
        updatedAt: at,
        transitions: [...(entry.transitions ?? []), { state: next, at }],
      }
      await this.write({
        version: 2,
        active: terminal.has(next) ? undefined : valid,
        entries: ledger.entries.map((item) => item.request.id === valid ? updated : item),
      })
      return updated
    })
  }

  /** Called only after host-side manual reconciliation has verified the previous release. */
  async finalizeManualRecovery(id: string) {
    const valid = Schema.decodeUnknownSync(DeploymentSchema.ID)(id)
    return this.withLock(async (ledger) => {
      const entry = ledger.entries.find((item) => item.request.id === valid)
      if (!entry || ledger.active !== valid || entry.state !== "needs-manual-recovery")
        throw new Conflict("update is not awaiting manual recovery")
      if (!(await this.readIntents()).some((intent) => intent.requestID === valid && intent.effect === "manual-reconcile"))
        throw new Conflict("manual reconciliation intent required")
      const at = Date.now()
      const updated = { ...entry, state: "finalizing-rollback" as const, updatedAt: at,
        transitions: [...(entry.transitions ?? []), { state: "finalizing-rollback" as const, at }] }
      await this.write({ ...ledger, entries: ledger.entries.map((item) => item.request.id === valid ? updated : item) })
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
    return this.withLock(async (ledger) => {
      if (ledger.active !== valid) throw new Conflict("update request is not active")
      const intents = await this.readIntents()
      if (intents.some((item) => item.requestID === valid && item.effect === effect)) throw new Conflict("effect intent already recorded")
      const handle = await open(join(this.directory, "intents.jsonl"), constants.O_WRONLY | constants.O_APPEND | constants.O_CREAT | constants.O_NOFOLLOW, 0o600)
      try {
        const info = await handle.stat()
        if (!info.isFile() || info.uid !== process.getuid!() || (info.mode & 0o077)) throw new Error("update intents must be a private regular file owned by the operator")
        await handle.writeFile(JSON.stringify(value) + "\n")
        await handle.sync()
      } finally {
        await handle.close()
      }
      const directory = await open(this.directory, constants.O_RDONLY | constants.O_DIRECTORY)
      try {
        await directory.sync()
      } finally {
        await directory.close()
      }
      return value
    })
  }

  async intents(requestID: string) {
    const valid = Schema.decodeUnknownSync(DeploymentSchema.ID)(requestID)
    return this.withLock(async () => (await this.readIntents()).filter((item) => item.requestID === valid))
  }

  private async readIntents() {
    const handle = await open(join(this.directory, "intents.jsonl"), constants.O_RDONLY | constants.O_NOFOLLOW).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return undefined
      throw error
    })
    if (!handle) return []
    try {
      const info = await handle.stat()
      if (!info.isFile() || info.uid !== process.getuid!() || (info.mode & 0o077)) throw new Error("update intents must be a private regular file owned by the operator")
      const data = await handle.readFile("utf8")
      if (data && !data.endsWith("\n")) throw new Error("partial update intent")
      return data ? data.slice(0, -1).split("\n").map((line) => Schema.decodeUnknownSync(Intent)(JSON.parse(line))) : []
    } finally {
      await handle.close()
    }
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
