import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises"
import { basename, dirname, join } from "node:path"
import { Effect, Schema, Semaphore } from "effect"
import { FileLock } from "@positronic/platform/file-lock"
import {
  activeGoalContext,
  DEFAULT_LIMITS,
  Goal,
  GoalContinuation,
  GoalDecision,
  GoalError,
  GoalEvidence,
  GoalLimits,
  GoalLimitsUpdate,
  GoalReviewReceipt,
  GoalStatus,
  GoalUsage,
  GoalUsageKind,
  GOAL_SCHEMA_VERSION,
} from "./schema"
import * as Paths from "./paths"

const LOCK_RETRIES = 500

export interface CreateInput {
  readonly sessionID: string
  readonly projectKey: string
  readonly projectPath: string
  readonly displayName: string
  readonly objective: string
  readonly limits?: Partial<GoalLimits>
  readonly continuation?: GoalContinuation
}

export interface GoalStoreOptions {
  readonly home: string
  readonly now?: () => number
}

export class GoalStore {
  private readonly home: string
  private readonly now: () => number
  private readonly semaphores = new Map<string, Semaphore.Semaphore>()

  constructor(options: GoalStoreOptions) {
    this.home = options.home
    this.now = options.now ?? (() => Date.now())
  }

  create(input: CreateInput): Effect.Effect<Goal, GoalError> {
    const self = this
    return self.semaphoreFor(input.sessionID).withPermits(1)(
      self.withSessionLock(
        input.sessionID,
        Effect.gen(function* () {
          const objective = input.objective.trim()
          if (!objective)
            return yield* new GoalError({ reason: "invalid-input", message: "objective must not be empty" })
          const existing = yield* self.read(input.sessionID)
          if (existing && !isTerminal(existing.status)) {
            return yield* new GoalError({
              reason: "active-goal-exists",
              message: `session ${input.sessionID} already has a ${existing.status} goal`,
            })
          }
          const limits = Schema.decodeUnknownOption(GoalLimits)({ ...DEFAULT_LIMITS, ...input.limits })
          if (limits._tag === "None") {
            return yield* new GoalError({ reason: "invalid-input", message: "goal limits must be positive integers" })
          }
          const continuation = input.continuation ?? "off"
          if (Schema.decodeUnknownOption(GoalContinuation)(continuation)._tag === "None") {
            return yield* new GoalError({ reason: "invalid-input", message: "continuation must be off or on" })
          }
          const now = self.now()
          const goal: Goal = {
            schemaVersion: GOAL_SCHEMA_VERSION,
            id: crypto.randomUUID(),
            sessionID: input.sessionID,
            projectKey: input.projectKey,
            projectPath: input.projectPath,
            displayName: input.displayName,
            objective,
            status: "active",
            createdAt: now,
            runStartedAt: now,
            updatedAt: now,
            limits: limits.value,
            progress: { turns: 0, tokens: 0, noProgressTurns: 0 },
            revision: 1,
            continuation,
          }
          yield* self.writeUnsafe(goal)
          return goal
        }),
      ),
    )
  }

  /** Session ids that have a goal shard. A missing goals directory is an empty list. */
  listSessionIDs(): Effect.Effect<readonly string[], GoalError> {
    const root = Paths.goalsRoot(this.home)
    return Effect.tryPromise({
      try: async () => {
        const entries = await readdir(root).catch((cause: NodeJS.ErrnoException) => {
          if (cause.code === "ENOENT") return []
          throw cause
        })
        return entries.flatMap((name) => {
          if (!/^[A-Za-z0-9_-]+\.json$/.test(name)) return []
          return [name.slice(0, -".json".length)]
        })
      },
      catch: (cause) => new GoalError({ reason: "io", path: root, message: message(cause) }),
    })
  }

