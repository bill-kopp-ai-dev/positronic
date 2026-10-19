import type { rpc } from "./worker"

/** The same serialized transport is used by the embedded worker and routing integration tests. */
export function createWorkerFetch(client: {
  call(
    method: "fetch",
    input: Parameters<typeof rpc.fetch>[0],
  ): ReturnType<typeof rpc.fetch> | Promise<ReturnType<typeof rpc.fetch>>
}): typeof fetch {
  const fn = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const request = new Request(input, init)
    const body = request.body ? await request.text() : undefined
    const result = await client.call("fetch", {
      url: request.url,
      method: request.method,
      headers: Object.fromEntries(request.headers.entries()),
      body,
    })
    return new Response(result.body, {
      status: result.status,
      headers: result.headers,
    })
  }
  return fn as typeof fetch
}
