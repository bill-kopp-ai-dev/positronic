import { FileLock } from "@positronic/platform/file-lock"
import { createHash } from "node:crypto"
import { lstat, mkdir, open, readdir, readFile, readlink, rename, rm, stat, writeFile } from "node:fs/promises"
import { basename, dirname, join } from "node:path"
import type { Dirent } from "node:fs"
import { Effect, Schema } from "effect"
import { Paths } from "./paths"
import { assertGlobalMutationAcknowledged } from "./protect"
import { ProposalMetadata, ProposalOperation, WorkshopError, WORKSHOP_SCHEMA_VERSION } from "./schema"
import type {
  ApproveInput,
  ListInput,
  Proposal,
  ProposalOperation as ProposalOperationType,
  ProposalReference,
  ProposalStatus,
  ProposalSummary,
  ProposeInput,
  RejectInput,
} from "./schema"

export interface WorkshopStoreOptions {
  readonly home: string
  readonly now?: () => Date
  readonly fault?: (point: "after-effect") => void
}

const LEGACY_PROPOSAL_METADATA = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  id: Schema.String,
  agentID: Schema.String,
  name: Schema.String,
  description: Schema.optional(Schema.String),
  scope: Schema.Literals(["global", "project"]),
  projectPath: Schema.optional(Schema.String),
  status: Schema.Literals(["staged", "approved", "rejected"]),
  createdAt: Schema.String,
  decidedAt: Schema.optional(Schema.String),
  decisionNote: Schema.optional(Schema.String),
})

const decodeMetadata = (value: unknown, path: string): Effect.Effect<ProposalMetadata, WorkshopError> => {
  return Effect.try({
    try: () => {
      try {
        return Schema.decodeUnknownSync(ProposalMetadata)(value)
      } catch (v2Error) {
        try {
          const v1 = Schema.decodeUnknownSync(LEGACY_PROPOSAL_METADATA)(value)
          return v1 as unknown as ProposalMetadata
        } catch {
          throw v2Error
        }
      }
    },
    catch: (cause) =>
      new WorkshopError({
        reason: "corrupt-staging",
        path,
        message: message(cause),
      }),
  })
}
const promoteLegacy = (value: {
  schemaVersion: 1
  id: string
  agentID: string
  name: string
  description?: string
  scope: "global" | "project"
  projectPath?: string
  status: "staged" | "approved" | "rejected"
  createdAt: string
  decidedAt?: string
  decisionNote?: string
}): ProposalMetadata => ({
  schemaVersion: WORKSHOP_SCHEMA_VERSION as 2,
  id: value.id,
  agentID: value.agentID,
  name: value.name,
  ...(value.description !== undefined ? { description: value.description } : {}),
  scope: value.scope,
  ...(value.projectPath !== undefined ? { projectPath: value.projectPath } : {}),
  status: value.status,
  createdAt: value.createdAt,
  ...(value.decidedAt !== undefined ? { decidedAt: value.decidedAt } : {}),
  ...(value.decisionNote !== undefined ? { decisionNote: value.decisionNote } : {}),
  operation: "create" as const,
})

export class WorkshopStore {
  private readonly home: string
  private readonly now: () => Date
  private readonly fault?: WorkshopStoreOptions["fault"]

  constructor(options: WorkshopStoreOptions) {
    this.home = Paths.assertWorkshopHome(options.home)
    this.now = options.now ?? (() => new Date())
    this.fault = options.fault
  }

