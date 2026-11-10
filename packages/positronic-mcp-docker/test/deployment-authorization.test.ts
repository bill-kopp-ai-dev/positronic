import { expect, test } from "bun:test"
import { generateKeyPairSync } from "node:crypto"
import { DeploymentAuthorization } from "../src/deployment-authorization"
import { DeploymentSchema } from "../src/deployment-schema"

const digest = (value: string) => `sha256:${value.repeat(64)}`
const input = {
  id: "request-1",
  sessionID: "session-1",
  target: "agent" as const,
  candidate: { imageId: digest("a"), buildRecord: digest("b"), version: "candidate" },
  previous: { release: digest("c"), config: digest("d") },
}

test("deployment authorization binds action, target, session, request and exact payload", () => {
  const key = generateKeyPairSync("ed25519")
  const envelope = DeploymentAuthorization.issue(key.privateKey, "submit", input, {
    sessionID: input.sessionID,
    requestId: input.id,
    target: input.target,
  })

  expect(DeploymentAuthorization.check(key.publicKey, "submit", envelope, DeploymentSchema.Request).input).toEqual(input)
  expect(() =>
    DeploymentAuthorization.check(
      key.publicKey,
      "reconcile",
      envelope,
      DeploymentSchema.Request,
    ),
  ).toThrow(DeploymentAuthorization.DeploymentDenied)
  expect(() =>
    DeploymentAuthorization.check(
      key.publicKey,
      "submit",
      { ...envelope, input: { ...input, sessionID: "other-session" } },
      DeploymentSchema.Request,
    ),
  ).toThrow(DeploymentAuthorization.DeploymentDenied)
  expect(() =>
    DeploymentAuthorization.issue(key.privateKey, "submit", input, {
      sessionID: "other-session",
      requestId: input.id,
      target: input.target,
    }),
  ).toThrow(DeploymentAuthorization.DeploymentDenied)
})
