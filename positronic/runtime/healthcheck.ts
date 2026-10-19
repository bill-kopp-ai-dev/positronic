import { password, port } from "./common"

async function check() {
  const response = await fetch(`http://127.0.0.1:${port()}/global/health`, {
    headers: {
      Authorization: `Basic ${Buffer.from(`${process.env.OPENCODE_SERVER_USERNAME ?? "opencode"}:${password()}`).toString("base64")}`,
    },
    redirect: "error",
    signal: AbortSignal.timeout(2000),
  })
  if (response.status !== 200 || !response.body) return false
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  const length = { value: 0 }
  for (;;) {
    const next = await reader.read()
    if (next.done) break
    length.value += next.value.length
    if (length.value > 16384) {
      await reader.cancel()
      return false
    }
    chunks.push(next.value)
  }
  const result = JSON.parse(Buffer.concat(chunks).toString("utf8")) as { healthy?: unknown; version?: unknown }
  return result.healthy === true && typeof result.version === "string" && result.version.length > 0
}

const healthy = await check().catch(() => false)
if (!healthy) console.error("positronic health: unavailable")
process.exit(healthy ? 0 : 1)
