import { createHash, sign, verify, type KeyObject } from "node:crypto"
import { Schema } from "effect"
import { RuntimePolicySchema } from "./runtime-policy-schema"

export * as RuntimePolicyAuthorization from "./runtime-policy-authorization"

/** Canonical, public request data only; used identically by authority, executor and CLI. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`
  if (value && typeof value === "object")
    return `{${Object.entries(value)
      .filter(([, value]) => value !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, value]) => `${JSON.stringify(key)}:${canonical(value)}`)
      .join(",")}}`
  return JSON.stringify(value) ?? "null"
}
export const hash = (value: unknown) => createHash("sha256").update(canonical(value)).digest("hex")
export function issue(
  key: KeyObject,
  action: (typeof RuntimePolicySchema.Claim.Type)["action"],
  input: unknown,
  context: { sessionID: string; requestId: string; selection: typeof RuntimePolicySchema.Selection.Type },
) {
  const claim = {
    version: 1 as const,
    action,
    resource: RuntimePolicySchema.resource(context.selection),
    payloadHash: hash(input),
    sessionID: context.sessionID,
    requestId: context.requestId,
    expiresAt: Date.now() + 60_000,
  }
  return {
    input,
    authorization: { ...claim, signature: sign(null, Buffer.from(canonical(claim)), key).toString("base64") },
  }
}
export function check(
  key: KeyObject,
  action: (typeof RuntimePolicySchema.Claim.Type)["action"],
  raw: unknown,
  schema: Schema.Decoder<unknown>,
) {
  const envelope = Schema.decodeUnknownOption(RuntimePolicySchema.Envelope)(raw)
  if (envelope._tag === "None") throw new RuntimePolicySchema.PolicyError("policy-denied")
  const claim = envelope.value.authorization
  const { signature, ...signed } = claim
  const decoded = Schema.decodeUnknownOption(schema)(envelope.value.input)
  if (decoded._tag === "None") throw new RuntimePolicySchema.PolicyError("invalid-request")
  const value = decoded.value as typeof RuntimePolicySchema.Selection.Type
  const selection = Schema.decodeUnknownSync(RuntimePolicySchema.Selection)({
    version: value.version,
    family: value.family,
    scope: value.scope,
    ...(value.project ? { project: value.project } : {}),
    ...(value.target ? { target: value.target } : {}),
  })
  if (
    claim.action !== action ||
    claim.expiresAt < Date.now() ||
    claim.expiresAt > Date.now() + 65_000 ||
    claim.payloadHash !== hash(decoded.value) ||
    claim.resource !== RuntimePolicySchema.resource(selection) ||
    !verify(null, Buffer.from(canonical(signed)), key, Buffer.from(signature, "base64"))
  )
    throw new RuntimePolicySchema.PolicyError("policy-denied")
  return { input: decoded.value, claim }
}
