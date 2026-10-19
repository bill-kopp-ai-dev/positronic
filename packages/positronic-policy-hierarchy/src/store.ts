import { appendFile, mkdir } from "node:fs/promises"
import { dirname } from "node:path"
import { Effect, Schema, Semaphore } from "effect"
import { Wildcard } from "@positronic/opencode-core/util/wildcard"
import { Paths as ProjectPaths } from "@positronic/projects"
import * as Paths from "./paths"
import { Document, PolicyError } from "./schema"
import type {
  AuditEvent as AuditEventType,
  AuthorizeInput,
  Decision as DecisionType,
  Document as DocumentType,
  EffectiveAction,
  Rule as RuleType,
  Scope,
} from "./schema"

interface Candidate {
  readonly action: EffectiveAction
  readonly scope: Scope
  readonly matched?: RuleType
}

export interface PolicyStoreOptions {
  readonly home: string
  readonly now?: () => Date
}

export class PolicyStore {
  private readonly home: string
  private readonly now: () => Date
  private readonly sessionRules = new Map<string, readonly RuleType[]>()
  private readonly auditSemaphore = Semaphore.makeUnsafe(1)

  constructor(options: PolicyStoreOptions) {
    this.home = options.home
    this.now = options.now ?? (() => new Date())
  }

  authorize(input: AuthorizeInput): Effect.Effect<DecisionType, PolicyError> {
    const self = this
    return Effect.gen(function* () {
      if (!input.permission || !input.pattern) {
        return yield* new PolicyError({ reason: "invalid-input", message: "permission and pattern must not be empty" })
      }
      const global = yield* self.read(Paths.globalPolicyPath(self.home))
      const project = input.projectPath ? yield* self.read(Paths.projectPolicyPath(input.projectPath)) : undefined
      const workspace =
        input.projectPath && input.workspaceID
          ? yield* self.readWorkspace(input.projectPath, input.workspaceID)
          : undefined
      const session = input.sessionID ? self.sessionRules.get(input.sessionID) ?? [] : []
      const decision = resolve(input, global, project, workspace, session)
      const event: AuditEventType = {
        ts: self.now().toISOString(),
        level: "info",
        permission: input.permission,
        pattern: auditPattern(input.pattern),
        action: decision.action,
        scope: decision.scope,
        ...(input.projectPath ? { projectKey: ProjectPaths.projectKeyForPath(input.projectPath) } : {}),
        ...(input.sessionID ? { sessionID: input.sessionID } : {}),
        ...(input.scheduleID ? { scheduleID: input.scheduleID } : {}),
        ...(input.scheduleRunID ? { scheduleRunID: input.scheduleRunID } : {}),
        ...(input.callID ? { callID: input.callID } : {}),
      }
      yield* self.appendAudit(event)
      return decision
    })
  }

  trustedCatalog(input: { projectPath: string; workspaceID?: string; reference: string; digest: string }): Effect.Effect<boolean, PolicyError> {
    const self = this
    return Effect.gen(function* () {
      if (
        !input.projectPath ||
        !/^sha256:[a-f0-9]{64}$/.test(input.digest) ||
        !/^[a-z0-9][a-z0-9.-]*(?::[0-9]{1,5})?(?:\/[a-z0-9][a-z0-9._-]*)+(?::[a-zA-Z0-9][a-zA-Z0-9._-]*|@sha256:[a-f0-9]{64})$/.test(input.reference) ||
        /:latest(?:$|@)/i.test(input.reference)
      ) return false
      const project = yield* self.read(Paths.projectPolicyPath(input.projectPath))
      const global = yield* self.read(Paths.globalPolicyPath(self.home))
      const workspace = input.workspaceID ? yield* self.readWorkspace(input.projectPath, input.workspaceID) : undefined
      const matches = (entries: readonly { reference: string; digest: string }[]) =>
        entries.some((entry) => entry.reference === input.reference && entry.digest === input.digest)
      if (!matches(project?.mcp?.trustedCatalogs ?? [])) return false
      if (global?.mcp && !matches(global.mcp.trustedCatalogs)) return false
      if (workspace?.mcp && !matches(workspace.mcp.trustedCatalogs)) return false
      return true
    })
  }

