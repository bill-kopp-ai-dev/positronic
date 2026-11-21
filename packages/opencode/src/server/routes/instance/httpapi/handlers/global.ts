import { Config } from "@/config/config"
import { GlobalBus, type GlobalEvent as GlobalBusEvent } from "@/bus/global"
import { EffectBridge } from "@/effect/bridge"
import { EventV2 } from "@opencode-ai/core/event"
import { Watcher } from "@opencode-ai/core/filesystem/watcher"
import { Installation } from "@/installation"
import { disposeAllInstancesAndEmitGlobalDisposed } from "@/server/global-lifecycle"
import { InstallationVersion } from "@opencode-ai/core/installation/version"
import { NodeHttpServerRequest } from "@effect/platform-node"
import { Cause, Effect, Option, Queue } from "effect"
import * as Stream from "effect/Stream"
import { HttpServerRequest, HttpServerResponse } from "effect/unstable/http"
import { HttpApiBuilder } from "effect/unstable/httpapi"
import * as Sse from "effect/unstable/encoding/Sse"
import { IncomingMessage } from "node:http"
import { RootHttpApi } from "../api"
import { GlobalUpgradeInput } from "../groups/global"

const subscriberMaxEvents = 256
const subscriberMaxBytes = 1024 * 1024
const encoder = new TextEncoder()
const encodedEvents = new WeakMap<object, { event: Sse.Event; bytes: number }>()

function eventData(data: unknown): Sse.Event {
  return {
    _tag: "Event",
    event: "message",
    id: undefined,
    data: JSON.stringify(data),
  }
}

function bufferedEvent(event: GlobalBusEvent) {
  const cached = encodedEvents.get(event)
  if (cached) return cached
  const frame = eventData(event)
  const buffered = { event: frame, bytes: encoder.encode(Sse.encoder.write(frame)).byteLength }
  encodedEvents.set(event, buffered)
  return buffered
}