  propose(input: ProposeInput): Effect.Effect<Proposal, WorkshopError> {
    const self = this
    return Effect.gen(function* () {
      const proposal = yield* validateProposalInput(input)
      const operation = (proposal.operation ?? "create") as ProposalOperationType
      const hash = createHash("sha256")
        .update(
          JSON.stringify({
            agentID: proposal.agentID,
            name: proposal.name,
            scope: proposal.scope,
            projectPath: proposal.projectPath,
            description: proposal.description,
            content: proposal.content,
            operation,
            acknowledgeGlobal: proposal.acknowledgeGlobal,
          }),
        )
        .digest("hex")
      const key = input.idempotencyKey
      if (key !== undefined && (!key.trim() || key.length > 256))
        return yield* new WorkshopError({ reason: "invalid-input", message: "invalid idempotency key" })
      const stable = key ? createHash("sha256").update(`${proposal.agentID}:${key}`).digest("hex") : undefined
      const id = stable
        ? `${stable.slice(0, 8)}-${stable.slice(8, 12)}-4${stable.slice(13, 16)}-8${stable.slice(17, 20)}-${stable.slice(20, 32)}`
        : crypto.randomUUID()
      const metadata: ProposalMetadata = {
        schemaVersion: WORKSHOP_SCHEMA_VERSION,
        id,
        ...(key ? { idempotencyKey: key, payloadHash: hash } : {}),
        agentID: proposal.agentID,
        name: proposal.name,
        ...(proposal.description ? { description: proposal.description } : {}),
        scope: proposal.scope,
        ...(proposal.projectPath ? { projectPath: proposal.projectPath } : {}),
        status: "staged",
        createdAt: self.now().toISOString(),
        operation,
        ...(proposal.acknowledgeGlobal ? { acknowledgeGlobal: true } : {}),
      }
      yield* self.makeDirectory(yield* self.workshopRoot(proposal.agentID))
      return yield* self.withProposalLock(
        { agentID: proposal.agentID, proposalID: id },
        Effect.gen(function* () {
          const directory = yield* self.proposalDirectory({ agentID: proposal.agentID, proposalID: id })
          if (yield* self.exists(directory)) {
            const previous = yield* self.readProposal({ agentID: proposal.agentID, proposalID: id })
            if (previous.payloadHash !== hash)
              return yield* new WorkshopError({
                reason: "conflict",
                message: "idempotency key has a different payload",
              })
            return previous
          }
          if (operation === "create") {
            yield* self.stage(metadata, proposal.content)
            return { ...metadata, content: proposal.content }
          }
          const destination = yield* self.destinationFor({ ...metadata, content: proposal.content })
          return yield* self.withSkillLock(destination, Effect.gen(function* () {
            if (!(yield* self.exists(destination))) {
              yield* self.stage(metadata, proposal.content)
              return { ...metadata, content: proposal.content }
            }
            const revision = yield* skillRevision(destination)
            const staged = { ...metadata, expectedSkillHash: revision }
            yield* self.stage(staged, proposal.content)
            return { ...staged, content: proposal.content }
          }))
        }),
      )
    })
  }

  list(input?: ListInput): Effect.Effect<readonly ProposalSummary[], WorkshopError> {
    const self = this
    return Effect.gen(function* () {
      if (input?.agentID) {
        const agentID = yield* validateAgentID(input.agentID)
        const proposals = yield* self.listForAgent(agentID)
        return filterProposals(proposals, input.status)
      }
      const agents = yield* self.agentIDs()
      const proposals = yield* Effect.forEach(agents, (agentID) => self.listForAgent(agentID))
      return filterProposals(proposals.flat(), input?.status)
    })
  }

  inspect(input: ProposalReference): Effect.Effect<Proposal, WorkshopError> {
    const self = this
    return Effect.gen(function* () {
      const reference = yield* validateReference(input)
      return yield* self.readProposal(reference)
    })
  }

  listApproved(): Effect.Effect<readonly string[], never> {
    // Discovery loads later files last, so the canonical root follows the
    // legacy root and wins when both contain the same skill name.
    return Effect.succeed([Paths.legacyGlobalSkillsRoot(this.home), Paths.globalSkillsRoot(this.home)])
  }