  read(sessionID: string): Effect.Effect<Goal | undefined, GoalError> {
    const self = this
    return Effect.gen(function* () {
      const path = yield* self.pathFor(sessionID)
      const exists = yield* Effect.tryPromise({
        try: () => Bun.file(path).exists(),
        catch: (cause) => new GoalError({ reason: "io", path, message: message(cause) }),
      })
      if (!exists) return undefined
      const raw = yield* Effect.tryPromise({
        try: () => Bun.file(path).text(),
        catch: (cause) => new GoalError({ reason: "io", path, message: message(cause) }),
      })
      const decoded = yield* Effect.try({
        try: () => JSON.parse(raw),
        catch: (cause) => new GoalError({ reason: "corrupt-state", path, message: message(cause) }),
      })
      return yield* Schema.decodeUnknownEffect(Goal)(decoded).pipe(
        Effect.mapError((cause) => new GoalError({ reason: "corrupt-state", path, message: message(cause) })),
      )
    })
  }

  edit(
    sessionID: string,
    objective: string,
    budget?: GoalLimitsUpdate,
    continuation?: GoalContinuation,
  ): Effect.Effect<Goal, GoalError> {
    const self = this
    return self.transition(sessionID, (goal) => {
      const trimmed = objective.trim()
      if (!trimmed) return new GoalError({ reason: "invalid-input", message: "objective must not be empty" })
      const parsed = budget === undefined ? undefined : Schema.decodeUnknownOption(GoalLimitsUpdate)(budget)
      if (parsed?._tag === "None") {
        return new GoalError({ reason: "invalid-input", message: "turn and token limits must be positive integers" })
      }
      if (continuation !== undefined && Schema.decodeUnknownOption(GoalContinuation)(continuation)._tag === "None") {
        return new GoalError({ reason: "invalid-input", message: "continuation must be off or on" })
      }
      if (isTerminal(goal.status)) return invalidTransition(goal.status, "edit")
      const limits = parsed?.value ? { ...goal.limits, ...parsed.value } : goal.limits
      const reason = parsed?.value
        ? goal.progress.turns >= limits.maxTurns
          ? "maximum turns reached"
          : goal.progress.tokens >= limits.maxTokens
            ? "maximum tokens reached"
            : undefined
        : undefined
      return self.revise(goal, {
        objective: trimmed,
        limits,
        ...(continuation !== undefined ? { continuation } : {}),
        ...(goal.status === "active" && reason ? { status: "budget_limited" as const, reason } : {}),
      })
    })
  }

  updateLimits(sessionID: string, input: GoalLimitsUpdate): Effect.Effect<Goal, GoalError> {
    const self = this
    return self.transition(sessionID, (goal) => {
      const parsed = Schema.decodeUnknownOption(GoalLimitsUpdate)(input)
      if (parsed._tag === "None") {
        return new GoalError({ reason: "invalid-input", message: "turn and token limits must be positive integers" })
      }
      if (isTerminal(goal.status)) return invalidTransition(goal.status, "update limits")
      const limits = { ...goal.limits, ...parsed.value }
      const reason =
        goal.progress.turns >= limits.maxTurns
          ? "maximum turns reached"
          : goal.progress.tokens >= limits.maxTokens
            ? "maximum tokens reached"
            : undefined
      return self.revise(goal, {
        limits,
        ...(goal.status === "active" && reason ? { status: "budget_limited" as const, reason } : {}),
      })
    })
  }

  pause(sessionID: string, reason?: string): Effect.Effect<Goal, GoalError> {
    const self = this
    return self.transition(sessionID, (goal) => {
      if (goal.status !== "active") return invalidTransition(goal.status, "pause")
      // Mirror the `block` invariant: a pause reason that is provided
      // but empty (after trim) is a programming error. An absent
      // reason is fine and yields no `reason` field.
      if (reason !== undefined) {
        const trimmed = reason.trim()
        if (!trimmed) {
          return new GoalError({ reason: "invalid-input", message: "pause reason must not be empty" })
        }
        return self.revise(goal, { status: "paused", reason: trimmed })
      }
      return self.revise(goal, { status: "paused" })
    })
  }

  resume(sessionID: string): Effect.Effect<Goal, GoalError> {
    const self = this
    return self.transition(sessionID, (goal) => {
      if (!["paused", "blocked", "budget_limited"].includes(goal.status))
        return invalidTransition(goal.status, "resume")
      if (goal.status === "budget_limited") {
        if (goal.progress.turns >= goal.limits.maxTurns) {
          return new GoalError({
            reason: "invalid-transition",
            message: "cannot resume: raise the maximum turn limit before resuming",
          })
        }
        if (goal.progress.tokens >= goal.limits.maxTokens) {
          return new GoalError({
            reason: "invalid-transition",
            message: "cannot resume: raise the maximum token limit before resuming",
          })
        }
      }
      const now = self.now()
      return self.revise(goal, {
        status: "active",
        updatedAt: now,
        runStartedAt: now,
        reason: undefined,
        progress: { ...goal.progress, noProgressTurns: 0 },
      })
    })
  }

