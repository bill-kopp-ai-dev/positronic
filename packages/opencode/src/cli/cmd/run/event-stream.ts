import type { OpencodeClient } from "@opencode-ai/sdk/v2"

export async function* subscribeRunEvents(client: OpencodeClient) {
  let failure: unknown
  const abort = new AbortController()
  const events = await client.event.subscribe(undefined, {
    signal: abort.signal,
    sseMaxRetryAttempts: 1,
    onSseError: (error) => {
      failure = error
    },
  })
  try {
    yield* events.stream
    throw new Error("Session event stream closed before completion; inspect the session for missing output", {
      cause: failure,
    })
  } finally {
    abort.abort()
  }
}