  approve(input: ApproveInput): Effect.Effect<Proposal, WorkshopError> {
    const self = this
    return Effect.gen(function* () {
      const reference = yield* validateReference(input)
      const note = yield* validateOptionalNote(input.note, "approval note")
      return yield* self.withProposalLock(
        reference,
        Effect.gen(function* () {
          const proposal = yield* self.readProposal(reference)
          if (proposal.status !== "staged") return yield* invalidTransition(proposal, "approve")
          yield* assertGlobalMutationAcknowledged(proposal.scope, input.acknowledgeGlobal)
          const destination = yield* self.destinationFor(proposal)
          return yield* self.withSkillLock(
            destination,
            Effect.gen(function* () {
              if (proposal.approvalIntent && proposal.approvalIntent.note !== note)
                return yield* new WorkshopError({ reason: "conflict", message: "approval retry must retain its original note" })
              if (proposal.operation !== "create" && !proposal.expectedSkillHash) {
                if (!(yield* self.exists(destination)))
                  return yield* new WorkshopError({ reason: "missing", path: destination, message: "skill does not exist at approval destination" })
                return yield* new WorkshopError({ reason: "conflict", message: "legacy proposal has no reviewed skill revision; stage a new proposal" })
              }
              const intent = proposal.approvalIntent ?? { decidedAt: self.now().toISOString(), ...(note ? { note } : {}) }
              if (!proposal.approvalIntent) {
                if (proposal.operation === "create" && (yield* self.exists(destination)))
                  return yield* new WorkshopError({ reason: "already-exists", path: destination, message: "skill already exists at approval destination" })
                if (proposal.operation !== "create") {
                  if ((yield* skillRevision(destination)) !== proposal.expectedSkillHash)
                    return yield* new WorkshopError({ reason: "conflict", path: destination, message: "skill changed since staging; stage a new proposal" })
                }
                yield* self.writeMetadata(reference, { ...proposal, content: undefined, approvalIntent: intent } as ProposalMetadata)
              }
              yield* self.applyApprovedOperation({ ...proposal, approvalIntent: intent }, destination)
              if (self.fault) yield* Effect.sync(() => self.fault!("after-effect"))
              const updated = approved(proposal, intent.decidedAt, intent.note)
              yield* self.writeMetadata(reference, updated)
              if (proposal.operation === "delete") yield* self.remove(`${destination}.deleted-${proposal.id}`)
              return { ...updated, content: proposal.content }
            }),
          )
        }),
      )
    })
  }

  reject(input: RejectInput): Effect.Effect<Proposal, WorkshopError> {
    const self = this
    return Effect.gen(function* () {
      const reference = yield* validateReference(input)
      const reason = yield* validateRequiredNote(input.reason, "rejection reason")
      return yield* self.withProposalLock(
        reference,
        Effect.gen(function* () {
          const proposal = yield* self.readProposal(reference)
          if (proposal.status !== "staged") return yield* invalidTransition(proposal, "reject")
          if (proposal.approvalIntent)
            return yield* new WorkshopError({ reason: "conflict", message: "approval is in progress; reconcile it before rejection" })
          const metadata: ProposalMetadata = {
            ...proposal,
            status: "rejected",
            decidedAt: self.now().toISOString(),
            decisionNote: reason,
          }
          yield* self.writeMetadata(reference, metadata)
          return { ...metadata, content: proposal.content }
        }),
      )
    })
  }

  private applyApprovedOperation(proposal: Proposal, destination: string): Effect.Effect<void, WorkshopError> {
    const self = this
    return Effect.gen(function* () {
      switch (proposal.operation) {
        case "create": {
          const exists = yield* self.exists(destination)
          if (exists) {
            const existing = yield* self.readPublishedContent(destination)
            if (existing !== proposal.content) {
              return yield* new WorkshopError({
                reason: "already-exists",
                path: destination,
                message: `skill ${proposal.name} already exists at the approval destination`,
              })
            }
            return
          }
          yield* self.publish(destination, proposal.content)
          return
        }
        case "update": {
          const exists = yield* self.exists(destination)
          if (!exists) {
            return yield* new WorkshopError({
              reason: "missing",
              path: destination,
              message: `skill ${proposal.name} does not exist; create it before updating`,
            })
          }
          const existing = yield* self.readPublishedContent(destination)
          if (existing === proposal.content) return
          if ((yield* skillRevision(destination)) !== proposal.expectedSkillHash)
            return yield* new WorkshopError({ reason: "conflict", path: destination, message: "skill changed during approval" })
          // Replacing the directory itself is not portable: POSIX rejects
          // a rename over a non-empty directory. Replacing SKILL.md keeps
          // the skill directory stable and uses the existing atomic-file
          // writer, so readers see either the old or the new document.
          yield* self.writeAtomically(join(destination, "SKILL.md"), proposal.content)
          return
        }
        case "delete": {
          const tombstone = `${destination}.deleted-${proposal.id}`
          const exists = yield* self.exists(destination)
          if (!exists && (yield* self.exists(tombstone))) return
          if (!exists) {
            return yield* new WorkshopError({
              reason: "missing",
              path: destination,
              message: `skill ${proposal.name} does not exist at its canonical approval destination`,
            })
          }
          if (yield* self.exists(tombstone))
            return yield* new WorkshopError({ reason: "conflict", path: destination, message: "skill and approval tombstone both exist" })
          if ((yield* skillRevision(destination)) !== proposal.expectedSkillHash)
            return yield* new WorkshopError({ reason: "conflict", path: destination, message: "skill changed during approval" })
          yield* Effect.tryPromise({ try: () => rename(destination, tombstone), catch: (cause) => io(destination, cause) })
          return
        }
      }
    })
  }