  clear(sessionID: string): Effect.Effect<boolean, GoalError> {
    const self = this
    return self.semaphoreFor(sessionID).withPermits(1)(
      self.withSessionLock(
        sessionID,
        Effect.gen(function* () {
          const path = yield* self.pathFor(sessionID)
          const exists = yield* Effect.tryPromise({
            try: () => Bun.file(path).exists(),
            catch: (cause) => new GoalError({ reason: "io", path, message: message(cause) }),
          })
          if (!exists) return false
          yield* Effect.tryPromise({
            try: () => rm(path),
            catch: (cause) => new GoalError({ reason: "io", path, message: message(cause) }),
          })
          return true
        }),
      ),
    )
  }

  complete(sessionID: string, evidence: GoalEvidence): Effect.Effect<Goal, GoalError> {
    const self = this
    return self.transition(sessionID, (goal) => {
      const parsed = Schema.decodeUnknownOption(GoalEvidence)(evidence)
      if (parsed._tag === "None")
        return new GoalError({ reason: "evidence-required", message: "goal completion requires structured evidence" })
      if (goal.status !== "active") return invalidTransition(goal.status, "complete")
      return self.revise(goal, { status: "complete", evidence: parsed.value, reason: undefined })
    })
  }

  block(sessionID: string, reason: string): Effect.Effect<Goal, GoalError> {
    const self = this
    // Validate the reason before checking the lifecycle so an empty
    // block reason is reported as `invalid-input` regardless of the
    // current goal status. Operators should not have to resume a
    // paused/blocked/limited goal just to discover their reason was
    // missing.
    const trimmedReason = reason.trim()
    if (!trimmedReason) {
      return self.transition(
        sessionID,
        (goal) => new GoalError({ reason: "invalid-input", message: "block reason must not be empty" }),
      )
    }
    return self.transition(sessionID, (goal) => {
      if (goal.status !== "active") return invalidTransition(goal.status, "block")
      return self.revise(goal, { status: "blocked", reason: trimmedReason })
    })
  }

  /** Moves an active goal to `budget_limited` when turns, tokens, or duration are already spent. */
  enforceBudget(sessionID: string): Effect.Effect<Goal, GoalError> {
    const self = this
    return self.transition(sessionID, (goal) => {
      if (goal.status !== "active") return goal
      const reason = budgetReason(goal, self.now())
      if (!reason) return goal
      return { ...goal, status: "budget_limited" as const, reason, updatedAt: self.now() }
    })
  }

  /**
   * Records the activity stamp used for stagnation.
   * `advance` increments the count when the stamp is unchanged.
   * A new stamp resets the count. This does not change the revision.
   */
  noteStall(sessionID: string, stamp: string, advance: boolean): Effect.Effect<Goal, GoalError> {
    const self = this
    return self.transition(sessionID, (goal) => {
      const current = goal.stall
      if (!advance) {
        if (current?.stamp === stamp) return goal
        // A new baseline is a different activity. Keeping the old count would
        // pause on the next unchanged look even though the stamp moved.
        return { ...goal, stall: { stamp, turns: 0 }, updatedAt: self.now() }
      }
      const turns = current?.stamp === stamp ? current.turns + 1 : 0
      if (current?.stamp === stamp && current.turns === turns) return goal
      return { ...goal, stall: { stamp, turns }, updatedAt: self.now() }
    })
  }

