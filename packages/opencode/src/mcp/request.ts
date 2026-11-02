import type { RequestOptions } from "@modelcontextprotocol/sdk/shared/protocol.js"
import type { RequestPolicy } from "@positronic/mcp-docker/request-policy"

/** A separate timer bounds elapsed time even if progress keeps resetting the SDK timer. */
export async function request<A>(
  deadline: RequestPolicy.Deadline,
  run: (options: RequestOptions) => Promise<A>,
  signal?: AbortSignal,
) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new Error("MCP total deadline exceeded")), deadline.totalMs)
  try {
    return await run({
      timeout: deadline.idleMs,
      signal: signal ? AbortSignal.any([signal, controller.signal]) : controller.signal,
      resetTimeoutOnProgress: true,
      onprogress: () => {},
    })
  } finally {
    clearTimeout(timer)
  }
}

export * as McpRequest from "./request"
