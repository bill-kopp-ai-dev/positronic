import { describe, expect, test } from "bun:test"
import { createOpencodeClient } from "@opencode-ai/sdk/v2"
import { subscribeRunEvents } from "../../../src/cli/cmd/run/event-stream"

describe("non-interactive session event stream", () => {
  for (const termination of ["error", "end"] as const) {
    test(`reports ${termination} without silently reconnecting`, async () => {
      let requests = 0
      let fail = () => {}
      const client = createOpencodeClient({
        baseUrl: "http://localhost",
        fetch: Object.assign(
          async () => {
            requests++
            return new Response(
              new ReadableStream({
                start(controller) {
                  controller.enqueue(new TextEncoder().encode('data: {"type":"server.connected","properties":{}}\n\n'))
                  if (termination === "error") {
                    fail = () => controller.error(new Error("connection reset"))
                    return
                  }
                  controller.close()
                },
              }),
              { headers: { "content-type": "text/event-stream" } },
            )
          },
          { preconnect: fetch.preconnect },
        ),
      })
      const stream = subscribeRunEvents(client)
      expect((await stream.next()).value).toMatchObject({ type: "server.connected" })
      fail()
      await expect(stream.next()).rejects.toThrow("Session event stream closed before completion")
      expect(requests).toBe(1)
    })
  }

  test("allows the caller to stop after the session becomes idle", async () => {
    let request: Request | undefined
    const client = createOpencodeClient({
      baseUrl: "http://localhost",
      fetch: Object.assign(
        async (input: RequestInfo | URL) => {
          if (input instanceof Request) request = input
          return new Response('data: {"type":"server.connected","properties":{}}\n\n', {
            headers: { "content-type": "text/event-stream" },
          })
        },
        { preconnect: fetch.preconnect },
      ),
    })
    for await (const event of subscribeRunEvents(client)) {
      expect(event.type).toBe("server.connected")
      break
    }
    expect(request?.signal.aborted).toBe(true)
  })
})
