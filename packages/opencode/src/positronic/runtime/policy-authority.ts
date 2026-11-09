import { closeSync, readFileSync, readSync } from "node:fs"
import { createPrivateKey } from "node:crypto"
import { RuntimePolicyAuthorization } from "@positronic/mcp-docker/runtime-policy-authorization"

export * as RuntimePolicyAuthority from "./policy-authority"

export type Signer = (
  action: Parameters<typeof RuntimePolicyAuthorization.issue>[1],
  input: unknown,
  context: Parameters<typeof RuntimePolicyAuthorization.issue>[3],
) => ReturnType<typeof RuntimePolicyAuthorization.issue>

// The trusted server launcher passes a non-inherited descriptor. Never put a signing key in
// agent HOME, environment values or a shared mount. Bind consumption to the launch PID:
// Bun can forward its startup environment to children even after process.env deletion.
// A stale descriptor number must never consume a tool's unrelated stdin.
const descriptor = process.env.POSITRONIC_RUNTIME_POLICY_AUTHORITY_FD
const owner = process.env.POSITRONIC_RUNTIME_POLICY_AUTHORITY_PID
delete process.env.POSITRONIC_RUNTIME_POLICY_AUTHORITY_FD
delete process.env.POSITRONIC_RUNTIME_POLICY_AUTHORITY_PID
const key =
  owner === String(process.pid) && descriptor && /^(?:0|[3-9]|[1-9][0-9]+)$/.test(descriptor)
    ? (() => {
        const fd = Number(descriptor)
        const bytes = readAuthority(fd)
        closeSync(fd)
        const result = createPrivateKey(bytes)
        bytes.fill(0)
        if (result.asymmetricKeyType !== "ed25519") throw new Error("Runtime policy authority requires Ed25519")
        return result
      })()
    : undefined

export const signer: Signer | undefined = key
  ? (action, input, context) => RuntimePolicyAuthorization.issue(key, action, input, context)
  : undefined

function readAuthority(fd: number) {
  if (fd !== 0) return readFileSync(fd)
  // Docker attach may keep stdin open after delivering credentials. Framing avoids waiting for EOF.
  const header = Buffer.alloc(4)
  readExactly(fd, header)
  const length = header.readUInt32BE(0)
  if (length < 1 || length > 4096) throw new Error("Invalid runtime policy authority frame")
  const bytes = Buffer.alloc(length)
  readExactly(fd, bytes)
  return bytes
}
function readExactly(fd: number, bytes: Buffer) {
  let offset = 0
  while (offset < bytes.length) {
    const count = readSync(fd, bytes, offset, bytes.length - offset, null)
    if (count === 0) throw new Error("Incomplete runtime policy authority frame")
    offset += count
  }
}
