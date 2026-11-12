import { Schema } from "effect"
import { Diagnostics } from "./diagnostics"
import { RuntimePolicySchema } from "./runtime-policy-schema"

export * as VcsSchema from "./vcs-schema"

export const strict = { parseOptions: { onExcessProperty: "error" as const } }
const Name = Schema.String.check(Schema.isPattern(/^[a-z0-9][a-z0-9_-]{0,62}$/))
const Identity = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9_-]{1,128}$/))
export const Oid = Schema.String.check(Schema.isPattern(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/))
const Ref = Schema.String.check(Schema.isPattern(/^refs\/heads\/[A-Za-z0-9][A-Za-z0-9._/-]{0,180}$/))
const Limit = Schema.Number.check(Schema.isInt(), Schema.isBetween({ minimum: 1, maximum: 3_600_000 }))
const LocalPath = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9_.\/-]+$/), Schema.isMaxLength(240))
const GithubOwner = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/))
const Ssh = Schema.Struct({
  type: Schema.Literal("ssh"),
  keyFile: Schema.String,
  knownHostsFile: Schema.String,
  agentSocket: Schema.optional(Schema.String),
}).annotate(strict)
export const Authentication = Schema.Union([Ssh, Schema.Struct({ type: Schema.Literal("local") }).annotate(strict)])
const Profile = Schema.Struct({ type: Schema.Literal("profile"), id: Name }).annotate(strict)
export const AuthenticationSetting = Schema.Union([Authentication, Profile])
export const AuthenticationProfile = Schema.Struct({
  id: Name,
  revision: Name,
  githubOwners: Schema.Array(GithubOwner),
  authentication: Authentication,
}).annotate(strict)
export const Checks = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("hook"),
    hook: LocalPath,
    bun: Schema.String,
    dependencies: Schema.Array(LocalPath),
  }).annotate(strict),
  Schema.Struct({ type: Schema.Literal("none") }).annotate(strict),
])
const RepositoryFields = {
  project: Name,
  repository: Name,
  hostRoot: Schema.String,
  remote: Schema.String,
  refs: Schema.Array(Ref),
  objectFormat: Schema.Literals(["sha1", "sha256"]),
  checks: Checks,
  timeoutMs: Limit,
  maxBytes: Schema.Number.check(Schema.isInt(), Schema.isBetween({ minimum: 1, maximum: 1024 * 1024 * 1024 })),
  maxFiles: Limit,
  maxCommits: Schema.Number.check(Schema.isInt(), Schema.isBetween({ minimum: 1, maximum: 10000 })),
}
export const Repository = Schema.Struct({
  ...RepositoryFields,
  authentication: Authentication,
  authenticationProfile: Schema.optional(Name),
  authenticationRevision: Schema.optional(Name),
  checksProfile: Schema.optional(Name),
  checksOrigin: Schema.optional(Schema.Literals(["repository", "registered-default", "project-override"])),
}).annotate(strict)
export const ProjectDiagnostic = Schema.Struct({
  project: Name,
  state: Schema.Literals([
    "granted",
    "static-override",
    "no-git",
    "no-remote",
    "unsupported-remote",
    "owner-profile-missing",
    "authentication-incompatible",
    "no-refs",
    "invalid-repository",
  ]),
  githubOwner: Schema.optional(GithubOwner),
  authenticationProfile: Schema.optional(Name),
  authenticationRevision: Schema.optional(Name),
}).annotate(strict)
const RepositoryInput = Schema.Struct({
  ...RepositoryFields,
  authentication: AuthenticationSetting,
  checks: Schema.optional(Checks),
  timeoutMs: Schema.optional(Limit),
  maxBytes: Schema.optional(RepositoryFields.maxBytes),
  maxFiles: Schema.optional(Limit),
  maxCommits: Schema.optional(RepositoryFields.maxCommits),
}).annotate(strict)
const OwnerAuthentication = Schema.Record(GithubOwner, Name)
const ProjectAuthentication = Schema.Record(Name, Name)
const RegisteredProjectDefaultsInput = Schema.Struct({
  authentication: AuthenticationSetting,
  authenticationByOwner: Schema.optional(OwnerAuthentication),
  authenticationByProject: Schema.optional(ProjectAuthentication),
  checks: Checks,
  timeoutMs: Limit,
  maxBytes: Schema.Number.check(Schema.isInt(), Schema.isBetween({ minimum: 1, maximum: 1024 * 1024 * 1024 })),
  maxFiles: Limit,
  maxCommits: Schema.Number.check(Schema.isInt(), Schema.isBetween({ minimum: 1, maximum: 10000 })),
}).annotate(strict)
export const Policy = Schema.Struct({
  stateDirectory: Schema.String,
  repositories: Schema.Array(Repository),
  projectDiagnostics: Schema.optional(Schema.Array(ProjectDiagnostic)),
  registeredProjects: Schema.optional(
    Schema.Struct({
      authentication: Authentication,
      checks: Checks,
      timeoutMs: Limit,
      maxBytes: Schema.Number.check(Schema.isInt(), Schema.isBetween({ minimum: 1, maximum: 1024 * 1024 * 1024 })),
      maxFiles: Limit,
      maxCommits: Schema.Number.check(Schema.isInt(), Schema.isBetween({ minimum: 1, maximum: 10000 })),
    }).annotate(strict),
  ),
  maxReceipts: Schema.Number.check(Schema.isInt(), Schema.isBetween({ minimum: 1, maximum: 4096 })),
}).annotate(strict)
export const PolicyFile = Schema.Struct({
  stateDirectory: Schema.String,
  repositories: Schema.Array(RepositoryInput),
  projectOverrides: Schema.optional(Schema.Record(Name, RuntimePolicySchema.VcsOverride)),
  checkProfiles: Schema.optional(Schema.Record(Name.check(Schema.isPattern(/^(?!none$)/)), Checks)),
  authenticationProfiles: Schema.optional(Schema.Array(AuthenticationProfile)),
  registeredProjects: Schema.optional(RegisteredProjectDefaultsInput),
  maxReceipts: Schema.Number.check(Schema.isInt(), Schema.isBetween({ minimum: 1, maximum: 4096 })),
}).annotate(strict)
export type Policy = typeof Policy.Type
export type PolicyFile = typeof PolicyFile.Type
export type RegisteredProjectDefaults = NonNullable<Policy["registeredProjects"]>
export const Selection = Schema.Struct({
  version: Schema.Literal(1),
  project: Name,
  repository: Name,
  ref: Ref,
}).annotate(strict)
export const Publish = Schema.Struct({
  ...Selection.fields,
  expectedRemoteOid: Oid,
  targetOid: Oid,
  sessionID: Identity,
  requestId: Identity,
}).annotate(strict)
export type Publish = typeof Publish.Type
export const Preflight = Schema.Struct({
  ...Selection.fields,
  targetOid: Oid,
  expectedRemoteOid: Oid,
}).annotate(strict)
export const Requirement = Schema.Struct({
  id: Schema.String.check(Schema.isMaxLength(128)),
  kind: Schema.Literals(["hook", "dependency-directory", "runtime", "sandbox", "git-config"]),
  location: Schema.Literals(["target-commit", "host"]),
  state: Schema.Literals(["ready", "blocked", "unknown"]),
  cause: Schema.optional(Diagnostics.RequirementCause),
  path: Schema.optional(LocalPath),
}).annotate(strict)
export const PreflightResult = Schema.Struct({
  version: Schema.Literal(1),
  selection: Selection,
  targetOid: Oid,
  expectedRemoteOid: Oid,
  observedAt: Schema.String,
  mode: Schema.Literal("requirements-only"),
  remoteHealth: Schema.Literal("not-probed"),
  executesChecks: Schema.Literal(false),
  reservesRef: Schema.Literal(false),
  effectiveChecks: Schema.Struct({
    type: Schema.Literals(["hook", "none"]),
    profile: Schema.String.check(Schema.isMaxLength(128)),
    origin: Schema.String.check(Schema.isMaxLength(64)),
    fingerprint: Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)),
  }).annotate(strict),
  requirements: Schema.Array(Requirement).check(Schema.isMaxLength(64)),
  environment: Schema.Struct({
    network: Schema.Literal("disabled"),
    path: Schema.Literal("/tools:/usr/bin"),
    dependencies: Schema.Literal("read-only"),
  }).annotate(strict),
  requirementsState: Schema.Literals(["ready", "blocked", "unknown"]),
  counts: Schema.Struct({ ready: Schema.Number, blocked: Schema.Number, unknown: Schema.Number }).annotate(strict),
  truncated: Schema.Boolean,
  nextSteps: Schema.Array(
    Schema.Literals([
      "add-required-hook",
      "provision-host-dependency",
      "repair-host-runtime",
      "review-hook-config",
      "request-profile-decision",
    ]),
  ).check(Schema.isMaxLength(5)),
}).annotate(strict)
export const Codes = [
  "vcs-unavailable",
  "invalid-request",
  "unknown-repository",
  "policy-denied",
  "source-invalid",
  "remote-ref-changed",
  "non-fast-forward",
  "request-conflict",
  "job-not-found",
  "capacity",
  "checks-failed",
  "authentication-failed",
  "remote-rejected",
  "transport-unavailable",
  "timeout",
  "result-uncertain",
] as const
export class VcsError extends Error {
  constructor(
    readonly code: (typeof Codes)[number],
    readonly diagnostic?: typeof Diagnostics.Detail.Type,
    readonly admitted = false,
  ) {
    super(`VCS: ${code}`)
  }
}
