import { afterEach, describe, expect } from "bun:test"
import { readFileSync } from "node:fs"
import { get, type IncomingMessage } from "node:http"
import path from "node:path"
import { Watcher } from "@opencode-ai/core/filesystem/watcher"
import { Deferred, Effect, Exit, Fiber, Layer, Queue, Schema, Stream } from "effect"
import { HttpServer } from "effect/unstable/http"
import { decodeDataSchema } from "effect/unstable/encoding/Sse"
import { GlobalBus } from "../../src/bus/global"
import { makeSubscriberQueue } from "../../src/server/routes/instance/httpapi/handlers/event"
import { makeGlobalSubscriberQueue } from "../../src/server/routes/instance/httpapi/handlers/global"
import { EventPaths } from "../../src/server/routes/instance/httpapi/groups/event"
import { resetDatabase } from "../fixture/db"
import { disposeAllInstances, TestInstance } from "../fixture/fixture"
import { testEffect } from "../lib/effect"
import { httpApiLayer, request, requestInDirectory } from "./httpapi-layer"

const EventData = Schema.Struct({
  id: Schema.optional(Schema.String),
  type: Schema.String,
  properties: Schema.Record(Schema.String, Schema.Any),
})

const readEvent = (reader: Queue.Dequeue<typeof EventData.Type>, type?: string) =>
  Effect.gen(function* () {
    while (true) {
      const event = yield* Queue.take(reader)
      if (type === undefined || event.type === type) return event
    }
  }).pipe(
    Effect.timeoutOrElse({
      duration: "5 seconds",
      orElse: () => Effect.fail(new Error("timed out waiting for event")),
    }),
  )

const openEventStream = (directory: string) =>
  Effect.gen(function* () {
    const response = yield* requestInDirectory(EventPaths.event, directory)
    const reader = yield* Queue.unbounded<typeof EventData.Type>()
    const closed = yield* Deferred.make<Exit.Exit<void, unknown>>()
    yield* response.stream.pipe(
      Stream.decodeText(),
      Stream.pipeThroughChannel(decodeDataSchema(EventData)),
      Stream.runForEach((value) => Queue.offer(reader, value.data)),
      Effect.asVoid,
      Effect.exit,
      Effect.flatMap((exit) => Deferred.succeed(closed, exit)),
      Effect.forkScoped,
    )
    return { response, reader, closed }
  })

const openGlobalEventStream = () =>
  Effect.gen(function* () {
    const response = yield* request("/global/event")
    const chunks = yield* Queue.unbounded<Uint8Array>()
    const closed = yield* Deferred.make<Exit.Exit<void, unknown>>()
    yield* response.stream.pipe(
      Stream.runForEach((chunk) => Queue.offer(chunks, chunk)),
      Effect.asVoid,
      Effect.exit,
      Effect.flatMap((exit) => Deferred.succeed(closed, exit)),
      Effect.forkScoped,
    )
    return { response, chunks, closed }
  })

afterEach(async () => {
  await disposeAllInstances()
  await resetDatabase()
})

const it = testEffect(httpApiLayer)
const linuxInstance = process.platform === "linux" ? it.instance : it.instance.skip
const watcherInstance = Watcher.hasNativeBinding() ? it.instance : it.instance.skip

