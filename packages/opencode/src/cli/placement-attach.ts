import { readFile } from "node:fs/promises"
import { PlacementSignature } from "@/server/placement-signature"

const instancePath = "/experimental/positronic/placement/instance"

export async function placementFetch(input: { url: string; fetch?: typeof fetch; privateKeyFile?: string }) {
  if (!input.privateKeyFile || !input.url.startsWith("https://")) return undefined
  const request = input.fetch ?? fetch
  const response = await request(new URL(instancePath, input.url))
  if (!response.ok) return undefined
  const payload = (await response.json()) as { instance?: unknown }
  if (typeof payload.instance !== "string" || !/^[a-f0-9]{64}$/.test(payload.instance)) return undefined
  const instance = payload.instance
  const privateKey = await readFile(input.privateKeyFile, "utf8")
  const sign = PlacementSignature.signer(privateKey)
  return async (url: string | URL | Request, init?: RequestInit) => {
    const current = url instanceof Request ? new Request(url, init) : new Request(url, init)
    if (!PlacementSignature.isPlacementPath(current.method, current.url, current.headers.get("origin") ?? undefined)) return request(current)
    return request(await sign(current, instance))
  }
}
