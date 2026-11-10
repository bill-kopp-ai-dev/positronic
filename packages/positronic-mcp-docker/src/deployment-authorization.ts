export * as DeploymentAuthorization from "./deployment-authorization"

import { sign, verify, type KeyObject } from "node:crypto"
import { Schema } from "effect"
import { canonical, hash } from "./runtime-policy-authorization"
import { DeploymentSchema } from "./deployment-schema"

const strict = { parseOptions: { onExcessProperty: "error" as const } }

/** Deployment owns its own authorization family; maintenance and vcs grants never imply a cut. */
export const Action = Schema.Literals(["submit", "status", "reconcile"])

export const Claim = Schema.Struct({
  version: Schema.Literal(1),
  action: Action,
  resource: Schema.String.check(Schema.isMinLength(1)),
  payloadHash: Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)),
  sessionID: DeploymentSchema.ID,
  requestId: DeploymentSchema.ID,
  expiresAt: Schema.Number.check(Schema.isInt(), Schema.isBetween({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER })),
  signature: Schema.String.check(Schema.isMaxLength(128)),
}).annotate(strict)
export type Claim = typeof Claim.Type

export const Envelope = Schema.Struct({ input: Schema.Unknown, authorization: Claim }).annotate(strict)

export class DeploymentDenied extends Error {
  constructor(readonly code: "deployment-denied") {
    super(code)
  }
}

export function resource(target: typeof DeploymentSchema.Target.Type) {
  return `deployment/${target}`
}

export function issue(
  key: KeyObject,
  action: typeof Action.Type,
  input: unknown,
  context: {
    readonly sessionID: string
    readonly requestId: string
    readonly target: typeof DeploymentSchema.Target.Type
  },
) {
  const payload = input as { target?: unknown; sessionID?: unknown; id?: unknown; requestId?: unknown }
  if (
    payload.target !== context.target ||
    payload.sessionID !== context.sessionID ||
    (payload.id ?? payload.requestId) !== context.requestId
  )
    throw new DeploymentDenied("deployment-denied")
  const claim = {
    version: 1 as const,
    action,
    resource: resource(context.target),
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

/**
 * Verifies a deployment claim against the exact payload the host is about to act
 * on. A claim authorizes one action for one target and one payload hash; it
 * never authorizes a family of maintenance or vcs operations.
 */
export function check(
  key: KeyObject,
  action: typeof Action.Type,
  raw: unknown,
  schema: Schema.Decoder<unknown>,
) {
  const envelope = Schema.decodeUnknownOption(Envelope)(raw)
  if (envelope._tag === "None") throw new DeploymentDenied("deployment-denied")
  const claim = envelope.value.authorization
  const decoded = Schema.decodeUnknownOption(schema)(envelope.value.input)
  if (decoded._tag === "None") throw new DeploymentDenied("deployment-denied")
  verifyClaim(key, action, decoded.value, claim, Date.now())
  return { input: decoded.value, claim }
}

/** Revalidates the exact signed claim at its durable acceptance time after a restart. */
export function verifyClaim(
  key: KeyObject,
  action: typeof Action.Type,
  input: unknown,
  claim: Claim,
  acceptedAt: number,
) {
  const { signature, ...signed } = claim
  const payload = input as { target?: unknown; sessionID?: unknown; id?: unknown; requestId?: unknown }
  const target = payload.target
  if (
    typeof target !== "string" ||
    !Number.isSafeInteger(acceptedAt) ||
    acceptedAt < 0 ||
    claim.action !== action ||
    claim.expiresAt < acceptedAt ||
    claim.expiresAt > acceptedAt + 65_000 ||
    claim.sessionID !== payload.sessionID ||
    claim.requestId !== (payload.id ?? payload.requestId) ||
    claim.payloadHash !== hash(input) ||
    claim.resource !== `deployment/${target}` ||
    !verify(null, Buffer.from(canonical(signed)), key, Buffer.from(signature, "base64"))
  )
    throw new DeploymentDenied("deployment-denied")
}