  setSessionRules(sessionID: string, rules: readonly RuleType[]): Effect.Effect<void, PolicyError> {
    return Effect.try({
      try: () => {
        if (!sessionID) throw new PolicyError({ reason: "invalid-input", message: "session ID must not be empty" })
        if (rules.some((rule) => rule.action !== "allow" && rule.action !== "deny")) {
          throw new PolicyError({ reason: "invalid-input", message: "session rules only allow explicit allow or deny" })
        }
        this.sessionRules.set(sessionID, [...rules])
      },
      catch: (cause) => (cause instanceof PolicyError ? cause : new PolicyError({ reason: "invalid-input", message: message(cause) })),
    })
  }

  clearSessionRules(sessionID: string): Effect.Effect<void> {
    return Effect.sync(() => {
      this.sessionRules.delete(sessionID)
    })
  }

  document(input: { projectPath?: string; workspaceID?: string }): Effect.Effect<{
    readonly global?: DocumentType
    readonly project?: DocumentType
    readonly workspace?: DocumentType
  }, PolicyError> {
    const self = this
    return Effect.gen(function* () {
      const global = yield* self.read(Paths.globalPolicyPath(self.home))
      const project = input.projectPath ? yield* self.read(Paths.projectPolicyPath(input.projectPath)) : undefined
      const workspace =
        input.projectPath && input.workspaceID
          ? yield* self.readWorkspace(input.projectPath, input.workspaceID)
          : undefined
      return {
        ...(global ? { global } : {}),
        ...(project ? { project } : {}),
        ...(workspace ? { workspace } : {}),
      }
    })
  }

  private readWorkspace(projectPath: string, workspaceID: string): Effect.Effect<DocumentType | undefined, PolicyError> {
    return Effect.try({
      try: () => Paths.workspacePolicyPath(projectPath, workspaceID),
      catch: (cause) => new PolicyError({ reason: "invalid-input", message: message(cause) }),
    }).pipe(Effect.flatMap((path) => this.read(path)))
  }

  private read(path: string): Effect.Effect<DocumentType | undefined, PolicyError> {
    return Effect.gen(function* () {
      const exists = yield* Effect.tryPromise({
        try: () => Bun.file(path).exists(),
        catch: (cause) => io(path, cause),
      })
      if (!exists) return undefined
      const raw = yield* Effect.tryPromise({
        try: () => Bun.file(path).text(),
        catch: (cause) => io(path, cause),
      })
      const parsed = yield* Effect.try({
        try: () => JSON.parse(raw),
        catch: (cause) => new PolicyError({ reason: "corrupt-policy", path, message: message(cause) }),
      })
      return yield* Schema.decodeUnknownEffect(Document)(parsed).pipe(
        Effect.mapError((cause) => new PolicyError({ reason: "corrupt-policy", path, message: message(cause) })),
        Effect.flatMap((document) =>
          document.mcp && document.schemaVersion !== 2
            ? Effect.fail(new PolicyError({ reason: "corrupt-policy", path, message: "MCP trust requires policy schemaVersion 2" }))
            : Effect.succeed(document),
        ),
      )
    })
  }

  private appendAudit(event: AuditEventType): Effect.Effect<void, PolicyError> {
    const self = this
    const path = Paths.auditLogPath(self.home)
    return self.auditSemaphore.withPermits(1)(
      Effect.tryPromise({
        try: async () => {
          await mkdir(dirname(path), { recursive: true, mode: 0o700 })
          await appendFile(path, JSON.stringify(event) + "\n", { encoding: "utf8", mode: 0o600 })
        },
        catch: (cause) => io(path, cause),
      }),
    )
  }
}

