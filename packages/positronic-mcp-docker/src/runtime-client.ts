import { Schema } from "effect"
import { enabled, request } from "./bridge"
import { VcsSchema } from "./vcs-schema"
import { Diagnostics } from "./diagnostics"
import { RuntimeImageSchema } from "./runtime-image-schema"
import { RuntimePolicySchema } from "./runtime-policy-schema"
import { DeploymentSchema } from "./deployment-schema"

export * as RuntimeClient from "./runtime-client"

const Name = Schema.String.check(Schema.isPattern(/^[a-z0-9][a-z0-9_-]{0,62}$/))
export const PolicyCapabilities = Schema.Struct({
  version: Schema.Literal(1),
  operations: Schema.Array(Schema.String),
  families: Schema.Array(Schema.String),
  authorization: Schema.Literal("signed-session-decision"),
  editableFields: Schema.Struct({ maintenance: Schema.Array(Schema.String), vcs: Schema.Array(Schema.String) }),
})
export const VcsCapabilities = Schema.Struct({
  version: Schema.Literal(1),
  operations: Schema.Array(Schema.String),
  repositories: Schema.Array(Schema.Struct({ project: Name, repository: Name, refs: Schema.Array(Schema.String) })),
  projectDiagnostics: Schema.optional(Schema.Array(VcsSchema.ProjectDiagnostic)),
})
export const ImageCapabilities = Schema.Struct({
  version: Schema.Literal(1),
  operations: Schema.Array(Schema.String),
  imageReferences: Schema.optional(
    Schema.Struct({
      version: Schema.Literal(1),
      builder: Schema.String,
      driver: Schema.String,
      store: Schema.String,
      localBases: Schema.String,
      removal: Schema.String,
    }),
  ),
  recipes: Schema.Array(
    Schema.Struct({
      project: Name,
      recipe: Name,
      serverId: Schema.optional(Schema.String),
      association: Schema.optional(
        Schema.Union([
          Schema.Struct({ state: Schema.Literal("verified"), serverId: Schema.String }),
          Schema.Struct({ state: Schema.Literal("unverified"), serverId: Schema.String }),
          Schema.Struct({ state: Schema.Literal("not-configured") }),
        ]),
      ),
      agentRoot: Schema.String,
      buildAvailable: Schema.optional(Schema.Boolean),
      buildIssue: Schema.optional(
        Schema.Literals([
          "context-unavailable",
          "dockerfile-unavailable",
          "dockerignore-unavailable",
          "dockerfile-outside-context",
        ]),
      ),
      effectiveRecipe: Schema.optional(RuntimeImageSchema.EffectiveRecipe),
      scanGate: Schema.Union([Schema.String, Schema.Array(Schema.String)]),
    }),
  ),
})
export const ImageJob = Schema.Struct({
  id: Schema.String,
  operation: Schema.optional(Schema.Literals(["build", "scan"])),
  input: Schema.Struct({ project: Name, recipe: Name, sessionID: Schema.String }),
  state: Schema.Literals(["queued", "running", "succeeded", "failed", "cancelled", "interrupted"]),
  phase: Schema.String,
  exitCode: Schema.optional(Schema.Number),
  diagnostic: Schema.optional(Diagnostics.Detail),
  effectiveRecipe: Schema.optional(RuntimeImageSchema.EffectiveRecipe),
  recipeSha256: Schema.optional(Schema.String),
  events: Schema.optional(
    Schema.Array(
      Schema.Struct({
        phase: Schema.String,
        at: Schema.String,
        exitCode: Schema.optional(Schema.Number),
        diagnostic: Schema.optional(Diagnostics.Detail),
      }),
    ),
  ),
  createdAt: Schema.String,
  finishedAt: Schema.optional(Schema.String),
  code: Schema.optional(Schema.String),
  imageId: Schema.optional(Schema.String),
  ...RuntimeImageSchema.IdentityFields,
  localBases: Schema.optional(Schema.Array(RuntimeImageSchema.LocalBase)),
  removal: Schema.optional(RuntimeImageSchema.Removal),
  contextSha256: Schema.optional(Schema.String),
  scanSha256: Schema.optional(Schema.String),
  sbomSha256: Schema.optional(Schema.String),
  scannerSha256: Schema.optional(Schema.String),
  scannerVersion: Schema.optional(Schema.String),
  vulnerabilityDbVersion: Schema.optional(Schema.Number),
  vulnerabilityDbUpdatedAt: Schema.optional(Schema.String),
  vulnerabilityDbNextUpdate: Schema.optional(Schema.String),
  vulnerabilityDbDownloadedAt: Schema.optional(Schema.String),
  gate: Schema.optional(Schema.Array(Schema.Literals(["LOW", "MEDIUM", "HIGH", "CRITICAL"]))),
  findings: Schema.optional(Schema.Number),
  dirty: Schema.optional(Schema.Boolean),
  commit: Schema.optional(Schema.String),
})
export const ImageRemoval = Schema.Union([RuntimeImageSchema.Removal, Schema.Struct({ removed: Schema.String })])
export class RuntimeError extends Error {
  constructor(readonly code: string) {
    super(code)
  }
}
const codes = [
  ...VcsSchema.Codes,
  ...RuntimePolicySchema.Codes,
  ...DeploymentSchema.Codes,
  "maintenance-unavailable",
  "context-invalid",
  "image-in-use",
  "engine-unavailable",
  "base-unavailable",
  "base-gate-insufficient",
  "local-base-invalid",
  "image-reference-unsupported",
  "image-identity-unverified",
  "image-name-conflict",
  "operation-rejected-or-incompatible",
  "invalid-response",
]
export function errorCode(error: unknown) {
  if (error instanceof RuntimeError) return error.code
  const message = error instanceof Error ? error.message : ""
  if (message === "MCP executor interrupted; inspect operation before retry") return "interrupted"
  return (
    codes.find((code) => message === `MCP executor: ${code}`) ??
    (message.includes("timeout") ? "timeout" : "executor-unavailable")
  )
}
export async function call<A>(
  operation: string,
  args: readonly unknown[],
  schema: Schema.Decoder<A>,
  signal?: AbortSignal,
) {
  const raw = await request<unknown>(operation, args, { signal })
  const parsed = Schema.decodeUnknownOption(schema)(raw)
  if (parsed._tag === "None") throw new RuntimeError("incompatible-response")
  return parsed.value
}

