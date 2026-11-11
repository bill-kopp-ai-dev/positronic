import { closeSync, readFileSync, readSync } from "node:fs"
import { createPrivateKey } from "node:crypto"
import { DeploymentAuthorization } from "@positronic/mcp-docker/deployment-authorization"

export * as DeploymentAuthority from "./deployment-authority"

const descriptor = process.env.POSITRONIC_DEPLOYMENT_AUTHORITY_FD
const owner = process.env.POSITRONIC_DEPLOYMENT_AUTHORITY_PID
delete process.env.POSITRONIC_DEPLOYMENT_AUTHORITY_FD
delete process.env.POSITRONIC_DEPLOYMENT_AUTHORITY_PID

const key = owner === String(process.pid) && descriptor && /^(?:0|[3-9]|[1-9][0-9]+)$/.test(descriptor)
  ? (() => {
      const fd = Number(descriptor)
      const bytes = fd === 0 ? readFrame(fd) : readFileSync(fd)
      closeSync(fd)
      const result = createPrivateKey(bytes)
      bytes.fill(0)
      if (result.asymmetricKeyType !== "ed25519") throw new Error("deployment authority requires Ed25519")
      return result
    })()
  : undefined

/** Only the trusted server's session authorization boundary may call this. */
export const signer = key
  ? (action: Parameters<typeof DeploymentAuthorization.issue>[1], input: unknown, context: Parameters<typeof DeploymentAuthorization.issue>[3]) =>
      DeploymentAuthorization.issue(key, action, input, context)
  : undefined

function readFrame(fd: number) {
  const header = Buffer.alloc(4)
  readExactly(fd, header)
  const length = header.readUInt32BE(0)
  if (length < 1 || length > 4096) throw new Error("invalid deployment authority frame")
  const bytes = Buffer.alloc(length)
  readExactly(fd, bytes)
  return bytes
}

function readExactly(fd: number, bytes: Buffer) {
  let offset = 0
  while (offset < bytes.length) {
    const count = readSync(fd, bytes, offset, bytes.length - offset, null)
    if (count === 0) throw new Error("incomplete deployment authority frame")
    offset += count
  }
}
