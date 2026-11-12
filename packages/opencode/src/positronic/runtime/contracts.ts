import { createHash } from "node:crypto"
import { Schema } from "effect"
import { VcsSchema } from "@positronic/mcp-docker/vcs-schema"
import { RuntimePolicySchema } from "@positronic/mcp-docker/runtime-policy-schema"

export * as RuntimeContracts from "./contracts"

const strict = VcsSchema.strict
const Name = Schema.String.check(Schema.isPattern(/^[a-z0-9][a-z0-9_-]{0,62}$/))
const ID = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/))
const Retry = {
  retryOf: Schema.optional(
    ID.annotate({
      description: "Prior requestId from runtime_capabilities. Recovery only: never resubmits an uncertain effect.",
    }),
  ),
  newIntent: Schema.optional(
    Schema.Boolean.annotate({
      description:
        "Explicitly start a distinct intent after inspecting an earlier interrupted call. Never use this to retry.",
    }),
  ),
}
export const inputs = {
  runtime_policy_get: RuntimePolicySchema.Selection,
  runtime_policy_update: Schema.Struct({
    ...RuntimePolicySchema.Update.fields,
    ...Retry,
    delivery: Schema.optional(Schema.Literals(["native", "cli"])),
  }).annotate(strict),
  runtime_policy_operation: Schema.Struct({ requestId: ID }).annotate(strict),
  runtime_capabilities: Schema.Struct({
    refresh: Schema.optional(Schema.Boolean),
    project: Schema.optional(Name),
    offset: Schema.optional(Schema.Number.check(Schema.isInt(), Schema.isBetween({ minimum: 0, maximum: 1_000_000 }))),
  }).annotate(strict),
  vcs_status: Schema.Struct({ project: Name, repository: Name, ref: VcsSchema.Selection.fields.ref }).annotate(strict),
  vcs_preflight: Schema.Struct({
    project: Name,
    repository: Name,
    ref: VcsSchema.Selection.fields.ref,
    expectedRemoteOid: VcsSchema.Oid,
    targetOid: VcsSchema.Oid,
  }).annotate(strict),
  vcs_publish: Schema.Struct({
    project: Name,
    repository: Name,
    ref: VcsSchema.Selection.fields.ref,
    expectedRemoteOid: VcsSchema.Oid,
    targetOid: VcsSchema.Oid,
    dryRun: Schema.optional(Schema.Boolean),
    ...Retry,
  }).annotate(strict),
  vcs_operation: Schema.Struct({ requestId: ID, action: Schema.Literals(["status", "reconcile"]) }).annotate(strict),
  image_build: Schema.Struct({ project: Name, recipe: Name, ...Retry }).annotate(strict),
  image_scan: Schema.Struct({
    project: Name,
    recipe: Name,
    imageId: Schema.String.check(Schema.isPattern(/^sha256:[a-f0-9]{64}$/)),
    ...Retry,
  }).annotate(strict),
  image_job: Schema.Struct({ requestId: ID, action: Schema.Literals(["status", "cancel"]) }).annotate(strict),
  image_authorize: Schema.Struct({ requestId: ID }).annotate(strict),
  image_remove: Schema.Struct({ requestId: ID }).annotate(strict),
}
export type Name = keyof typeof inputs
export const descriptions: Record<Name, string> = {
  runtime_policy_get:
    "Read effective host executor settings, origins, editable fields, check profiles, safe VCS checks summary and persisted/loaded revision. Supply version:1, family maintenance|vcs, scope project with explicit project and target (recipe/repository), or scope defaults only for global configuration. No policy file or credentials are exposed.",
  runtime_policy_update:
    "Change executor settings only as requested by the user. Read runtime_policy_get first; supply expectedRevision, a typed set delta and reset array for inheritance. Global defaults require explicit global intent. Host validates scopes and CAS, atomically saves and reloads, and returns a durable requestId/receipt. Does not build, push or promote. Preserve existing authorization; ask only for missing decisions. After lost response use runtime_policy_operation; retryOf queries only. rollbackOf references this session's prior backup and requires its current after revision. delivery:cli prepares a short-lived exact-payload authorization envelope for the same backend without writing.",
  runtime_policy_operation:
    "Recover this session's earlier policy update by its original requestId. Reports applied, rejected or recovery pending; never replays a write. Inspect runtime_capabilities for recoverable IDs after a lost response.",
  runtime_capabilities:
    "Discover direct Docker CLI configuration, host-managed Git/image capabilities, exact targets, effective session permissions, applicability, and recoverable requests. Direct Docker shell access does not depend on a registered project or recipe; Engine health and Buildx/Compose availability are reported as not probed. A shell build does not create a managed build/scan/SBOM receipt. Set project to query one registered project and offset to continue its bounded host-grant list. In a global session, name the registered project explicitly for host-managed work; do not infer it from the working directory or substitute a repository/recipe name. refresh bypasses the short cache. Announcements do not prove remote authentication or Engine health.",
  vcs_status:
    "Observe the remote OID of an existing granted Git branch. Use runtime_capabilities for the exact registered project, repository, and ref identifiers. The project selects the host permission scope; repository identity cannot redirect it. Does not infer ahead/behind without a graph or publish anything.",
  vcs_preflight:
    "Inspect host check requirements for an immutable commit and granted branch when requirements are unknown, changed or checks failed. Reports bounded requirement states and causes; it does not execute checks, probe the remote, reserve a ref, change policy or publish. Requirements are revalidated at publication; ready is not a guarantee of success.",
  vcs_publish:
    "Publish an existing immutable commit only when requested by the user. First observe the ref with vcs_status; supply complete expectedRemoteOid and targetOid. Host enforces checks, fast-forward and exact CAS. dryRun validates without reserving the ref. After timeout/interruption use runtime_capabilities and vcs_operation with the prior requestId; never blindly repeat or set newIntent to retry. retryOf only inspects the identical prior request.",
  vcs_operation:
    "Inspect or reconcile this session's earlier VCS request using requestId from runtime_capabilities or vcs_publish. Reconciliation observes the remote and never resubmits. job-not-found does not prove that a disconnected request cannot still be admitted.",
  image_build:
    "Historical request contract retained for recovery and receipt compatibility; this tool is no longer registered. New general builds use Docker CLI through shell. For a managed build/scan/SBOM receipt, use the host maintenance CLI with an explicit registered project, recipe, session and stable request ID.",
  image_scan:
    "Scan an existing immutable image ID for an exact registered project and recipe without rebuilding it. The host requires a managed server association or a completed build receipt for that exact project/image. The project selects the host permission scope; the recipe's OCI root is not a substitute project identity. Returns a requestId to inspect with image_job. This does not authorize or promote the image. After a lost response consult runtime_capabilities; retryOf only inspects and never rescans.",
  image_job:
    "Inspect or cancel this session's image build by requestId. Status includes imageId (Engine identity), separate configDigest/manifestDigest, imageName, verified localReference, frozen localBases and durable removal result when available; missing identity fields on older executors are unknown. Cancellation cannot undo completed effects. Interrupted jobs are not restarted automatically.",
  image_authorize:
    "Authorize only the eligible derived digest of this session's completed build+scan+SBOM job. Host checks current recipe/profile. This does not promote, activate an MCP, or approve functional testing.",
  image_remove:
    "Historical request contract retained for compatibility; this tool is no longer registered. General Docker removal uses Docker CLI through shell. Managed job removal remains available through the host maintenance CLI and retains reference, lease and rollback checks.",
}
export const Command = Schema.Union([
  Schema.Struct({ name: Schema.Literal("runtime_policy_get"), input: inputs.runtime_policy_get }),
  Schema.Struct({ name: Schema.Literal("runtime_policy_update"), input: inputs.runtime_policy_update }),
  Schema.Struct({ name: Schema.Literal("runtime_policy_operation"), input: inputs.runtime_policy_operation }),
  Schema.Struct({ name: Schema.Literal("runtime_capabilities"), input: inputs.runtime_capabilities }),
  Schema.Struct({ name: Schema.Literal("vcs_status"), input: inputs.vcs_status }),
  Schema.Struct({ name: Schema.Literal("vcs_preflight"), input: inputs.vcs_preflight }),
  Schema.Struct({ name: Schema.Literal("vcs_publish"), input: inputs.vcs_publish }),
  Schema.Struct({ name: Schema.Literal("vcs_operation"), input: inputs.vcs_operation }),
  Schema.Struct({ name: Schema.Literal("image_build"), input: inputs.image_build }),
  Schema.Struct({ name: Schema.Literal("image_scan"), input: inputs.image_scan }),
  Schema.Struct({ name: Schema.Literal("image_job"), input: inputs.image_job }),
  Schema.Struct({ name: Schema.Literal("image_authorize"), input: inputs.image_authorize }),
  Schema.Struct({ name: Schema.Literal("image_remove"), input: inputs.image_remove }),
])
export type Command = typeof Command.Type
export interface Call {
  messageID: string
  callID: string
  name: string
  input: unknown
  completed: boolean
  rejected?: boolean
}
export const hash = (input: readonly unknown[]) => createHash("sha256").update(JSON.stringify(input)).digest("hex")
export const requestId = (sessionID: string, call: Pick<Call, "messageID" | "callID">) =>
  hash(["positronic-runtime-v1", sessionID, call.messageID, call.callID])