  private stage(metadata: ProposalMetadata, content: string): Effect.Effect<void, WorkshopError> {
    const self = this
    return Effect.gen(function* () {
      const root = yield* self.workshopRoot(metadata.agentID)
      const directory = join(root, metadata.id)
      const temporary = join(root, `.${metadata.id}.${crypto.randomUUID()}.tmp`)
      yield* self.makeDirectory(root)
      yield* Effect.tryPromise({
        try: () => mkdir(temporary, { mode: 0o700 }),
        catch: (cause) => io(temporary, cause),
      })
      yield* Effect.ensuring(
        Effect.gen(function* () {
          yield* self.writeFile(join(temporary, "SKILL.md"), content)
          yield* self.writeFile(join(temporary, "proposal.json"), JSON.stringify(metadata, null, 2) + "\n")
          yield* Effect.tryPromise({
            try: () => rename(temporary, directory),
            catch: (cause) => io(directory, cause),
          })
        }),
        self.remove(temporary),
      )
    })
  }

  private listForAgent(agentID: string): Effect.Effect<readonly ProposalSummary[], WorkshopError> {
    const self = this
    return Effect.gen(function* () {
      const root = yield* self.workshopRoot(agentID)
      const entries = yield* self.readDirectory(root)
      const proposalIDs = entries
        .filter((entry) => entry.isDirectory() && isProposalID(entry.name))
        .map((entry) => entry.name)
        .toSorted()
      const proposals = yield* Effect.forEach(proposalIDs, (proposalID) => self.readProposal({ agentID, proposalID }))
      return proposals.map(summary)
    })
  }

  private agentIDs(): Effect.Effect<readonly string[], WorkshopError> {
    const self = this
    return Effect.gen(function* () {
      const root = join(self.home, "agents")
      const entries = yield* self.readDirectory(root)
      return entries
        .filter((entry) => entry.isDirectory() && isAgentID(entry.name))
        .map((entry) => entry.name)
        .toSorted()
    })
  }

  private readProposal(reference: ProposalReference): Effect.Effect<Proposal, WorkshopError> {
    const self = this
    return Effect.gen(function* () {
      const directory = yield* self.proposalDirectory(reference)
      const metadata = yield* self.readMetadata(directory)
      if (metadata.id !== reference.proposalID || metadata.agentID !== reference.agentID) {
        return yield* new WorkshopError({
          reason: "corrupt-staging",
          path: directory,
          message: "proposal metadata does not match its staging path",
        })
      }
      const content = yield* self.readText(join(directory, "SKILL.md"), "corrupt-staging")
      yield* validateSkillContent(metadata.name, content)
      yield* validateMetadata(metadata, directory)
      return { ...metadata, content }
    })
  }

  private readMetadata(directory: string): Effect.Effect<ProposalMetadata, WorkshopError> {
    const self = this
    return Effect.gen(function* () {
      const path = join(directory, "proposal.json")
      const raw = yield* self.readText(path, "corrupt-staging")
      const value = yield* Effect.try({
        try: () => JSON.parse(raw),
        catch: (cause) => new WorkshopError({ reason: "corrupt-staging", path, message: message(cause) }),
      })
      const decoded = yield* decodeMetadata(value, path)
      if ((decoded as { schemaVersion?: unknown }).schemaVersion === 1) {
        const promoted = promoteLegacy(decoded as unknown as Parameters<typeof promoteLegacy>[0])
        yield* self.writeAtomically(path, JSON.stringify(promoted, null, 2) + "\n")
        return promoted
      }
      return decoded
    })
  }

