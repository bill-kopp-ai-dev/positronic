import { expect, test } from "bun:test"
import { createPrivateKey, createPublicKey } from "node:crypto"
import { chmod, mkdtemp, readFile, rm, stat, symlink } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DeploymentAuthorization } from "../src/deployment-authorization"
import { DeploymentKey } from "../src/deployment-key"
import { DeploymentSchema } from "../src/deployment-schema"

test("new host authority is private, exclusive and signs claims verified by its public key", async () => {
  const root = await mkdtemp(join(tmpdir(), "positronic-deployment-key-"))
  const link = `${root}-link`
  try {
    await symlink(root, link)
    await expect(DeploymentKey.provision(link)).rejects.toThrow()
    const keys = await DeploymentKey.provision(root)
    expect((await stat(keys.privateKey)).mode & 0o777).toBe(0o600)
    const input = { id: "request", sessionID: "session", target: "agent" as const,
      candidate: { imageId: `sha256:${"a".repeat(64)}`, buildRecord: `sha256:${"b".repeat(64)}`, version: "fixture" },
      previous: { release: `sha256:${"c".repeat(64)}`, config: `sha256:${"d".repeat(64)}` } }
    const signed = DeploymentAuthorization.issue(createPrivateKey(await readFile(keys.privateKey)), "submit", input,
      { requestId: input.id, sessionID: input.sessionID, target: input.target })
    expect(DeploymentAuthorization.check(createPublicKey(await readFile(keys.publicKey)), "submit", signed, DeploymentSchema.Request).input).toEqual(input)
    const original = await readFile(keys.publicKey)
    await expect(DeploymentKey.provision(root)).rejects.toThrow()
    expect(await readFile(keys.publicKey)).toEqual(original)
    await chmod(root, 0o755)
    await expect(DeploymentKey.provision(root)).rejects.toThrow("private and owned")
  } finally {
    await chmod(root, 0o700)
    await rm(root, { recursive: true, force: true })
    await rm(link, { force: true })
  }
})
