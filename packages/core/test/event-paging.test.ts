import { describe, expect } from "bun:test"
import { DateTime, Deferred, Effect, Exit, Fiber, Layer, Stream } from "effect"
import { EventV2 } from "@opencode-ai/core/event"
import { Database } from "@opencode-ai/core/database/database"
import { AppNodeBuilder } from "@opencode-ai/core/effect/app-node-builder"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { Session } from "@opencode-ai/schema/session"
import { SessionEvent } from "@opencode-ai/schema/session-event"
import { SessionMessage } from "@opencode-ai/schema/session-message"
import { SessionV1 } from "@opencode-ai/schema/session-v1"
import { testEffect } from "./lib/effect"

const MessageRemoved = SessionV1.Event.MessageRemoved
const PartRemoved = SessionV1.Event.PartRemoved

const removedData = (sessionID: Session.ID, text: string) => ({
  sessionID,
  messageID: SessionV1.MessageID.ascending(`msg_${text}`),
})

const partRemovedData = (sessionID: Session.ID, text: string) => ({
  sessionID,
  messageID: SessionV1.MessageID.ascending(`msg_${text}`),
  partID: SessionV1.PartID.ascending(`prt_${text}`),
})

const it = testEffect(AppNodeBuilder.build(LayerNode.group([Database.node, EventV2.node]), []))

const withEventLayer = <A, E, R>(
  options: {
    readonly beforeAggregateRead?: (aggregateID: string) => Effect.Effect<void>
    readonly observeDurableSubscribers?: (aggregateID: string, subscribers: number) => Effect.Effect<void>
  },
  program: Effect.Effect<A, E, R>,
) => {
  const eventLayer = EventV2.layerWith(options).pipe(Layer.provide(LayerNode.compile(Database.node)))
  return program.pipe(Effect.provide(Layer.merge(LayerNode.compile(Database.node), eventLayer)))
}