  private writeMetadata(reference: ProposalReference, metadata: ProposalMetadata): Effect.Effect<void, WorkshopError> {
    const self = this
    return Effect.gen(function* () {
      const directory = yield* self.proposalDirectory(reference)
      yield* self.writeAtomically(join(directory, "proposal.json"), JSON.stringify(metadata, null, 2) + "\n")
    })
  }

  private destinationFor(proposal: Proposal): Effect.Effect<string, WorkshopError> {
    const self = this
    return Effect.gen(function* () {
      const canonical = yield* Effect.try({
        try: () =>
          proposal.scope === "global"
            ? dirname(Paths.globalSkillDirectory(self.home, proposal.name))
            : Paths.projectSkillDirectory(proposal.projectPath ?? "", proposal.name),
        catch: (cause) => new WorkshopError({ reason: "corrupt-staging", message: message(cause) }),
      })
      // Global mutations always target the canonical root. The legacy
      // `$POSITRONIC_HOME/skills` root is read-only compatibility input; a
      // legacy-only edit is staged as `create` by SkillManage so approval
      // publishes a canonical copy. Direct update/delete proposals cannot
      // silently mutate legacy files or report a no-op as approved.
      return canonical
    })
  }

  private publish(destination: string, content: string): Effect.Effect<void, WorkshopError> {
    const self = this
    return Effect.gen(function* () {
      const parent = dirname(destination)
      const temporary = join(parent, `.${basename(destination)}.${crypto.randomUUID()}.tmp`)
      yield* self.makeDirectory(parent)
      yield* Effect.tryPromise({
        try: () => mkdir(temporary, { mode: 0o700 }),
        catch: (cause) => io(temporary, cause),
      })
      yield* Effect.ensuring(
        Effect.gen(function* () {
          yield* self.writeFile(join(temporary, "SKILL.md"), content)
          yield* Effect.tryPromise({
            try: () => rename(temporary, destination),
            catch: (cause) => io(destination, cause),
          })
        }),
        self.remove(temporary),
      )
    })
  }

  private readPublishedContent(destination: string): Effect.Effect<string, WorkshopError> {
    return this.readText(join(destination, "SKILL.md"), "already-exists")
  }

  private withProposalLock<A>(
    reference: ProposalReference,
    effect: Effect.Effect<A, WorkshopError>,
  ): Effect.Effect<A, WorkshopError> {
    const self = this
    return Effect.gen(function* () {
      const directory = yield* self.proposalDirectory(reference)
      return yield* self.withLock(`${directory}.lock`, effect)
    })
  }

  private withSkillLock<A>(
    destination: string,
    effect: Effect.Effect<A, WorkshopError>,
  ): Effect.Effect<A, WorkshopError> {
    const self = this
    return Effect.gen(function* () {
      const parent = dirname(destination)
      yield* self.makeDirectory(parent)
      return yield* self.withLock(join(parent, `.${basename(destination)}.lock`), effect)
    })
  }

  private withLock<A>(path: string, effect: Effect.Effect<A, WorkshopError>): Effect.Effect<A, WorkshopError> {
    return FileLock.withLock(dirname(path), basename(path), effect).pipe(
      Effect.mapError((error) =>
        error instanceof FileLock.Error
          ? new WorkshopError({ reason: error.reason === "busy" ? "conflict" : "io", path, message: error.message })
          : error,
      ),
    )
  }

  private workshopRoot(agentID: string): Effect.Effect<string, WorkshopError> {
    return Effect.try({
      try: () => Paths.workshopRoot(this.home, agentID),
      catch: (cause) => new WorkshopError({ reason: "invalid-input", message: message(cause) }),
    })
  }

  private proposalDirectory(reference: ProposalReference): Effect.Effect<string, WorkshopError> {
    return Effect.try({
      try: () => Paths.proposalDirectory(this.home, reference.agentID, reference.proposalID),
      catch: (cause) => new WorkshopError({ reason: "invalid-input", message: message(cause) }),
    })
  }