export function deployment(action: "submit" | "status" | "reconcile", envelope: unknown, signal?: AbortSignal) {
  return call(`deployment-${action}`, [envelope], DeploymentSchema.Status, signal)
}

type Observed<A> =
  | { state: "available"; observedAt: string; grants: A }
  | {
      state: "unconfigured" | "unavailable" | "incompatible"
      observedAt: string
      code: string
    }
async function observe<A>(
  operation: string,
  schema: Schema.Decoder<A>,
  images: boolean | "policy" = false,
): Promise<Observed<A>> {
  const observedAt = new Date().toISOString()
  if (!enabled()) return { state: "unconfigured", observedAt, code: "bridge-not-configured" }
  return request<unknown>(operation, [], { timeoutMs: 750, signal: AbortSignal.timeout(1000) })
    .then((raw) => {
      const envelope = images
        ? Schema.decodeUnknownOption(
            Schema.Struct({
              version: Schema.Literal(1),
              maintenance: Schema.optional(Schema.NullOr(Schema.Unknown)),
              maintenanceResolution: Schema.optional(Schema.Literals(["resolved", "reload-failed"])),
              policy: Schema.optional(Schema.NullOr(Schema.Unknown)),
            }),
          )(raw)
        : undefined
      const value = images
        ? envelope?._tag === "Some"
          ? images === "policy"
            ? envelope.value.policy
            : envelope.value.maintenance
          : undefined
        : raw
      if (images && value == null)
        return {
          state: "unavailable" as const,
          observedAt,
          code:
            images === "policy"
              ? "policy-unavailable"
              : envelope?._tag === "Some" && envelope.value.maintenanceResolution === "reload-failed"
                ? "policy-reload-failed"
                : "maintenance-unavailable",
        }
      const parsed = Schema.decodeUnknownOption(schema)(value)
      return parsed._tag === "Some"
        ? { state: "available" as const, observedAt, grants: parsed.value }
        : { state: "incompatible" as const, observedAt, code: "incompatible-response" }
    })
    .catch((error: unknown) => ({ state: "unavailable" as const, observedAt, code: errorCode(error) }))
}

/** Cache only host announcements. Session authorization is deliberately outside this cache. */
export function discovery() {
  const cache = new Map<string, { expires: number; value: ReturnType<typeof read> }>()
  const read = async () => {
    const [vcs, images, policy] = await Promise.all([
      observe("vcs-capabilities", VcsCapabilities),
      observe("capabilities", ImageCapabilities, true),
      observe("capabilities", PolicyCapabilities, "policy"),
    ])
    return { bridgeConfigured: enabled(), vcs, images, policy, remoteHealth: "not-probed" as const }
  }
  return async (directory: string, refresh = false, project?: string) => {
    const key = JSON.stringify([
      process.env.POSITRONIC_MCP_EXECUTOR_SOCKET,
      process.env.POSITRONIC_MCP_EXECUTOR_TOKEN_FILE,
      directory,
    ])
    const current = cache.get(key)
    const value = !refresh && current && current.expires > Date.now() ? current.value : read()
    if (value !== current?.value) {
      if (cache.size >= 32) cache.delete(cache.keys().next().value!)
      cache.set(key, { expires: Date.now() + 15_000, value })
    }
    const state = await value
    if (!project) return state
    const vcs =
      state.vcs.state === "available"
        ? {
            ...state.vcs,
            grants: {
              ...state.vcs.grants,
              repositories: state.vcs.grants.repositories.filter((item) => item.project === project),
              projectDiagnostics: state.vcs.grants.projectDiagnostics?.filter((item) => item.project === project),
            },
          }
        : state.vcs
    const images =
      state.images.state === "available"
        ? {
            ...state.images,
            grants: {
              ...state.images.grants,
              recipes: state.images.grants.recipes.filter((item) => item.project === project),
            },
          }
        : state.images
    return {
      ...state,
      vcs,
      images,
    }
  }
}