describe("event HttpApi", () => {
  it.effect("bounds legacy global subscribers by event count and encoded bytes", () =>
    Effect.gen(function* () {
      let overflowed = false
      const countLimited = yield* makeGlobalSubscriberQueue(
        () => {
          overflowed = true
        },
        { maxEvents: 2, maxBytes: 10_000 },
      )
      const small = (id: string) => ({ payload: { id, type: "test", properties: {} } })
      countLimited.enqueue({ payload: { id: "connected", type: "server.connected", properties: {} } })
      countLimited.enqueue(small("one"))
      expect(countLimited.stats().events).toBe(2)
      countLimited.enqueue(small("two"))
      expect(Exit.isFailure(yield* countLimited.stream.pipe(Stream.runDrain, Effect.exit))).toBe(true)
      expect(overflowed).toBe(true)
      yield* countLimited.shutdown
      expect(countLimited.stats()).toEqual({ events: 0, bytes: 0 })

      const byteLimited = yield* makeGlobalSubscriberQueue(
        () => {},
        { maxEvents: 10, maxBytes: 1200 },
      )
      const large = (id: string) => ({
        payload: { id, type: "test", properties: { value: "x".repeat(1024) } },
      })
      byteLimited.enqueue(large("one"))
      expect(byteLimited.stats().bytes).toBeLessThanOrEqual(1200)
      byteLimited.enqueue(large("two"))
      expect(Exit.isFailure(yield* byteLimited.stream.pipe(Stream.runDrain, Effect.exit))).toBe(true)
      yield* byteLimited.shutdown
      expect(byteLimited.stats()).toEqual({ events: 0, bytes: 0 })
    }),
  )

  it.effect("closes an oversized legacy global event stream and releases its listener", () =>
    Effect.gen(function* () {
      const baseline = GlobalBus.listenerCount("event")
      const { response, chunks, closed } = yield* openGlobalEventStream()
      expect(response.status).toBe(200)
      expect(new TextDecoder().decode(yield* Queue.take(chunks))).toContain("server.connected")
      expect(GlobalBus.listenerCount("event")).toBe(baseline + 1)

      yield* Effect.sync(() =>
        GlobalBus.emit("event", {
          directory: "global",
          payload: { type: "test.oversized", properties: { value: "x".repeat(1024 * 1024) } },
        }),
      )
      expect(Exit.isFailure(yield* Deferred.await(closed).pipe(Effect.timeout("5 seconds")))).toBe(true)
      expect(GlobalBus.listenerCount("event")).toBe(baseline)
    }),
  )

  it.instance(
    "serves event stream",
    () =>
      Effect.gen(function* () {
        const { directory } = yield* TestInstance
        const { response, reader } = yield* openEventStream(directory)

        expect(response.status).toBe(200)
        expect(response.headers["content-type"]).toContain("text/event-stream")
        expect(response.headers["cache-control"]).toBe("no-cache, no-transform")
        expect(response.headers["x-accel-buffering"]).toBe("no")
        expect(response.headers["x-content-type-options"]).toBe("nosniff")
        expect(yield* readEvent(reader)).toMatchObject({ type: "server.connected", properties: {} })
      }),
    { git: true, config: { formatter: false, lsp: false } },
  )

  it.instance(
    "keeps the event stream open after the initial event",
    () =>
      Effect.gen(function* () {
        const { directory } = yield* TestInstance
        const { reader, closed } = yield* openEventStream(directory)
        expect(yield* readEvent(reader)).toMatchObject({ type: "server.connected", properties: {} })

        // Unrelated events may arrive; only completion means it closed.
        const status = yield* Deferred.await(closed).pipe(
          Effect.as("closed" as const),
          Effect.timeoutOrElse({ duration: "250 millis", orElse: () => Effect.succeed("open" as const) }),
        )
        expect(status).toBe("open")
      }),
    { git: true, config: { formatter: false, lsp: false } },
  )

  it.instance(
    "delivers instance events after the initial event",
    () =>
      Effect.gen(function* () {
        const { directory } = yield* TestInstance
        const { reader } = yield* openEventStream(directory)
        expect(yield* readEvent(reader)).toMatchObject({ type: "server.connected", properties: {} })

        const created = yield* requestInDirectory("/session", directory, { method: "POST" })
        expect(created.status).toBe(200)
        expect(yield* readEvent(reader, "session.created")).toMatchObject({ type: "session.created" })
      }),
    { git: true, config: { formatter: false, lsp: false } },
  )

  watcherInstance(
    "retains the Git HEAD watcher for the lifetime of a Location stream",
    () =>
      Effect.gen(function* () {
        const { directory } = yield* TestInstance
        const { reader } = yield* openEventStream(directory)
        expect(yield* readEvent(reader)).toMatchObject({ type: "server.connected" })
        const head = path.join(directory, ".git", "HEAD")
        yield* Effect.promise(() => Bun.write(head, "ref: refs/heads/watcher-lease-probe\n"))
        expect(yield* readEvent(reader, Watcher.Event.Updated.type)).toMatchObject({
          properties: { file: head, event: "change" },
        })
      }),
    { git: true, config: { formatter: false, lsp: false } },
  )

  it.instance(
    "filters locations before buffering while accepting workspace-unspecified events",
    () =>
      Effect.gen(function* () {
        const { directory } = yield* TestInstance
        const { reader } = yield* openEventStream(directory)
        expect(yield* readEvent(reader)).toMatchObject({ type: "server.connected" })

        yield* requestInDirectory("/session", `${directory}-other`, {
          method: "POST",
          body: JSON.stringify({ title: "other location" }),
        })
        const ignored = yield* readEvent(reader, "session.created").pipe(
          Effect.as(true),
          Effect.timeoutOrElse({ duration: "250 millis", orElse: () => Effect.succeed(false) }),
        )
        expect(ignored).toBe(false)

        yield* requestInDirectory("/session", directory, {
          method: "POST",
          body: JSON.stringify({ title: "same location" }),
        })
        expect(yield* readEvent(reader, "session.created")).toMatchObject({ type: "session.created" })
      }),
    { git: true, config: { formatter: false, lsp: false } },
  )

  it.instance(
    "delivers the instance disposal event and closes the stream",
    () =>
      Effect.gen(function* () {
        const { directory } = yield* TestInstance
        const { reader, closed } = yield* openEventStream(directory)
        expect(yield* readEvent(reader)).toMatchObject({ type: "server.connected" })

        yield* Effect.sync(() =>
          GlobalBus.emit("event", {
            directory,
            payload: { type: "server.instance.disposed", properties: { directory } },
          }),
        )
        expect(yield* readEvent(reader, "server.instance.disposed")).toMatchObject({
          type: "server.instance.disposed",
          properties: { directory },
        })
        expect(Exit.isSuccess(yield* Deferred.await(closed).pipe(Effect.timeout("5 seconds")))).toBe(true)
      }),
    { git: true, config: { formatter: false, lsp: false } },
  )

  it.instance(
    "closes the HTTP connection on an oversized event",
    () =>
      Effect.gen(function* () {
        const { directory } = yield* TestInstance
        const { reader, closed } = yield* openEventStream(directory)
        expect(yield* readEvent(reader)).toMatchObject({ type: "server.connected" })

        yield* Effect.sync(() =>
          GlobalBus.emit("event", {
            directory,
            payload: { type: "server.instance.disposed", properties: { value: "x".repeat(1024 * 1024) } },
          }),
        )
        expect(Exit.isFailure(yield* Deferred.await(closed).pipe(Effect.timeout("5 seconds")))).toBe(true)
      }),
    { git: true, config: { formatter: false, lsp: false } },
  )

  linuxInstance(
    "releases a subscriber when a paused TCP client overflows",
    () =>
      Effect.gen(function* () {
        const { directory } = yield* TestInstance
        const server = yield* HttpServer.HttpServer
        if (server.address._tag !== "TcpAddress") throw new Error("TCP test server required")
        const port = server.address.port
        const created = yield* requestInDirectory("/session", directory, { method: "POST" })
        const session = Schema.decodeUnknownSync(Schema.Struct({ id: Schema.String }))(yield* created.json)
        const otherDirectory = `${directory}-other`
        const otherCreated = yield* requestInDirectory("/session", otherDirectory, { method: "POST" })
        const otherSession = Schema.decodeUnknownSync(Schema.Struct({ id: Schema.String }))(yield* otherCreated.json)
        const baseline = GlobalBus.listenerCount("event")
        const response = yield* Effect.acquireRelease(
          Effect.promise(
            () =>
              new Promise<IncomingMessage>((resolve, reject) => {
                const request = get(
                  `http://127.0.0.1:${port}/event`,
                  { headers: { "x-opencode-directory": directory } },
                  (response) => {
                    response.once("data", () => {
                      response.pause()
                      resolve(response)
                    })
                    response.once("error", reject)
                  },
                )
                request.once("error", reject)
              }),
          ),
          (response) => Effect.sync(() => response.destroy()),
        )
        expect(GlobalBus.listenerCount("event")).toBe(baseline + 1)

        const localPort = response.socket.localPort
        const remotePort = response.socket.remotePort
        if (localPort === undefined || remotePort === undefined) throw new Error("TCP socket ports unavailable")
        const sendQueue = () => {
          const lines = ["/proc/net/tcp", "/proc/net/tcp6"].flatMap((path) => readFileSync(path, "utf8").split("\n"))
          const row = lines.find((line) => {
            const columns = line.trim().split(/\s+/)
            return (
              Number.parseInt(columns[1]?.split(":")[1] ?? "", 16) === remotePort &&
              Number.parseInt(columns[2]?.split(":")[1] ?? "", 16) === localPort
            )
          })
          return Number.parseInt(row?.trim().split(/\s+/)[4]?.split(":")[0] ?? "0", 16)
        }
        const title = "x".repeat(64 * 1024)
        const measure = process.env.POSITRONIC_F12_MEASURE === "1"
        const cgroup = measure ? readFileSync("/proc/self/cgroup", "utf8").trim().split("::")[1] : undefined
        const memory = () => {
          if (cgroup === undefined) return undefined
          const root = `/sys/fs/cgroup${cgroup}`
          const stat = readFileSync(`${root}/memory.stat`, "utf8")
          return {
            current: Number(readFileSync(`${root}/memory.current`, "utf8")),
            peak: Number(readFileSync(`${root}/memory.peak`, "utf8")),
            sock: Number(stat.match(/^sock (\d+)$/m)?.[1] ?? 0),
          }
        }
        const before = memory()
        for (let index = 0; index < 100; index++) {
          const result = yield* requestInDirectory(`/session/${otherSession.id}`, otherDirectory, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ title: `${index}:${title}` }),
          })
          expect(result.status).toBe(200)
          yield* result.json
        }
        expect(GlobalBus.listenerCount("event")).toBe(baseline + 1)
        expect(sendQueue()).toBe(0)
        let updates = 0
        let maxSendQueue = 0
        let maxSock = 0
        while (GlobalBus.listenerCount("event") > baseline && updates < 512) {
          const result = yield* requestInDirectory(`/session/${session.id}`, directory, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ title: `${updates}:${title}` }),
          })
          expect(result.status).toBe(200)
          yield* result.json
          maxSendQueue = Math.max(maxSendQueue, sendQueue())
          maxSock = Math.max(maxSock, memory()?.sock ?? 0)
          updates++
        }
        expect(updates).toBeLessThan(512)
        expect(maxSendQueue).toBeGreaterThan(0)
        expect(GlobalBus.listenerCount("event")).toBe(baseline)
        expect(response.readableEnded).toBe(false)
        const closed = new Promise<boolean>((resolve) => {
          response.once("aborted", () => resolve(true))
          response.once("end", () => resolve(false))
          response.once("error", () => resolve(true))
          response.resume()
        })
        expect(yield* Effect.promise(() => closed).pipe(Effect.timeout("5 seconds"))).toBe(true)
        if (measure) {
          yield* Effect.sleep("1 second")
          const after = memory()
          expect(after?.sock ?? 0).toBe(0)
          console.log("F12_TCP_MEASUREMENT", JSON.stringify({ updates, maxSendQueue, maxSock, before, after }))
        }

        const reconnected = yield* openEventStream(directory)
        expect(yield* readEvent(reconnected.reader)).toMatchObject({ type: "server.connected" })
        const snapshotResponse = yield* requestInDirectory(`/session/${session.id}`, directory)
        const snapshot = Schema.decodeUnknownSync(Schema.Struct({ title: Schema.String }))(yield* snapshotResponse.json)
        expect(snapshot.title).toBe(`${updates - 1}:${title}`)
        const update = yield* requestInDirectory(`/session/${session.id}`, directory, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ title: "after reconnect" }),
        })
        expect(update.status).toBe(200)
        yield* update.json
        expect(yield* readEvent(reconnected.reader)).toMatchObject({
          type: "session.updated",
          properties: { info: { id: session.id, title: "after reconnect" } },
        })
      }),
    { git: true, config: { formatter: false, lsp: false } },
    60_000,
  )
})