  private readDirectory(path: string): Effect.Effect<readonly Dirent[], WorkshopError> {
    return Effect.tryPromise({
      try: () => readdir(path, { withFileTypes: true }),
      catch: (cause) =>
        new WorkshopError({ reason: isMissing(cause) ? "missing" : "io", path, message: message(cause) }),
    }).pipe(Effect.catch((error) => (error.reason === "missing" ? Effect.succeed([]) : Effect.fail(error))))
  }

  private readText(
    path: string,
    missingReason: "already-exists" | "corrupt-staging",
  ): Effect.Effect<string, WorkshopError> {
    return Effect.tryPromise({
      try: () => readFile(path, "utf8"),
      catch: (cause) => {
        if (isMissing(cause) && missingReason === "already-exists") {
          return new WorkshopError({ reason: "already-exists", path, message: "approval destination is incomplete" })
        }
        return new WorkshopError({
          reason: isMissing(cause) ? "missing" : missingReason,
          path,
          message: message(cause),
        })
      },
    })
  }

  private writeFile(path: string, content: string): Effect.Effect<void, WorkshopError> {
    return Effect.tryPromise({
      try: () => writeFile(path, content, { encoding: "utf8", mode: 0o600 }),
      catch: (cause) => io(path, cause),
    })
  }

  private writeAtomically(path: string, content: string): Effect.Effect<void, WorkshopError> {
    const self = this
    return Effect.gen(function* () {
      const temporary = join(dirname(path), `.${basename(path)}.${crypto.randomUUID()}.tmp`)
      yield* Effect.ensuring(
        Effect.gen(function* () {
          yield* Effect.tryPromise({
            try: async () => {
              const file = await open(temporary, "wx", 0o600)
              await file.writeFile(content).then(() => file.sync()).finally(() => file.close())
              await rename(temporary, path)
              const directory = await open(dirname(path), "r")
              await directory.sync().finally(() => directory.close())
            },
            catch: (cause) => io(path, cause),
          })
        }),
        self.remove(temporary),
      )
    })
  }

  private makeDirectory(path: string): Effect.Effect<void, WorkshopError> {
    return Effect.tryPromise({
      try: () => mkdir(path, { recursive: true, mode: 0o700 }),
      catch: (cause) => io(path, cause),
    })
  }

  private remove(path: string): Effect.Effect<void, never> {
    return Effect.promise(() => rm(path, { recursive: true, force: true })).pipe(Effect.ignore)
  }

  private exists(path: string): Effect.Effect<boolean, WorkshopError> {
    return Effect.tryPromise({
      try: async () => {
        await stat(path)
        return true
      },
      catch: (cause) =>
        new WorkshopError({ reason: isMissing(cause) ? "missing" : "io", path, message: message(cause) }),
    }).pipe(Effect.catch((error) => (error.reason === "missing" ? Effect.succeed(false) : Effect.fail(error))))
  }
}

function validateProposalInput(input: ProposeInput): Effect.Effect<
  {
    readonly agentID: string
    readonly name: string
    readonly content: string
    readonly description?: string
    readonly scope: "global" | "project"
    readonly projectPath?: string
    readonly operation: ProposalOperationType
    readonly acknowledgeGlobal?: boolean
  },
  WorkshopError
> {
  return Effect.gen(function* () {
    const agentID = yield* validateAgentID(input.agentID)
    const name = yield* validateSkillName(input.name)
    const content = yield* validateSkillContent(name, input.content)
    const description = yield* validateOptionalNote(input.description, "description")
    const operation = yield* validateOperation(input.operation)
    if (input.scope === "global") {
      if (input.projectPath !== undefined) {
        return yield* new WorkshopError({
          reason: "invalid-input",
          message: "global skill proposals must not include a project path",
        })
      }
      return {
        agentID,
        name,
        content,
        ...(description ? { description } : {}),
        scope: "global",
        operation,
        ...(input.acknowledgeGlobal ? { acknowledgeGlobal: input.acknowledgeGlobal } : {}),
      }
    }
    if (input.scope === "project") {
      const projectPath = yield* validateProjectPath(input.projectPath)
      return {
        agentID,
        name,
        content,
        ...(description ? { description } : {}),
        scope: "project",
        projectPath,
        operation,
      }
    }
    return yield* new WorkshopError({ reason: "invalid-input", message: "scope must be global or project" })
  })
}

