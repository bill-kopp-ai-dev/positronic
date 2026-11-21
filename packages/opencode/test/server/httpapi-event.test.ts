import { afterEach, describe, expect } from "bun:test"
import { Deferred, Effect, Exit, Fiber, Layer, Queue, Schema, Stream } from "effect"
import { GlobalBus } from "../../src/bus/global"
import { makeSubscriberQueue } from "../../src/server/routes/instance/httpapi/handlers/event"
import { EventPaths } from "../../src/server/routes/instance/httpapi/groups/event"
import { resetDatabase } from "../fixture/db"
import { disposeAllInstances, TestInstance } from "../fixture/fixture"
import { testEffect } from "../lib/effect"
import { httpApiLayer, requestInDirectory } from "./httpapi-layer"

const EventData = Schema.Struct({
  id: Schema.optional(Schema.String),
  type: Schema.String,
  properties: Schema.Record(Schema.String, Schema.Any),
})

const readEvent = (reader: Queue.Dequeue<Uint8Array>) =>
  Effect.gen(function* () {
    const value = yield* Queue.take(reader).pipe(
      Effect.timeoutOrElse({
        duration: "5 seconds",
        orElse: () => Effect.fail(new Error("timed out waiting for event")),
      }),
    )
    return Schema.decodeUnknownSync(EventData)(JSON.parse(new TextDecoder().decode(value).replace(/^data: /, "")))
  })

const openEventStream = (directory: string) =>
  Effect.gen(function* () {
    const response = yield* requestInDirectory(EventPaths.event, directory)
    const reader = yield* Queue.unbounded<Uint8Array>()
    const closed = yield* Deferred.make<Exit.Exit<void, unknown>>()
    yield* response.stream.pipe(
      Stream.runForEach((value) => Queue.offer(reader, value)),
      Effect.asVoid,
      Effect.exit,
      Effect.flatMap((exit) => Deferred.succeed(closed, exit)),
      Effect.forkScoped,
    )
    return { response, reader, closed }
  })

afterEach(async () => {
  await disposeAllInstances()
  await resetDatabase()
})

const it = testEffect(httpApiLayer)

describe("event HttpApi", () => {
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
        const { reader } = yield* openEventStream(directory)
        expect(yield* readEvent(reader)).toMatchObject({ type: "server.connected", properties: {} })

        // If no second event arrives within 250ms, the stream is still open.
        const status = yield* Queue.take(reader).pipe(
          Effect.as("event" as const),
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
        expect(yield* readEvent(reader)).toMatchObject({ type: "session.created" })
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
        const ignored = yield* Queue.take(reader).pipe(
          Effect.as(true),
          Effect.timeoutOrElse({ duration: "250 millis", orElse: () => Effect.succeed(false) }),
        )
        expect(ignored).toBe(false)

        yield* requestInDirectory("/session", directory, {
          method: "POST",
          body: JSON.stringify({ title: "same location" }),
        })
        expect(yield* readEvent(reader)).toMatchObject({ type: "session.created" })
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
        expect(yield* readEvent(reader)).toMatchObject({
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
      Stream.runForEach(() =>
        Deferred.succeed(entered, undefined).pipe(Effect.andThen(Deferred.await(release))),
      ),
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
