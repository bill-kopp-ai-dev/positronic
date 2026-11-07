import { Schema } from "effect"
import { enabled, request } from "./bridge"
import { VcsSchema } from "./vcs-schema"

export * as RuntimeClient from "./runtime-client"

const Name = Schema.String.check(Schema.isPattern(/^[a-z0-9][a-z0-9_-]{0,62}$/))
export const VcsCapabilities = Schema.Struct({
  version: Schema.Literal(1),
  operations: Schema.Array(Schema.String),
  repositories: Schema.Array(Schema.Struct({ project: Name, repository: Name, refs: Schema.Array(Schema.String) })),
})
export const ImageCapabilities = Schema.Struct({
  version: Schema.Literal(1),
  operations: Schema.Array(Schema.String),
  recipes: Schema.Array(
    Schema.Struct({
      project: Name,
      recipe: Name,
      serverId: Schema.optional(Schema.String),
      agentRoot: Schema.String,
      buildAvailable: Schema.optional(Schema.Boolean),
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
  createdAt: Schema.String,
  finishedAt: Schema.optional(Schema.String),
  code: Schema.optional(Schema.String),
  imageId: Schema.optional(Schema.String),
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
export class RuntimeError extends Error {
  constructor(readonly code: string) {
    super(code)
  }
}
const codes = [
  ...VcsSchema.Codes,
  "maintenance-unavailable",
  "context-invalid",
  "image-in-use",
  "engine-unavailable",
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

type Observed<A> =
  | { state: "available"; observedAt: string; grants: A }
  | {
      state: "unconfigured" | "unavailable" | "incompatible"
      observedAt: string
      code: string
    }
async function observe<A>(operation: string, schema: Schema.Decoder<A>, images = false): Promise<Observed<A>> {
  const observedAt = new Date().toISOString()
  if (!enabled()) return { state: "unconfigured", observedAt, code: "bridge-not-configured" }
  return request<unknown>(operation, [], { timeoutMs: 750, signal: AbortSignal.timeout(1000) })
    .then((raw) => {
      const envelope = images
        ? Schema.decodeUnknownOption(
            Schema.Struct({ version: Schema.Literal(1), maintenance: Schema.NullOr(Schema.Unknown) }),
          )(raw)
        : undefined
      const value = images ? (envelope?._tag === "Some" ? envelope.value.maintenance : undefined) : raw
      if (images && value === null)
        return { state: "unavailable" as const, observedAt, code: "maintenance-unavailable" }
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
    const [vcs, images] = await Promise.all([
      observe("vcs-capabilities", VcsCapabilities),
      observe("capabilities", ImageCapabilities, true),
    ])
    return { bridgeConfigured: enabled(), vcs, images, remoteHealth: "not-probed" as const }
  }
  return (directory: string, refresh = false) => {
    const key = JSON.stringify([
      process.env.POSITRONIC_MCP_EXECUTOR_SOCKET,
      process.env.POSITRONIC_MCP_EXECUTOR_TOKEN_FILE,
      directory,
    ])
    const current = cache.get(key)
    if (!refresh && current && current.expires > Date.now()) return current.value
    if (cache.size >= 32) cache.delete(cache.keys().next().value!)
    const value = read()
    cache.set(key, { expires: Date.now() + 15_000, value })
    return value
  }
}
