import { createHash, createPrivateKey, createPublicKey, randomBytes, sign, verify } from "node:crypto"

const header = "x-positronic-placement"
const lifetime = 30_000
const maxNonces = 10_000
const route = /^\/experimental\/positronic\/sessions\/[^/]+\/project(?:\/requests\/[^/]+)?$/

function canonical(method: string, path: string, instance: string, expires: number, nonce: string, body: Uint8Array) {
  return JSON.stringify([
    1,
    instance,
    method,
    path,
    createHash("sha256").update(body).digest("hex"),
    expires,
    nonce,
  ])
}

function allowed(request: Request) {
  const url = new URL(request.url)
  if (!route.test(url.pathname) || request.headers.has("origin")) return false
  if (request.method === "GET") return true
  return request.method === "POST" && !url.pathname.includes("/requests/")
}

export function isPlacementPath(method: string, url: string, origin?: string) {
  const request = new Request(url, { method, headers: origin ? { origin } : undefined })
  return allowed(request)
}

export function signedValue(privatePem: string, input: { method: string; path: string; body: Uint8Array; instance: string; now?: number }) {
  const key = createPrivateKey(privatePem)
  if (key.asymmetricKeyType !== "ed25519" || !/^[a-f0-9]{64}$/.test(input.instance)) throw new Error("invalid placement signing key")
  const expires = (input.now ?? Date.now()) + lifetime
  const nonce = randomBytes(32).toString("hex")
  const signature = sign(null, Buffer.from(canonical(input.method, input.path, input.instance, expires, nonce, input.body)), key).toString("base64url")
  return `${expires}.${nonce}.${signature}`
}

export function verifyValue(publicPem: string, input: { method: string; path: string; body: Uint8Array; instance: string; value?: string; now?: number }) {
  const key = createPublicKey(publicPem)
  const match = /^(\d{13})\.([a-f0-9]{64})\.([A-Za-z0-9_-]{86})$/.exec(input.value ?? "")
  const now = input.now ?? Date.now()
  if (key.asymmetricKeyType !== "ed25519" || !/^[a-f0-9]{64}$/.test(input.instance) || !match) return false
  const expires = Number(match[1])
  if (expires <= now || expires > now + lifetime) return false
  return verify(null, Buffer.from(canonical(input.method, input.path, input.instance, expires, match[2]!, input.body)), key, Buffer.from(match[3]!, "base64url"))
}

// This primitive does not establish a trusted channel; callers must authenticate
// TLS and keep the signing key isolated before exposing it to an attach.
export function signer(privatePem: string) {
  const key = createPrivateKey(privatePem)
  if (key.asymmetricKeyType !== "ed25519") throw new Error("invalid placement signing key")
  return async (request: Request, instance: string, now = Date.now()) => {
    if (!allowed(request) || !/^[a-f0-9]{64}$/.test(instance)) throw new Error("invalid placement request")
    const expires = now + lifetime
    const nonce = randomBytes(32).toString("hex")
    const body = new Uint8Array(await request.clone().arrayBuffer())
    const url = new URL(request.url)
    const signature = sign(null, Buffer.from(canonical(request.method, url.pathname + url.search, instance, expires, nonce, body)), key).toString("base64url")
    const headers = new Headers(request.headers)
    headers.set(header, `${expires}.${nonce}.${signature}`)
    return new Request(request, { headers })
  }
}

export function verifier(publicPem: string, instance = randomBytes(32).toString("hex")) {
  const key = createPublicKey(publicPem)
  if (key.asymmetricKeyType !== "ed25519" || !/^[a-f0-9]{64}$/.test(instance))
    throw new Error("invalid placement verification configuration")
  const nonces = new Map<string, number>()
  return {
    instance,
    async verify(request: Request, now = Date.now()) {
      if (!allowed(request)) return false
      const value = request.headers.get(header)
      const match = /^(\d{13})\.([a-f0-9]{64})\.([A-Za-z0-9_-]{86})$/.exec(value ?? "")
      if (!match) return false
      const expires = Number(match[1])
      const nonce = match[2]!
      if (expires <= now || expires > now + lifetime || nonces.has(nonce)) return false
      for (const [entry, until] of nonces) if (until <= now) nonces.delete(entry)
      if (nonces.size >= maxNonces) return false
      const body = new Uint8Array(await request.clone().arrayBuffer())
      const url = new URL(request.url)
      const valid = verify(null, Buffer.from(canonical(request.method, url.pathname + url.search, instance, expires, nonce, body)), key, Buffer.from(match[3]!, "base64url"))
      // Recheck after reading the body so concurrent requests cannot reuse a nonce.
      if (!valid || nonces.has(nonce) || nonces.size >= maxNonces) return false
      nonces.set(nonce, expires)
      return true
    },
  }
}

export * as PlacementSignature from "./placement-signature"