function validateMetadata(metadata: ProposalMetadata, path: string): Effect.Effect<void, WorkshopError> {
  return Effect.gen(function* () {
    yield* validateAgentID(metadata.agentID).pipe(
      Effect.mapError(() => new WorkshopError({ reason: "corrupt-staging", path, message: "invalid agent ID" })),
    )
    yield* validateSkillName(metadata.name).pipe(
      Effect.mapError(() => new WorkshopError({ reason: "corrupt-staging", path, message: "invalid skill name" })),
    )
    if (metadata.scope === "global" && metadata.projectPath !== undefined) {
      return yield* new WorkshopError({
        reason: "corrupt-staging",
        path,
        message: "global proposal has a project path",
      })
    }
    if (metadata.scope === "project")
      yield* validateProjectPath(metadata.projectPath).pipe(
        Effect.mapError(
          () =>
            new WorkshopError({
              reason: "corrupt-staging",
              path,
              message: "project proposal has an invalid project path",
            }),
        ),
      )
  })
}

function validateReference(input: ProposalReference): Effect.Effect<ProposalReference, WorkshopError> {
  return Effect.gen(function* () {
    const agentID = yield* validateAgentID(input.agentID)
    const proposalID = yield* validateProposalID(input.proposalID)
    return { agentID, proposalID }
  })
}

function validateAgentID(agentID: string): Effect.Effect<string, WorkshopError> {
  return Effect.try({
    try: () => Paths.assertAgentID(agentID),
    catch: (cause) => new WorkshopError({ reason: "invalid-input", message: message(cause) }),
  })
}

function validateProposalID(proposalID: string): Effect.Effect<string, WorkshopError> {
  return Effect.try({
    try: () => Paths.assertProposalID(proposalID),
    catch: (cause) => new WorkshopError({ reason: "invalid-input", message: message(cause) }),
  })
}

function validateSkillName(name: string): Effect.Effect<string, WorkshopError> {
  return Effect.try({
    try: () => Paths.assertSkillName(name),
    catch: (cause) => new WorkshopError({ reason: "invalid-input", message: message(cause) }),
  })
}

function validateOperation(operation: unknown): Effect.Effect<ProposalOperationType, WorkshopError> {
  const value = operation ?? "create"
  if (value === "create" || value === "update" || value === "delete") return Effect.succeed(value)
  return Effect.fail(
    new WorkshopError({ reason: "invalid-input", message: "operation must be create, update, or delete" }),
  )
}

function validateProjectPath(projectPath: string | undefined): Effect.Effect<string, WorkshopError> {
  return Effect.try({
    try: () => {
      if (!projectPath) throw new Error("project skill proposals require an absolute project path")
      return dirname(dirname(dirname(Paths.projectSkillDirectory(projectPath, "valid-name"))))
    },
    catch: (cause) => new WorkshopError({ reason: "invalid-input", message: message(cause) }),
  })
}

export function validateSkillContent(name: string, content: string): Effect.Effect<string, WorkshopError> {
  if (typeof content !== "string") {
    return Effect.fail(new WorkshopError({ reason: "invalid-input", message: "skill content must be a string" }))
  }
  const frontmatter = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(content)
  if (!frontmatter?.[1]) {
    return Effect.fail(
      new WorkshopError({ reason: "invalid-input", message: "SKILL.md must begin with YAML frontmatter" }),
    )
  }
  const names = frontmatter[1].split(/\r?\n/).flatMap((line) => {
    const match = /^name:[ \t]*(?:"([^"\r\n]*)"|'([^'\r\n]*)'|([a-z0-9][a-z0-9-]{0,62}))[ \t]*(?:#.*)?$/.exec(line)
    return match ? [match[1] ?? match[2] ?? match[3] ?? ""] : []
  })
  if (names.length !== 1 || names[0] !== name) {
    return Effect.fail(
      new WorkshopError({
        reason: "invalid-input",
        message: "SKILL.md frontmatter must contain exactly one matching name",
      }),
    )
  }
  return Effect.succeed(content)
}

