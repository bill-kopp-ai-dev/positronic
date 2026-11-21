import { EventV2Bridge } from "@/event-v2-bridge"
import { EffectBridge } from "@/effect/bridge"
import { InstanceState } from "@/effect/instance-state"
import { GlobalBus } from "@/bus/global"
import { EventV2 } from "@opencode-ai/core/event"
import { Watcher } from "@opencode-ai/core/filesystem/watcher"
import { Location } from "@opencode-ai/core/location"
import { LocationServiceMap } from "@opencode-ai/core/location-services"
import { AbsolutePath } from "@opencode-ai/core/schema"
import { NodeHttpServerRequest } from "@effect/platform-node"
import { IncomingMessage } from "node:http"
import { Cause, Context, Effect, Queue } from "effect"
import * as Stream from "effect/Stream"
import { HttpServerRequest, HttpServerResponse } from "effect/unstable/http"
import { HttpApiBuilder } from "effect/unstable/httpapi"
import * as Sse from "effect/unstable/encoding/Sse"
import { EventApi } from "../groups/event"

const subscriberMaxEvents = 256
const subscriberMaxBytes = 1024 * 1024
const encodedEvents = new WeakMap<object, BufferedEvent>()
const encoder = new TextEncoder()

type BufferedEvent = {
  event: Sse.Event
  type: string
  bytes: number
}

function eventData(data: unknown): Sse.Event {
  return {
    _tag: "Event",
    event: "message",
    id: undefined,
    data: JSON.stringify(data),
  }
}

function bufferedEvent(key: object, data: { id: string; type: string; properties: unknown }): BufferedEvent {
  const cached = encodedEvents.get(key)
  if (cached) return cached
  const event = eventData(data)
  const buffered = {
    event,
    type: data.type,
    bytes: encoder.encode(Sse.encoder.write(event)).byteLength,
  }
  encodedEvents.set(key, buffered)
  return buffered
}

function eventID() {
  return EventV2.ID.create()
}

export const makeSubscriberQueue = (
  limits = { maxEvents: subscriberMaxEvents, maxBytes: subscriberMaxBytes },
  onOverflow: () => Effect.Effect<void> = () => Effect.void,
) =>
  Effect.gen(function* () {
    const queue = yield* Queue.bounded<BufferedEvent>(limits.maxEvents)
    let pendingEvents = 0
    let pendingBytes = 0
    let inFlight: BufferedEvent | undefined
    let overflowed = false

    const overflow = (incoming: BufferedEvent) =>
      Effect.gen(function* () {
        if (overflowed) return
        overflowed = true
        const discarded = yield* Queue.clear(queue)
        pendingEvents -= discarded.length
        pendingBytes -= discarded.reduce((total, item) => total + item.bytes, 0)
        yield* Effect.logWarning("event subscriber overflow", {
          pendingEvents,
          pendingBytes,
          incomingBytes: incoming.bytes,
          maxEvents: limits.maxEvents,
          maxBytes: limits.maxBytes,
        })
        yield* onOverflow()
        yield* Effect.sync(() =>
          Queue.failCauseUnsafe(queue, Cause.die(new Error("Location event subscriber overflow"))),
        )
      })

    const enqueue = (item: BufferedEvent) =>
      Effect.suspend(() => {
        if (overflowed) return Effect.void
        if (pendingEvents + 1 > limits.maxEvents || pendingBytes + item.bytes > limits.maxBytes) return overflow(item)
        if (!Queue.offerUnsafe(queue, item)) return overflow(item)
        pendingEvents += 1
        pendingBytes += item.bytes
        return Effect.void
      })

    const stream = Stream.fromEffectRepeat(Queue.take(queue)).pipe(
      Stream.takeUntil((item) => item.type === "server.instance.disposed"),
      Stream.mapEffect((item) =>
        Effect.sync(() => {
          if (inFlight) {
            pendingEvents -= 1
            pendingBytes -= inFlight.bytes
          }
          inFlight = item
          return item.event
        }),
      ),
    )

    return {
      enqueue: (key: object, data: { id: string; type: string; properties: unknown }) =>
        enqueue(bufferedEvent(key, data)),
      stream,
      stats: () => ({ events: pendingEvents, bytes: pendingBytes }),
      shutdown: Queue.shutdown(queue).pipe(
        Effect.andThen(
          Effect.sync(() => {
            inFlight = undefined
            pendingEvents = 0
            pendingBytes = 0
          }),
        ),
      ),
    }
  })