  recordUsage(sessionID: string, usage: GoalUsage): Effect.Effect<Goal, GoalError> {
    const self = this
    return self.transition(sessionID, (goal) => {
      const parsed = Schema.decodeUnknownOption(GoalUsage)(usage)
      if (parsed._tag === "None") return new GoalError({ reason: "invalid-input", message: "invalid goal usage" })
      if (goal.status !== "active") return goal
      const key = usageKey(parsed.value)
      const applied = goal.usageKeys ?? []
      if (key && applied.includes(key)) return goal
      const progress = {
        turns: goal.progress.turns + parsed.value.turns,
        tokens: goal.progress.tokens + parsed.value.tokens,
        // Legacy v1 field. A short tool-call step can still make useful progress.
        noProgressTurns: 0,
      }
      const now = self.now()
      const durationExceeded = now - (goal.runStartedAt ?? goal.createdAt) >= goal.limits.maxDurationSeconds * 1000
      const reason =
        progress.turns >= goal.limits.maxTurns
          ? "maximum turns reached"
          : progress.tokens >= goal.limits.maxTokens
            ? "maximum tokens reached"
            : durationExceeded
              ? "maximum duration reached"
              : undefined
      return {
        ...goal,
        progress,
        status: reason ? "budget_limited" : "active",
        updatedAt: now,
        ...(reason ? { reason } : {}),
        ...(key ? { usageKeys: [...applied, key] } : {}),
      }
    })
  }

  setContinuation(sessionID: string, continuation: GoalContinuation): Effect.Effect<Goal, GoalError> {
    const self = this
    const parsed = Schema.decodeUnknownOption(GoalContinuation)(continuation)
    if (parsed._tag === "None") {
      return Effect.fail(new GoalError({ reason: "invalid-input", message: "continuation must be off or on" }))
    }
    return self.transition(sessionID, (goal) => {
      if (goal.continuation === parsed.value) return goal
      return self.revise(goal, { continuation: parsed.value })
    })
  }

  /**
   * Persists a structured decision for the current goal revision.
   * The same decision identity reconciles without a second write.
   * A decision for another goal or revision is refused.
   */
  recordDecision(sessionID: string, input: unknown): Effect.Effect<GoalReviewReceipt, GoalError> {
    const self = this
    const parsed = Schema.decodeUnknownOption(GoalDecision)(input)
    if (parsed._tag === "None") {
      return Effect.fail(new GoalError({ reason: "invalid-input", message: "invalid goal decision" }))
    }
    const decision = parsed.value
    return self.semaphoreFor(sessionID).withPermits(1)(
      self.withSessionLock(
        sessionID,
        Effect.gen(function* () {
          const current = yield* self.read(sessionID)
          if (!current) return yield* new GoalError({ reason: "missing", message: `no goal for session ${sessionID}` })
          if (decision.goalID !== current.id || decision.revision !== (current.revision ?? 1)) {
            return yield* new GoalError({
              reason: "invalid-transition",
              message: "decision revision is not current",
            })
          }
          const receipt = receiptFor(decision)
          if (current.review && current.review.decisionID === decision.decisionID) {
            if (sameReceipt(current.review, receipt)) return current.review
            return yield* new GoalError({
              reason: "invalid-input",
              message: "decision identity conflicts with the stored receipt",
            })
          }
          const next = { ...current, review: receipt, updatedAt: self.now() }
          yield* self.writeUnsafe(next)
          return receipt
        }),
      ),
    )
  }

  /**
   * Writes the review receipt for the current goal revision.
   * The same decision advances started → decided → admitted → promoted.
   * A different decision replaces a settled receipt and leaves an in-flight one alone.
   */
  saveReview(sessionID: string, input: unknown): Effect.Effect<GoalReviewReceipt, GoalError> {
    const self = this
    const parsed = Schema.decodeUnknownOption(GoalReviewReceipt)(input)
    if (parsed._tag === "None") {
      return Effect.fail(new GoalError({ reason: "invalid-input", message: "invalid goal review" }))
    }
    const receipt = parsed.value
    return self.semaphoreFor(sessionID).withPermits(1)(
      self.withSessionLock(
        sessionID,
        Effect.gen(function* () {
          const current = yield* self.read(sessionID)
          if (!current) return yield* new GoalError({ reason: "missing", message: `no goal for session ${sessionID}` })
          if (receipt.goalID !== current.id || receipt.revision !== (current.revision ?? 1)) {
            return yield* new GoalError({
              reason: "invalid-transition",
              message: "decision revision is not current",
            })
          }
          const existing = current.review
          if (existing && existing.decisionID === receipt.decisionID) {
            if (sameReceipt(existing, receipt)) return existing
            if (!reviewAdvances(existing, receipt)) {
              return yield* new GoalError({
                reason: "invalid-input",
                message: "decision identity conflicts with the stored receipt",
              })
            }
          }
          if (existing && existing.decisionID !== receipt.decisionID && reviewInFlight(existing.state)) {
            return yield* new GoalError({
              reason: "invalid-transition",
              message: "a review is already in progress",
            })
          }
          const next = { ...current, review: receipt, updatedAt: self.now() }
          yield* self.writeUnsafe(next)
          return receipt
        }),
      ),
    )
  }