function validateOptionalNote(
  value: string | undefined,
  label: string,
): Effect.Effect<string | undefined, WorkshopError> {
  if (value === undefined) return Effect.succeed(undefined)
  if (typeof value !== "string")
    return Effect.fail(new WorkshopError({ reason: "invalid-input", message: `${label} must be a string` }))
  const trimmed = value.trim()
  if (!trimmed)
    return Effect.fail(new WorkshopError({ reason: "invalid-input", message: `${label} must not be empty` }))
  return Effect.succeed(trimmed)
}

function validateRequiredNote(value: string, label: string): Effect.Effect<string, WorkshopError> {
  return validateOptionalNote(value, label).pipe(
    Effect.flatMap((note) =>
      note
        ? Effect.succeed(note)
        : Effect.fail(new WorkshopError({ reason: "invalid-input", message: `${label} is required` })),
    ),
  )
}

function approved(proposal: Proposal, decidedAt: string, note: string | undefined): ProposalMetadata {
  return {
    schemaVersion: WORKSHOP_SCHEMA_VERSION,
    id: proposal.id,
    agentID: proposal.agentID,
    name: proposal.name,
    ...(proposal.description ? { description: proposal.description } : {}),
    scope: proposal.scope,
    ...(proposal.projectPath ? { projectPath: proposal.projectPath } : {}),
    status: "approved",
    createdAt: proposal.createdAt,
    decidedAt,
    operation: proposal.operation,
    ...(proposal.expectedSkillHash ? { expectedSkillHash: proposal.expectedSkillHash } : {}),
    ...(proposal.acknowledgeGlobal ? { acknowledgeGlobal: true } : {}),
    ...(proposal.idempotencyKey ? { idempotencyKey: proposal.idempotencyKey, payloadHash: proposal.payloadHash } : {}),
    ...(note ? { decisionNote: note } : {}),
  }
}

function skillRevision(directory: string): Effect.Effect<string, WorkshopError> {
  return Effect.tryPromise({
    try: async () => {
      const hash = createHash("sha256")
      const visit = async (path: string, relative: string): Promise<void> => {
        const info = await lstat(path)
        hash.update(JSON.stringify([relative, info.mode, info.size]))
        if (info.isSymbolicLink()) { hash.update(await readlink(path)); return }
        if (info.isFile()) { hash.update(await readFile(path)); return }
        if (!info.isDirectory()) throw new Error("unsupported skill directory entry")
        for (const name of (await readdir(path)).toSorted()) await visit(join(path, name), `${relative}/${name}`)
      }
      await visit(directory, "")
      return hash.digest("hex")
    },
    catch: (cause) => io(directory, cause),
  })
}

function summary(proposal: Proposal): ProposalSummary {
  const { content: _content, schemaVersion: _schemaVersion, ...metadata } = proposal
  return { ...metadata, scopeLabel: proposal.scope === "global" ? "Global Skill" : "Local Skill" }
}

function filterProposals(
  proposals: readonly ProposalSummary[],
  status: ProposalStatus | undefined,
): readonly ProposalSummary[] {
  return proposals
    .filter((proposal) => status === undefined || proposal.status === status)
    .toSorted((left, right) => right.createdAt.localeCompare(left.createdAt) || left.id.localeCompare(right.id))
}

function invalidTransition(proposal: Proposal, operation: string): Effect.Effect<never, WorkshopError> {
  return Effect.fail(
    new WorkshopError({
      reason: "invalid-transition",
      message: `cannot ${operation} a ${proposal.status} proposal`,
    }),
  )
}

function isAgentID(value: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(value)
}

function isProposalID(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value)
}

function isAlreadyExists(cause: unknown): boolean {
  return cause instanceof Error && "code" in cause && cause.code === "EEXIST"
}

function isMissing(cause: unknown): boolean {
  return cause instanceof Error && "code" in cause && cause.code === "ENOENT"
}

function io(path: string, cause: unknown): WorkshopError {
  return new WorkshopError({ reason: "io", path, message: message(cause) })
}

function message(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

export * as Store from "./store"