export const makeGlobalSubscriberQueue = (
  onOverflow: () => void,
  limits = { maxEvents: subscriberMaxEvents, maxBytes: subscriberMaxBytes },
) =>
  Effect.gen(function* () {
    const queue = yield* Queue.bounded<{ event: Sse.Event; bytes: number }>(limits.maxEvents)
    const bridge = yield* EffectBridge.make()
    let pendingEvents = 0
    let pendingBytes = 0
    let inFlight: { event: Sse.Event; bytes: number } | undefined
    let overflowed = false

    const overflow = (incoming: { event: Sse.Event; bytes: number }) => {
      if (overflowed) return
      overflowed = true
      bridge.fork(
        Effect.gen(function* () {
          const discarded = yield* Queue.clear(queue)
          pendingEvents -= discarded.length
          pendingBytes -= discarded.reduce((total, item) => total + item.bytes, 0)
          yield* Effect.logWarning("global event subscriber overflow", {
            pendingEvents,
            pendingBytes,
            incomingBytes: incoming.bytes,
            maxEvents: limits.maxEvents,
            maxBytes: limits.maxBytes,
          })
          yield* Effect.sync(onOverflow)
          yield* Effect.sync(() =>
            Queue.failCauseUnsafe(queue, Cause.die(new Error("Global event subscriber overflow"))),
          )
        }),
      )
    }

    const enqueue = (event: GlobalBusEvent) => {
      if (overflowed) return
      const item = bufferedEvent(event)
      if (pendingEvents + 1 > limits.maxEvents || pendingBytes + item.bytes > limits.maxBytes) {
        overflow(item)
        return
      }
      if (!Queue.offerUnsafe(queue, item)) {
        overflow(item)
        return
      }
      pendingEvents += 1
      pendingBytes += item.bytes
    }

    const stream = Stream.fromEffectRepeat(Queue.take(queue)).pipe(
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
      enqueue,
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

function eventResponse() {
  return Effect.gen(function* () {
    yield* Effect.logInfo("global event connected")
    const request = yield* HttpServerRequest.HttpServerRequest
    let unsubscribe = () => {}
    const events = yield* makeGlobalSubscriberQueue(() => {
      unsubscribe()
      if (request.source instanceof IncomingMessage) NodeHttpServerRequest.toServerResponse(request).destroy()
    })
    const handler = (event: GlobalBusEvent) => events.enqueue(event)
    events.enqueue({
      directory: "global",
      payload: { id: EventV2.ID.create(), type: "server.connected", properties: {} },
    })
    unsubscribe = () => GlobalBus.off("event", handler)
    GlobalBus.on("event", handler)
    const heartbeat = Stream.tick("10 seconds").pipe(
      Stream.drop(1),
      Stream.tap(() =>
        Effect.sync(() =>
          events.enqueue({
            directory: "global",
            payload: { id: EventV2.ID.create(), type: "server.heartbeat", properties: {} },
          }),
        ),
      ),
      Stream.drain,
    )

    return HttpServerResponse.stream(
      events.stream.pipe(
        Stream.merge(heartbeat, { haltStrategy: "left" }),
        Stream.pipeThroughChannel(Sse.encode()),
        Stream.encodeText,
        Stream.ensuring(
          Effect.sync(unsubscribe).pipe(
            Effect.andThen(events.shutdown),
            Effect.andThen(Effect.logInfo("global event disconnected")),
          ),
        ),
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

export const globalHandlers = HttpApiBuilder.group(RootHttpApi, "global", (handlers) =>
  Effect.gen(function* () {
    const config = yield* Config.Service
    const installation = yield* Installation.Service
    const bridge = yield* EffectBridge.make()
    const watcherDemand = yield* Effect.serviceOption(Watcher.Demand)

    const health = Effect.fn("GlobalHttpApi.health")(function* () {
      return { healthy: true as const, version: InstallationVersion }
    })

    const event = Effect.fn("GlobalHttpApi.event")(function* () {
      if (Option.isSome(watcherDemand)) yield* Watcher.retainGlobal(watcherDemand.value)
      return yield* eventResponse()
    })

    const configGet = Effect.fn("GlobalHttpApi.configGet")(function* () {
      return yield* config.getGlobal()
    })

    const configUpdate = Effect.fn("GlobalHttpApi.configUpdate")(function* (ctx) {
      const result = yield* config.updateGlobal(ctx.payload)
      if (result.changed) bridge.fork(disposeAllInstancesAndEmitGlobalDisposed({ swallowErrors: true }))
      return result.info
    })

    const dispose = Effect.fn("GlobalHttpApi.dispose")(function* () {
      yield* disposeAllInstancesAndEmitGlobalDisposed()
      return true
    })

    const upgrade = Effect.fn("GlobalHttpApi.upgrade")(function* (ctx: { payload: typeof GlobalUpgradeInput.Type }) {
      if (Installation.isImmutable()) {
        return HttpServerResponse.jsonUnsafe(
          { success: false as const, error: "Internal upgrade disabled; replace the OCI image externally by digest" },
          { status: 403 },
        )
      }
      const method = yield* installation.method()
      if (method === "unknown") {
        return HttpServerResponse.jsonUnsafe(
          { success: false as const, error: "Unknown installation method" },
          { status: 400 },
        )
      }
      const target = ctx.payload.target
      const result = yield* installation.upgrade(method, target).pipe(
        Effect.as({ success: true as const, version: target }),
        Effect.catch((err) =>
          Effect.succeed({
            success: false as const,
            error: err instanceof Error ? err.message : String(err),
          }),
        ),
      )
      if (!result.success) return HttpServerResponse.jsonUnsafe(result, { status: 500 })
      GlobalBus.emit("event", {
        directory: "global",
        payload: {
          type: Installation.Event.Updated.type,
          properties: { version: target },
        },
      })
      return HttpServerResponse.jsonUnsafe(result)
    })

    return handlers
      .handle("health", health)
      .handleRaw("event", event)
      .handle("configGet", configGet)
      .handle("configUpdate", configUpdate)
      .handle("dispose", dispose)
      .handle("upgrade", upgrade)
  }),
)