/** A recorded pre-effect rejection is safe to correct with a new call; a transport failure is not. */
export function safeFailure(message: string, tool?: string) {
  const parsed = Schema.decodeUnknownOption(Schema.UnknownFromJsonString)(message)
  const result = Schema.decodeUnknownOption(
    Schema.Struct({ code: Schema.String, admitted: Schema.optional(Schema.Boolean) }),
  )(parsed._tag === "Some" ? parsed.value : undefined)
  return (
    result._tag === "Some" &&
    result.value.admitted !== true &&
    ((tool === "runtime_policy_update" && ["capacity", "invalid-request"].includes(result.value.code)) ||
      [
        "permission-denied",
        "invalid-input",
        "durable-call-required",
        "request-conflict",
        "policy-denied",
        "unknown-repository",
        "recipe-not-announced",
        "inspect-prior-request",
        "request-not-found",
        "permission-context-unavailable",
        "project-not-resolved",
        "policy-unavailable",
        "revision-conflict",
      ].includes(result.value.code))
  )
}

/** Stable ordering binds exactly the frozen payload, excluding recovery controls. */
export function payload(command: Command, directory: string) {
  if (command.name === "vcs_publish")
    return {
      version: 1 as const,
      project: command.input.project,
      repository: command.input.repository,
      ref: command.input.ref,
      expectedRemoteOid: command.input.expectedRemoteOid,
      targetOid: command.input.targetOid,
    }
  if (command.name === "image_build") return { project: command.input.project, recipe: command.input.recipe, directory }
  if (command.name === "image_scan")
    return { project: command.input.project, recipe: command.input.recipe, imageId: command.input.imageId, directory }
  return undefined
}