  context(sessionID: string): Effect.Effect<string | undefined, GoalError> {
    return this.read(sessionID).pipe(Effect.map((goal) => (goal ? activeGoalContext(goal) : undefined)))
  }

  private revise(goal: Goal, patch: Partial<Goal>): Goal {
    return {
      ...goal,
      ...patch,
      revision: (goal.revision ?? 1) + 1,
      updatedAt: patch.updatedAt ?? this.now(),
    }
  }

  private transition(sessionID: string, change: (goal: Goal) => Goal | GoalError): Effect.Effect<Goal, GoalError> {
    const self = this
    return self.semaphoreFor(sessionID).withPermits(1)(
      self.withSessionLock(
        sessionID,
        Effect.gen(function* () {
          const current = yield* self.read(sessionID)
          if (!current) return yield* new GoalError({ reason: "missing", message: `no goal for session ${sessionID}` })
          const next = change(current)
          if (next instanceof GoalError) return yield* next
          if (next === current) return current
          yield* self.writeUnsafe(next)
          return next
        }),
      ),
    )
  }

  private writeUnsafe(goal: Goal): Effect.Effect<void, GoalError> {
    const self = this
    return Effect.gen(function* () {
      const path = yield* self.pathFor(goal.sessionID)
      yield* Effect.tryPromise({
        try: async () => {
          const dir = dirname(path)
          await mkdir(dir, { recursive: true, mode: 0o700 })
          const temporary = join(dir, `.${basename(path)}.${crypto.randomUUID()}.tmp`)
          await writeFile(temporary, JSON.stringify(goal, null, 2) + "\n", { mode: 0o600 })
          await rename(temporary, path)
        },
        catch: (cause) => new GoalError({ reason: "io", path, message: message(cause) }),
      })
    })
  }

  private withSessionLock<A>(sessionID: string, effect: Effect.Effect<A, GoalError>): Effect.Effect<A, GoalError> {
    const self = this
    return Effect.gen(function* () {
      const shard = yield* self.pathFor(sessionID)
      const path = `${shard}.lock`
      const token = `${process.pid}\n${crypto.randomUUID()}\n`
      const acquire = Effect.tryPromise({
        try: async () => {
          await mkdir(dirname(path), { recursive: true, mode: 0o700 })
          for (let attempt = 0; attempt < LOCK_RETRIES; attempt += 1) {
            try {
              await writeFile(path, token, { encoding: "utf8", mode: 0o600, flag: "wx" })
              return
            } catch (cause) {
              if (!isAlreadyExists(cause)) throw cause
            }
            const owner = await readFile(path, "utf8").catch((cause: NodeJS.ErrnoException) => {
              if (cause.code === "ENOENT") return undefined
              throw cause
            })
            const pidText = owner?.split("\n")[0]
            const pid = pidText && /^\d+$/.test(pidText) ? Number(pidText) : 0
            const dead = pid > 0 && Number.isSafeInteger(pid) && (() => {
              try { process.kill(pid, 0); return false }
              catch (cause) { return (cause as NodeJS.ErrnoException).code === "ESRCH" }
            })()
            if (dead && await readFile(path, "utf8").catch(() => undefined) === owner) {
              await rm(path, { force: true })
              continue
            }
            await Bun.sleep(10)
          }
          throw new Error("timed out waiting for goal lock")
        },
        catch: (cause) => new GoalError({ reason: "io", path, message: message(cause) }),
      })
      const release = Effect.tryPromise({
        try: async () => {
          if (await readFile(path, "utf8").catch(() => undefined) === token) await rm(path, { force: true })
        },
        catch: (cause) => new GoalError({ reason: "io", path, message: message(cause) }),
      })
      return yield* FileLock.withLock(dirname(path), `${basename(path)}.guard`,
        Effect.acquireUseRelease(acquire, () => effect, () => release.pipe(Effect.orDie)), LOCK_RETRIES,
      ).pipe(Effect.mapError((error) => error instanceof FileLock.Error
        ? new GoalError({ reason: "io", path, message: error.message }) : error))
    })
  }

