import { PlacementSignature } from "./placement-signature"
import { readFileSync } from "node:fs"
import { randomBytes } from "node:crypto"

export * as PlacementAuthority from "./placement-authority"

const publicFile = process.env.POSITRONIC_PLACEMENT_PUBLIC_KEY_FILE
const publicKey = publicFile ? readFileSync(publicFile, "utf8") : undefined
const instance = randomBytes(32).toString("hex")
const nonces = new Map<string, number>()

export function instanceID() {
  return instance
}

export function enabled() {
  return Boolean(publicKey && process.env.POSITRONIC_TLS_CERT_FILE && process.env.POSITRONIC_TLS_KEY_FILE)
}

export function verify(input: { method: string; path: string; body: string; origin?: string; value?: string; now?: number }) {
  if (!enabled() || !PlacementSignature.isPlacementPath(input.method, `https://placement.invalid${input.path}`, input.origin)) return false
  if (!publicKey) return false
  const match = /^(\d{13})\.([a-f0-9]{64})\./.exec(input.value ?? "")
  const now = input.now ?? Date.now()
  if (!match || nonces.has(match[2]!)) return false
  for (const [nonce, expires] of nonces) if (expires <= now) nonces.delete(nonce)
  if (nonces.size >= 10_000) return false
  const valid = PlacementSignature.verifyValue(publicKey, { method: input.method, path: input.path, body: Buffer.from(input.body), instance, value: input.value, now })
  if (!valid || nonces.has(match[2]!) || nonces.size >= 10_000) return false
  nonces.set(match[2]!, Number(match[1]))
  return true
}
