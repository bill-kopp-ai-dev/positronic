import { connect } from "node:net"
import { readFile } from "node:fs/promises"
import { Schema } from "effect"
import { VcsSchema } from "./vcs-schema"
import { RuntimePolicySchema } from "./runtime-policy-schema"
import { Diagnostics } from "./diagnostics"
import { DeploymentSchema } from "./deployment-schema"

export function enabled() {
  return !!process.env.POSITRONIC_MCP_EXECUTOR_SOCKET
}

// The host bridge remains available to VCS/policy/maintenance after Docker moves
// local. An explicit backend selection avoids accidentally routing MCP back to it.
export function dockerEnabled() {
  const backend = process.env.POSITRONIC_MCP_DOCKER_BACKEND
  if (backend && !["direct", "bridge"].includes(backend)) throw new Error("Invalid MCP Docker backend")
  if (backend === "direct" && (!process.env.DOCKER_HOST?.startsWith("unix://") || process.env.DOCKER_CONTEXT))
    throw new Error("Direct MCP Docker backend requires one Unix DOCKER_HOST and no DOCKER_CONTEXT")
  if (backend === "bridge" && !enabled()) throw new Error("MCP Docker bridge is not configured")
  return backend !== "direct" && enabled()
}

export async function request<T>(
  operation: string,
  args: readonly unknown[] = [],
  options: { signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<T> {
  options.signal?.throwIfAborted()
  const token = (await readFile(process.env.POSITRONIC_MCP_EXECUTOR_TOKEN_FILE!, "utf8")).trim()
  return new Promise<T>((resolve, reject) => {
    const socket = connect(process.env.POSITRONIC_MCP_EXECUTOR_SOCKET!)
    const chunks: Buffer[] = []
    const abort = () => socket.destroy(new Error("MCP executor interrupted; inspect operation before retry"))
    options.signal?.addEventListener("abort", abort, { once: true })
    if (options.signal?.aborted) abort()
    socket.once("close", () => options.signal?.removeEventListener("abort", abort))
    socket.setTimeout(options.timeoutMs ?? (operation === "vcs-dry-run" ? 3_600_000 : 60_000), () =>
      socket.destroy(new Error("MCP executor timeout")),
    )
    socket.on("error", reject)
    socket.on("close", () => reject(new Error("MCP executor connection closed")))
    // Bun 1.3's Unix sockets can close before an asynchronous server replies
    // to a half-closed request. Keep the request side open until the response.
    socket.on("connect", () => socket.write(JSON.stringify({ version: 1, token, operation, args }) + "\n"))
    socket.on("data", (chunk) => {
      chunks.push(chunk)
      if (chunks.reduce((size, value) => size + value.length, 0) > 4 * 1024 * 1024)
        socket.destroy(new Error("MCP executor response too large"))
    })
    socket.on("end", () => {
      const json = Schema.decodeUnknownOption(Schema.UnknownFromJsonString)(Buffer.concat(chunks).toString())
      const response = Schema.decodeUnknownOption(
        Schema.Struct({
          ok: Schema.Boolean,
          value: Schema.optional(Schema.Unknown),
          diagnostic: Schema.optional(Diagnostics.Detail),
          admitted: Schema.optional(Schema.Boolean),
          code: Schema.optional(
            Schema.Literals([
              "maintenance-unavailable",
              "policy-denied",
              "context-invalid",
              "capacity",
              "job-not-found",
              "request-conflict",
              "image-in-use",
              "engine-unavailable",
              ...VcsSchema.Codes,
              ...RuntimePolicySchema.Codes,
              ...DeploymentSchema.Codes,
            ]),
          ),
        }),
      )(json._tag === "Some" ? json.value : undefined)
      if (response._tag === "None" || !response.value.ok)
        return reject(
          Object.assign(
            new Error(
              `MCP executor: ${response._tag === "Some" ? (response.value.code ?? "operation-rejected-or-incompatible") : "invalid-response"}`,
            ),
            {
              diagnostic: response._tag === "Some" ? response.value.diagnostic : undefined,
              admitted: response._tag === "Some" ? response.value.admitted : undefined,
            },
          ),
        )
      resolve(response.value.value as T)
    })
  })
}