  private pathFor(sessionID: string): Effect.Effect<string, GoalError> {
    return Effect.try({
      try: () => Paths.goalShardPath(this.home, sessionID),
      catch: (cause) =>
        cause instanceof GoalError ? cause : new GoalError({ reason: "invalid-input", message: message(cause) }),
    })
  }

  private semaphoreFor(sessionID: string): Semaphore.Semaphore {
    const existing = this.semaphores.get(sessionID)
    if (existing) return existing
    const semaphore = Semaphore.makeUnsafe(1)
    this.semaphores.set(sessionID, semaphore)
    return semaphore
  }
}

function receiptFor(decision: GoalDecision): GoalReviewReceipt {
  return {
    decisionID: decision.decisionID,
    goalID: decision.goalID,
    revision: decision.revision,
    state: "decided",
    decision: decision.kind,
    ...(decision.reason !== undefined ? { reason: decision.reason } : {}),
    ...(decision.kind === "propose_complete" ? { evidence: decision.evidence } : {}),
  }
}

function sameReceipt(stored: GoalReviewReceipt, next: GoalReviewReceipt): boolean {
  return (
    stored.decisionID === next.decisionID &&
    stored.goalID === next.goalID &&
    stored.revision === next.revision &&
    stored.state === next.state &&
    stored.decision === next.decision &&
    stored.reason === next.reason &&
    JSON.stringify(stored.usage ?? null) === JSON.stringify(next.usage ?? null) &&
    JSON.stringify(stored.messageIDs ?? null) === JSON.stringify(next.messageIDs ?? null) &&
    JSON.stringify(stored.evidence ?? null) === JSON.stringify(next.evidence ?? null)
  )
}

function reviewInFlight(state: GoalReviewReceipt["state"]): boolean {
  return state === "started" || state === "admitted"
}

function reviewAdvances(existing: GoalReviewReceipt, next: GoalReviewReceipt): boolean {
  if (existing.decision && next.decision && existing.decision !== next.decision) return false
  if (existing.goalID !== next.goalID) return false
  // A generation change keeps the started receipt on the shard and discards it at the new revision.
  if (existing.revision !== next.revision) {
    const open = existing.state === "started" || existing.state === "decided" || existing.state === "admitted"
    return open && next.state === "discarded"
  }
  if (existing.state === next.state) return true
  if (existing.state === "started") return next.state === "decided" || next.state === "discarded" || next.state === "uncertain"
  if (existing.state === "decided") return next.state === "admitted" || next.state === "discarded" || next.state === "uncertain"
  if (existing.state === "admitted") return next.state === "promoted" || next.state === "discarded" || next.state === "uncertain"
  if (existing.state === "promoted") return next.state === "uncertain"
  return false
}

function budgetReason(goal: Goal, now: number) {
  if (goal.progress.turns >= goal.limits.maxTurns) return "maximum turns reached"
  if (goal.progress.tokens >= goal.limits.maxTokens) return "maximum tokens reached"
  if (now - (goal.runStartedAt ?? goal.createdAt) >= goal.limits.maxDurationSeconds * 1000) return "maximum duration reached"
  return undefined
}

function isTerminal(status: GoalStatus): boolean {
  return status === "complete"
}

function invalidTransition(status: GoalStatus, operation: string): GoalError {
  return new GoalError({ reason: "invalid-transition", message: `cannot ${operation} a ${status} goal` })
}

function usageKey(usage: GoalUsage): string | undefined {
  if (!usage.operationID) return undefined
  const kind: GoalUsageKind = usage.kind ?? "execution"
  return `${kind}:${usage.operationID}`
}

function message(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

function isAlreadyExists(cause: unknown): cause is NodeJS.ErrnoException {
  return cause instanceof Error && "code" in cause && cause.code === "EEXIST"
}

export * as Store from "./store"