describe("EventV2 durable paging", () => {
  it.effect("reads a history that spans several pages in order without duplicates", () =>
    Effect.gen(function* () {
      const events = yield* EventV2.Service
      const aggregateID = Session.ID.create()
      const total = EventV2.AggregatePageRows + 44

      for (let index = 0; index < total; index++) {
        yield* events.publish(MessageRemoved, removedData(aggregateID, String(index)))
      }

      const delivered = yield* events
        .durable({ aggregateID })
        .pipe(
          Stream.take(total),
          Stream.runCollect,
          Effect.map((collected) => collected.map((event) => event.durable?.seq)),
        )

      expect(delivered).toEqual(Array.from({ length: total }, (_, index) => index))
    }),
  )

  it.effect("delivers an event published while the history is still being replayed", () =>
    Effect.gen(function* () {
      const aggregateID = Session.ID.create()
      const readStarted = yield* Deferred.make<void>()
      const continueRead = yield* Deferred.make<void>()
      let reads = 0

      yield* Effect.gen(function* () {
        const events = yield* EventV2.Service
        for (let index = 0; index < EventV2.AggregatePageRows + 10; index++) {
          yield* events.publish(MessageRemoved, removedData(aggregateID, String(index)))
        }
      }).pipe(Effect.provide(LayerNode.compile(Database.node)))

      const layer = EventV2.layerWith({
        beforeAggregateRead: () =>
          Effect.suspend(() => {
            reads += 1
            if (reads !== 2) return Effect.void
            return Deferred.succeed(readStarted, undefined).pipe(Effect.andThen(Deferred.await(continueRead)))
          }),
      }).pipe(Layer.provide(LayerNode.compile(Database.node)))

      yield* Effect.gen(function* () {
        const events = yield* EventV2.Service
        const fiber = yield* events
          .durable({ aggregateID })
          .pipe(Stream.take(EventV2.AggregatePageRows + 11), Stream.runCollect, Effect.forkScoped)
        yield* Deferred.await(readStarted)
        yield* events.publish(MessageRemoved, removedData(aggregateID, "during-replay"))
        yield* Deferred.succeed(continueRead, undefined)

        const delivered = yield* Fiber.join(fiber)
        expect(delivered.map((event) => event.durable?.seq)).toEqual(
          Array.from({ length: EventV2.AggregatePageRows + 11 }, (_, index) => index),
        )
      }).pipe(Effect.provide(Layer.merge(LayerNode.compile(Database.node), layer)))
    }),
  )

  it.effect("resumes after an interruption from the last delivered event", () =>
    Effect.gen(function* () {
      const events = yield* EventV2.Service
      const aggregateID = Session.ID.create()
      const gate = yield* Deferred.make<void>()
      const reached = yield* Deferred.make<void>()
      const total = EventV2.AggregatePageRows + 12
      const received: number[] = []

      for (let index = 0; index < total; index++) {
        yield* events.publish(MessageRemoved, removedData(aggregateID, String(index)))
      }

      const fiber = yield* events
        .durable({ aggregateID })
        .pipe(
          Stream.tap((event) =>
            Effect.flatMap(
              Effect.sync(() => {
                received.push(event.durable?.seq ?? -1)
              }),
              () =>
                received.length === 5
                  ? Deferred.succeed(reached, undefined).pipe(Effect.andThen(Deferred.await(gate)))
                  : Effect.void,
            ),
          ),
          Stream.runCollect,
          Effect.forkScoped,
        )

      yield* Deferred.await(reached)
      yield* Fiber.interrupt(fiber)
      const exit = yield* Fiber.await(fiber)

      expect(received).toEqual([0, 1, 2, 3, 4])
      expect(Exit.hasInterrupts(exit)).toBe(true)

      const resumed = yield* events
        .durable({ aggregateID, after: received.at(-1) })
        .pipe(
          Stream.take(total - 5),
          Stream.runCollect,
          Effect.map((collected) => collected.map((event) => event.durable?.seq)),
        )

      expect(resumed).toEqual(Array.from({ length: total - 5 }, (_, index) => index + 5))
      expect(new Set([...received, ...resumed]).size).toBe(total)
    }),
  )

  it.effect("releases the durable subscription when the stream ends", () =>
    Effect.gen(function* () {
      const aggregateID = Session.ID.create()
      const observed: number[] = []

      yield* withEventLayer(
        {
          observeDurableSubscribers: (_aggregateID, subscribers) =>
            Effect.sync(() => {
              observed.push(subscribers)
            }),
        },
        Effect.gen(function* () {
          const events = yield* EventV2.Service
          yield* events.publish(MessageRemoved, removedData(aggregateID, "one"))
          yield* events.durable({ aggregateID }).pipe(Stream.take(1), Stream.runCollect)
        }),
      )

      expect(observed).toEqual([1, 0])
    }),
  )

  it.effect("keeps the database available while the consumer waits between batches", () =>
    Effect.gen(function* () {
      const events = yield* EventV2.Service
      const aggregateID = Session.ID.create()
      const other = Session.ID.create()
      const received: number[] = []
      const delivered = yield* Deferred.make<void>()

      yield* events.publish(MessageRemoved, removedData(aggregateID, "one"))
      const fiber = yield* events
        .durable({ aggregateID })
        .pipe(
          Stream.tap((event) =>
            Effect.flatMap(
              Effect.sync(() => {
                received.push(event.durable?.seq ?? -1)
              }),
              () => (received.length === 1 ? Deferred.succeed(delivered, undefined) : Effect.void),
            ),
          ),
          Stream.runCollect,
          Effect.forkScoped,
        )

      yield* Deferred.await(delivered)
      const published = yield* events
        .publish(MessageRemoved, removedData(other, "other"))
        .pipe(Effect.timeout("2 seconds"), Effect.map((event) => event.durable?.seq))
      yield* Fiber.interrupt(fiber)

      expect(published).toBe(0)
    }),
  )

  it.effect("processes an event larger than the byte budget alone and keeps the order", () =>
    Effect.gen(function* () {
      const aggregateID = Session.ID.create()
      const timestamp = yield* DateTime.now
      const large = "x".repeat(300_000)
      const medium = "y".repeat(100_000)
      let reads = 0

      const text = (id: string, value: string) => ({
        sessionID: aggregateID,
        assistantMessageID: SessionMessage.ID.create(),
        textID: id,
        text: value,
        timestamp,
      })

      yield* Effect.gen(function* () {
        const events = yield* EventV2.Service
        yield* events.publish(SessionEvent.Text.Ended, text("large", large))
        yield* events.publish(SessionEvent.Text.Ended, text("medium-a", medium))
        yield* events.publish(SessionEvent.Text.Ended, text("medium-b", medium))
        yield* events.publish(SessionEvent.Text.Ended, text("large-b", large))
      }).pipe(Effect.provide(LayerNode.compile(Database.node)))

      const pages: number[][] = []
      let current = -1

      yield* withEventLayer(
        {
          beforeAggregateRead: () =>
            Effect.sync(() => {
              reads += 1
              current = reads - 1
              pages[current] = []
            }),
        },
        Effect.gen(function* () {
          const events = yield* EventV2.Service
          yield* events
            .durable({ aggregateID })
            .pipe(
              Stream.tap((event) =>
                Effect.sync(() => {
                  pages[current] = [...(pages[current] ?? []), event.durable?.seq ?? -1]
                }),
              ),
              Stream.take(4),
              Stream.runCollect,
            )
        }),
      )

      expect(pages).toEqual([[0], [1, 2], [3]])
      expect(reads).toBe(3)
    }),
  )

  it.effect("filters event types at the source without assuming contiguous sequences", () =>
    Effect.gen(function* () {
      const events = yield* EventV2.Service
      const aggregateID = Session.ID.create()

      yield* events.publish(MessageRemoved, removedData(aggregateID, "zero"))
      yield* events.publish(PartRemoved, partRemovedData(aggregateID, "one"))
      yield* events.publish(MessageRemoved, removedData(aggregateID, "two"))
      yield* events.publish(PartRemoved, partRemovedData(aggregateID, "three"))

      const filtered = yield* events
        .durable({ aggregateID, types: [EventV2.versionedType(MessageRemoved.type, 1)] })
        .pipe(
          Stream.take(2),
          Stream.runCollect,
          Effect.map((collected) => collected.map((event) => event.durable?.seq)),
        )

      expect(filtered).toEqual([0, 2])

      const resumed = yield* events
        .durable({ aggregateID, after: 0, types: [EventV2.versionedType(MessageRemoved.type, 1)] })
        .pipe(
          Stream.take(1),
          Stream.runCollect,
          Effect.map((collected) => collected.map((event) => event.durable?.seq)),
        )

      expect(resumed).toEqual([2])
    }),
  )
})
