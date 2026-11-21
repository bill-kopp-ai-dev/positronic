import { describe, expect, test } from "bun:test"
import { createOpencodeClient } from "@opencode-ai/sdk/v2"
import type { Event, Part } from "@opencode-ai/sdk/v2"
import { eventKey, subscribeRunEvents } from "../../../src/cli/cmd/run/event-stream"

const partEvent = (part: Part): Event => ({
  id: "live-part",
  type: "message.part.updated",
  properties: { sessionID: "session-1", part, time: 1 },
})

const textPart = (text: string): Part => ({
  id: "part-1",
  sessionID: "session-1",
  messageID: "message-1",
  type: "text",
  text,
  time: { start: 1 },
})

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

  test("reconciles a session snapshot after reconnecting", async () => {
    let eventRequests = 0
    const requests: string[] = []
    const client = createOpencodeClient({
      baseUrl: "http://localhost",
      fetch: Object.assign(
        async (input: RequestInfo | URL) => {
          const url = input instanceof Request ? input.url : String(input)
          requests.push(url)
          if (url.includes("/event")) {
            eventRequests++
            const stream = new ReadableStream({
              start(controller) {
                controller.enqueue(new TextEncoder().encode('data: {"type":"server.connected","id":"connected"}\n\n'))
                if (eventRequests === 1) {
                  controller.close()
                  return
                }
                controller.enqueue(
                  new TextEncoder().encode(
                    'data: {"type":"message.part.updated","id":"live-part","properties":{"sessionID":"session-1","part":{"id":"part-1","type":"text","sessionID":"session-1","text":"recovered","time":{}},"time":1}}\n\n',
                  ),
                )
                controller.enqueue(
                  new TextEncoder().encode(
                    'data: {"type":"session.status","id":"live-status","properties":{"sessionID":"session-1","status":{"type":"idle"}}}\n\n',
                  ),
                )
                controller.close()
              },
            })
            return new Response(stream, { headers: { "content-type": "text/event-stream" } })
          }
          if (url.includes("/message")) {
            return Response.json([
              {
                info: { id: "message-1", role: "assistant", sessionID: "session-1" },
                parts: [{ id: "part-1", type: "text", sessionID: "session-1", text: "recovered", time: {} }],
              },
            ])
          }
          if (url.includes("/children")) return Response.json([])
          if (url.endsWith("/session/status")) return Response.json({ "session-1": { type: "busy" } })
          throw new Error(`unexpected request: ${url}`)
        },
        { preconnect: fetch.preconnect },
      ),
    })

    const received: string[] = []
    let failure: unknown
    try {
      for await (const event of subscribeRunEvents(client, { sessionID: "session-1" })) {
        received.push(event.type)
        if (event.type === "session.status") break
      }
    } catch (error) {
      failure = error
    }

    expect(failure).toBeUndefined()
    expect(eventRequests).toBe(2)
    expect(requests.some((url) => url.includes("/session/session-1/message"))).toBe(true)
    expect(requests.some((url) => url.endsWith("/session/status"))).toBe(true)
    expect(received).toEqual(["server.connected", "message.updated", "message.part.updated", "session.status"])
  })

  test("keys the deduplication by a bounded digest instead of the payload", () => {
    const large = textPart("x".repeat(1024 * 1024))
    const key = eventKey(partEvent(large))

    // The retained identity stays bounded no matter how large the payload is.
    expect(key.length).toBeLessThan(100)
    expect(key).toBe(eventKey(partEvent(large)))
    expect(key).not.toBe(eventKey(partEvent(textPart("y".repeat(1024 * 1024)))))
    expect(key).not.toBe(eventKey(partEvent({ ...large, id: "part-2" })))
  })

  test("delivers a part again when its content changed during the recovery", async () => {
    let eventRequests = 0
    const client = createOpencodeClient({
      baseUrl: "http://localhost",
      fetch: Object.assign(
        async (input: RequestInfo | URL) => {
          const url = input instanceof Request ? input.url : String(input)
          if (url.includes("/event")) {
            eventRequests++
            return new Response(
              new ReadableStream({
                start(controller) {
                  const encode = (value: unknown) => controller.enqueue(new TextEncoder().encode(`data: ${value}\n\n`))
                  encode(JSON.stringify({ type: "server.connected", id: "connected" }))
                  if (eventRequests === 1) {
                    controller.close()
                    return
                  }
                  encode(
                    JSON.stringify({
                      type: "message.part.updated",
                      id: "live-part",
                      properties: {
                        sessionID: "session-1",
                        part: { id: "part-1", type: "text", sessionID: "session-1", messageID: "message-1", text: "live" },
                        time: 1,
                      },
                    }),
                  )
                  controller.close()
                },
              }),
              { headers: { "content-type": "text/event-stream" } },
            )
          }
          if (url.includes("/message")) {
            return Response.json([
              {
                info: { id: "message-1", role: "assistant", sessionID: "session-1" },
                parts: [
                  {
                    id: "part-1",
                    type: "text",
                    sessionID: "session-1",
                    messageID: "message-1",
                    text: "changed",
                    time: {},
                  },
                ],
              },
            ])
          }
          if (url.includes("/children")) return Response.json([])
          if (url.endsWith("/session/status")) return Response.json({ "session-1": { type: "busy" } })
          throw new Error(`unexpected request: ${url}`)
        },
        { preconnect: fetch.preconnect },
      ),
    })

    const received: string[] = []
    for await (const event of subscribeRunEvents(client, { sessionID: "session-1" })) {
      received.push(event.type)
      if (received.filter((type) => type === "message.part.updated").length === 2) break
    }

    expect(received).toEqual([
      "server.connected",
      "message.updated",
      "message.part.updated",
      "session.status",
      "message.part.updated",
    ])
  })
})