function eventResponse(events: EventV2.Interface, locations: LocationServiceMap.Service["Service"]) {
  return Effect.gen(function* () {
    const instance = yield* InstanceState.context
    const workspaceID = yield* InstanceState.workspaceID
    const request = yield* HttpServerRequest.HttpServerRequest
    const bridge = yield* EffectBridge.make()
    const watcher =
      instance.project.vcs === "git"
        ? yield* locations
            .contextEffect(
              Location.Ref.make({
                directory: AbsolutePath.make(instance.directory),
                workspaceID,
              }),
            )
            .pipe(
              Effect.orDie,
              Effect.map((context) => Context.get(context, Watcher.Service)),
            )
        : undefined
    let unsubscribe: Effect.Effect<void> = Effect.void
    let unsubscribeDisposed: Effect.Effect<void> = Effect.void

    const queue = yield* makeSubscriberQueue(undefined, () =>
      unsubscribe.pipe(
        Effect.andThen(unsubscribeDisposed),
        Effect.andThen(
          Effect.sync(() => {
            if (request.source instanceof IncomingMessage) NodeHttpServerRequest.toServerResponse(request).destroy()
          }),
        ),
      ),
    )

    // Register before emitting server.connected so no matching event is lost during startup.
    unsubscribe = yield* events.listen((event) => {
      if (
        event.location?.directory !== instance.directory ||
        (event.location.workspaceID !== undefined && event.location.workspaceID !== workspaceID)
      )
        return Effect.void
      return queue.enqueue(event, { id: event.id, type: event.type, properties: event.data })
    })

    const disposedListener = (event: {
      directory?: string
      payload: { id?: string; type?: string; properties?: unknown }
    }) => {
      if (event.directory !== instance.directory || event.payload.type !== "server.instance.disposed") return
      bridge.fork(
        queue.enqueue(event, {
          id: event.payload.id ?? eventID(),
          type: "server.instance.disposed",
          properties: event.payload.properties ?? {},
        }),
      )
    }
    GlobalBus.on("event", disposedListener)
    unsubscribeDisposed = Effect.sync(() => GlobalBus.off("event", disposedListener))
    yield* Effect.addFinalizer(() =>
      unsubscribe.pipe(Effect.andThen(unsubscribeDisposed), Effect.andThen(queue.shutdown), Effect.asVoid),
    )

    if (watcher) yield* watcher.retain

    yield* Effect.sleep("10 seconds").pipe(
      Effect.andThen(
        Effect.suspend(() => {
          const heartbeat = { id: eventID(), type: "server.heartbeat", properties: {} }
          return queue.enqueue(heartbeat, heartbeat)
        }),
      ),
      Effect.forever,
      Effect.forkScoped,
    )

    yield* Effect.logInfo("event connected")
    return HttpServerResponse.stream(
      Stream.make({ id: eventID(), type: "server.connected", properties: {} }).pipe(
        Stream.map(eventData),
        Stream.concat(queue.stream),
        Stream.pipeThroughChannel(Sse.encode()),
        Stream.encodeText,
        Stream.ensuring(Effect.logInfo("event disconnected")),
      ),
      {
        contentType: "text/event-stream",
        headers: {
          "Cache-Control": "no-cache, no-transform",
          "X-Accel-Buffering": "no",
          "X-Content-Type-Options": "nosniff",
        },
      },
    )
  })
}

export const eventHandlers = HttpApiBuilder.group(EventApi, "event", (handlers) =>
  Effect.gen(function* () {
    const events = yield* EventV2Bridge.Service
    const locations = yield* LocationServiceMap.Service
    return handlers.handleRaw(
      "subscribe",
      Effect.fn("EventHttpApi.subscribe")(function* () {
        return yield* eventResponse(events, locations)
      }),
    )
  }),
)