it.effect("keeps events in a pulled batch counted until consumed", () =>
  Effect.gen(function* () {
    const subscriber = yield* makeSubscriberQueue({ maxEvents: 3, maxBytes: 100_000 })
    const entered = yield* Deferred.make<void>()
    const release = yield* Deferred.make<void>()
    const items = ["first", "second", "third", "overflow"].map((id) => ({
      id,
      type: "test",
      properties: {},
    }))
    for (const item of items.slice(0, 3)) yield* subscriber.enqueue(item, item)
    const consumer = yield* subscriber.stream.pipe(
      Stream.runForEach(() => Deferred.succeed(entered, undefined).pipe(Effect.andThen(Deferred.await(release)))),
      Effect.exit,
      Effect.forkScoped,
    )
    yield* Deferred.await(entered)
    expect(subscriber.stats().events).toBe(3)
    yield* subscriber.enqueue(items[3]!, items[3]!)
    expect(subscriber.stats().events).toBe(1)
    yield* Deferred.succeed(release, undefined)
    expect(Exit.isFailure(yield* Fiber.join(consumer))).toBe(true)
    yield* subscriber.shutdown
  }),
)

it.effect("bounds queued and in-flight event count and bytes", () =>
  Effect.gen(function* () {
    const subscriber = yield* makeSubscriberQueue({ maxEvents: 2, maxBytes: 100_000 })
    const first = { id: "first", type: "test", properties: {} }
    const second = { id: "second", type: "test", properties: {} }
    const third = { id: "third", type: "test", properties: {} }

    yield* subscriber.enqueue(first, first)
    const firstStats = subscriber.stats()
    yield* subscriber.stream.pipe(Stream.take(1), Stream.runCollect)
    expect(subscriber.stats()).toEqual(firstStats)
    yield* subscriber.enqueue(second, second)
    expect(subscriber.stats().events).toBe(2)

    yield* subscriber.enqueue(third, third)
    expect(subscriber.stats().events).toBe(1)
    expect(subscriber.stats().bytes).toBe(firstStats.bytes)
    expect(Exit.isFailure(yield* subscriber.stream.pipe(Stream.runDrain, Effect.exit))).toBe(true)
    yield* subscriber.shutdown
    expect(subscriber.stats()).toEqual({ events: 0, bytes: 0 })

    const byteLimited = yield* makeSubscriberQueue({ maxEvents: 10, maxBytes: 2000 })
    const inFlight = { id: "in-flight", type: "test", properties: { value: "x".repeat(1100) } }
    const queued = { id: "queued", type: "test", properties: { value: "y".repeat(1100) } }
    yield* byteLimited.enqueue(inFlight, inFlight)
    const inFlightStats = byteLimited.stats()
    yield* byteLimited.stream.pipe(Stream.take(1), Stream.runCollect)
    expect(byteLimited.stats()).toEqual(inFlightStats)
    yield* byteLimited.enqueue(queued, queued)
    expect(byteLimited.stats()).toEqual(inFlightStats)
    expect(Exit.isFailure(yield* byteLimited.stream.pipe(Stream.runDrain, Effect.exit))).toBe(true)
    yield* byteLimited.shutdown
    expect(byteLimited.stats()).toEqual({ events: 0, bytes: 0 })

    const singleEventLimit = yield* makeSubscriberQueue({ maxEvents: 10, maxBytes: 1024 })
    const oversized = { id: "oversized", type: "test", properties: { value: "x".repeat(2048) } }
    yield* singleEventLimit.enqueue(oversized, oversized)
    expect(singleEventLimit.stats()).toEqual({ events: 0, bytes: 0 })
    expect(Exit.isFailure(yield* singleEventLimit.stream.pipe(Stream.runDrain, Effect.exit))).toBe(true)
    yield* singleEventLimit.shutdown
    expect(singleEventLimit.stats()).toEqual({ events: 0, bytes: 0 })
  }),
)
