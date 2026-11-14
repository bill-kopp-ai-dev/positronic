import { readFile } from "node:fs/promises"
import { createHash, X509Certificate } from "node:crypto"
import { PlacementSignature } from "@/server/placement-signature"

const instancePath = "/experimental/positronic/placement/instance"

export async function placementFetch(input: { url: string; headers?: HeadersInit; privateKeyFile?: string }) {
  if (!input.privateKeyFile || !input.url.startsWith("https://")) return undefined
  const caFile = process.env.POSITRONIC_TLS_CA_FILE
  const serverName = process.env.POSITRONIC_TLS_SERVER_NAME
  const expectedPin = process.env.POSITRONIC_TLS_SERVER_CERT_SHA256
  if (!caFile || !serverName || !expectedPin || !/^[a-f0-9]{64}$/.test(expectedPin)) throw new Error("placement TLS trust is incomplete")
  const base = new URL(input.url)
  if (base.hostname !== serverName) throw new Error("placement TLS hostname is not pinned")
  const certFile = process.env.POSITRONIC_TLS_CERT_FILE
  const keyFile = process.env.POSITRONIC_TLS_KEY_FILE
  if (certFile || keyFile) throw new Error("placement attach must not receive server TLS private material")
  const ca = await readFile(caFile)
  const serverCert = process.env.POSITRONIC_TLS_SERVER_CERT_FILE
  if (!serverCert) throw new Error("placement TLS certificate pin is not configured")
  const configuredPin = createHash("sha256").update(new X509Certificate(await readFile(serverCert)).raw).digest("hex")
  if (configuredPin !== expectedPin) throw new Error("placement TLS certificate pin does not match")
  const request = (url: string | URL | Request, init?: RequestInit) => {
    const headers = new Headers(input.headers)
    if (url instanceof Request) url.headers.forEach((value, key) => headers.set(key, value))
    new Headers(init?.headers).forEach((value, key) => headers.set(key, value))
    return fetch(url, {
    ...init,
    headers,
    redirect: "error",
    // Bun's fetch performs hostname, chain and validity checks for this CA.
    tls: { ca, rejectUnauthorized: true },
    } as RequestInit & { tls: { ca: Uint8Array; rejectUnauthorized: boolean } })
  }
  const response = await request(new URL(instancePath, input.url), undefined)
  if (!response.ok) return undefined
  const payload = (await response.json()) as { instance?: unknown }
  if (typeof payload.instance !== "string" || !/^[a-f0-9]{64}$/.test(payload.instance)) return undefined
  const instance = payload.instance
  const privateKey = await readFile(input.privateKeyFile, "utf8")
  const sign = PlacementSignature.signer(privateKey)
  return async (url: string | URL | Request, init?: RequestInit) => {
    const current = url instanceof Request ? new Request(url, init) : new Request(url, init)
    const target = new URL(current.url)
    if (target.protocol !== "https:" || target.hostname !== serverName) throw new Error("placement destination is not pinned")
    if (!PlacementSignature.isPlacementPath(current.method, current.url, current.headers.get("origin") ?? undefined)) return request(current, undefined)
    return request(await sign(current, instance), undefined)
  }
}