function resolve(
  input: AuthorizeInput,
  global: DocumentType | undefined,
  project: DocumentType | undefined,
  workspace: DocumentType | undefined,
  session: readonly RuleType[],
): DecisionType {
  const trust = workspace?.trust ?? project?.trust ?? global?.trust ?? "default"
  const trustScope: Scope = workspace?.trust ? "workspace" : project?.trust ? "project" : global?.trust ? "global" : "inherited"
  const inheritedRules = input.scheduleID
    ? (input.inheritedRules ?? []).filter((rule) => rule.action === "deny")
    : input.inheritedRules ?? []
  const sessionRules = input.scheduleID ? session.filter((rule) => rule.action === "deny") : session
  const candidates = [
    candidateForDocument(global, "global", input),
    candidateForDocument(project, "project", input),
    candidateForDocument(workspace, "workspace", input),
    candidateForRules(inheritedRules, "inherited", input),
    candidateForRules(sessionRules, "session", input),
    candidateForRules(input.scheduleRules ?? [], "schedule", input),
  ].filter((candidate): candidate is Candidate => candidate !== undefined)
  const selected = candidates.toSorted(compareCandidates)[0]
  if (selected?.action === "deny") return { action: "deny", scope: selected.scope, trust, ...(selected.matched ? { matched: selected.matched } : {}) }
  if (selected?.action === "allow") return { action: "allow", scope: selected.scope, trust, ...(selected.matched ? { matched: selected.matched } : {}) }
  const scheduleTrigger = input.permission.startsWith("schedule.trigger.")
  if (trust === "full" && (!input.scheduleID || scheduleTrigger)) {
    return { action: "allow", scope: trustScope, trust, ...(selected?.matched ? { matched: selected.matched } : {}) }
  }
  if (selected?.action === "ask") return { action: "ask", scope: selected.scope, trust, ...(selected.matched ? { matched: selected.matched } : {}) }
  if (input.scheduleID) return { action: "ask", scope: "schedule", trust }
  if (trust === "minimal") return { action: "ask", scope: trustScope, trust }
  return { action: "ask", scope: "inherited", trust }
}

function candidateForDocument(document: DocumentType | undefined, scope: Scope, input: AuthorizeInput): Candidate | undefined {
  if (!document) return undefined
  const rule = document.rules?.findLast((item) => matches(item, input))
  if (rule && rule.action !== "inherit") return { action: rule.action, scope, matched: rule }
  if (document.default && document.default !== "inherit") return { action: document.default, scope }
  return undefined
}

function candidateForRules(rules: readonly RuleType[], scope: Scope, input: AuthorizeInput): Candidate | undefined {
  const rule = rules.findLast((item) => matches(item, input))
  if (!rule || rule.action === "inherit") return undefined
  return { action: rule.action, scope, matched: rule }
}

function matches(rule: RuleType, input: AuthorizeInput): boolean {
  return Wildcard.match(input.permission, rule.permission) && Wildcard.match(input.pattern, rule.pattern)
}

function compareCandidates(left: Candidate, right: Candidate): number {
  const action = actionPriority(right.action) - actionPriority(left.action)
  if (action !== 0) return action
  return scopePriority(right.scope) - scopePriority(left.scope)
}

function actionPriority(action: EffectiveAction): number {
  if (action === "deny") return 3
  if (action === "allow") return 2
  return 1
}

function scopePriority(scope: Scope): number {
  if (scope === "session") return 6
  if (scope === "workspace") return 5
  if (scope === "project") return 4
  if (scope === "global") return 3
  if (scope === "schedule") return 2
  return 1
}

function io(path: string, cause: unknown): PolicyError {
  return new PolicyError({ reason: "io", path, message: message(cause) })
}

function message(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

function auditPattern(pattern: string): string {
  const redacted = pattern
    .replace(/\b(authorization|token|secret|password|api[_-]?key)\s*=\s*[^\s]+/gi, "$1=[REDACTED]")
    .replace(/\bBearer\s+[^\s]+/gi, "Bearer [REDACTED]")
  if (!URL.canParse(redacted)) return redacted
  const url = new URL(redacted)
  if (url.username) url.username = "[REDACTED]"
  if (url.password) url.password = "[REDACTED]"
  for (const key of url.searchParams.keys()) {
    if (/^(authorization|token|secret|password|api[_-]?key)$/i.test(key)) url.searchParams.set(key, "[REDACTED]")
  }
  return url.toString()
}

export * as Store from "./store"
