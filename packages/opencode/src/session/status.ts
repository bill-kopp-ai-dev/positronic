import { mkdir, writeFile, rename, readFile, rm } from "node:fs/promises"
import { join } from "node:path"
import { hostname } from "node:os"
import { Paths } from "@positronic/projects"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { InstanceState } from "@/effect/instance-state"
import { SessionID } from "./schema"
import { Effect, Layer, Context } from "effect"
import { EventV2Bridge } from "@/event-v2-bridge"
import { SessionStatusEvent } from "@opencode-ai/schema/session-status-event"

export const Info = SessionStatusEvent.Info
export type Info = SessionStatusEvent.Info

export const Event = SessionStatusEvent

export interface Interface {
  readonly get: (sessionID: SessionID) => Effect.Effect<Info>
  readonly list: () => Effect.Effect<Map<SessionID, Info>>
  readonly set: (sessionID: SessionID, status: Info) => Effect.Effect<void>
}

export class Service extends Context.Service<Service, Interface>()("@opencode/SessionStatus") {}

const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const events = yield* EventV2Bridge.Service
    const root = join(Paths.resolvePositronicPaths().home, "dream", "activity")

    const state = yield* InstanceState.make(
      Effect.fn("SessionStatus.state")(() =>
        Effect.gen(function* () {
          const sessions = new Map<SessionID, Info>()
          yield* Effect.addFinalizer(() =>
            Effect.forEach(
              [...sessions.keys()],
              (id) =>
                Effect.tryPromise({
                  try: async () => {
                    const path = join(root, `${id}.json`)
                    const raw = await readFile(path, "utf8").catch(() => undefined)
                    if (raw && JSON.parse(raw).pid === process.pid) await rm(path)
                  },
                  catch: () => undefined,
                }).pipe(Effect.catch(() => Effect.void)),
              { discard: true },
            ),
          )
          return sessions
        }),
      ),
    )

    const get = Effect.fn("SessionStatus.get")(function* (sessionID: SessionID) {
      const data = yield* InstanceState.get(state)
      if (data.has(sessionID)) return data.get(sessionID)!
      const live = yield* Effect.tryPromise({
        try: async () => {
          const raw = await readFile(join(root, `${sessionID}.json`), "utf8").catch((cause: NodeJS.ErrnoException) => {
            if (cause.code === "ENOENT") return undefined
            throw cause
          })
          if (!raw) return false
          const owner = JSON.parse(raw) as { pid: number; host: string }
          if (owner.host !== hostname() || !Number.isInteger(owner.pid) || owner.pid < 1) return true
          return Effect.runSync(
            Effect.try({
              try: () => {
                process.kill(owner.pid, 0)
                return true
              },
              catch: (cause) => !(cause && typeof cause === "object" && "code" in cause && cause.code === "ESRCH"),
            }).pipe(Effect.catch((live) => Effect.succeed(live))),
          )
        },
        catch: () => true,
      }).pipe(Effect.catch(() => Effect.succeed(true)))
      return live ? { type: "busy" as const } : { type: "idle" as const }
    })

    const list = Effect.fn("SessionStatus.list")(function* () {
      return new Map(yield* InstanceState.get(state))
    })

    const set = Effect.fn("SessionStatus.set")(function* (sessionID: SessionID, status: Info) {
      const data = yield* InstanceState.get(state)
      yield* Effect.tryPromise({
        try: async () => {
          const path = join(root, `${sessionID}.json`)
          await mkdir(root, { recursive: true, mode: 0o700 })
          if (status.type === "idle") {
            const raw = await readFile(path, "utf8").catch(() => undefined)
            if (raw && JSON.parse(raw).pid === process.pid) await rm(path)
          } else {
            const temp = `${path}.${crypto.randomUUID()}.tmp`
            await writeFile(temp, JSON.stringify({ pid: process.pid, host: hostname(), updatedAt: Date.now() }), {
              mode: 0o600,
            })
            await rename(temp, path)
          }
        },
        catch: () => new Error("session activity persistence failed"),
      }).pipe(Effect.orDie)
      yield* events.publish(Event.Status, { sessionID, status })
      if (status.type === "idle") {
        yield* events.publish(Event.Idle, { sessionID })
        data.delete(sessionID)
        return
      }
      data.set(sessionID, status)
    })

    return Service.of({ get, list, set })
  }),
)

export const node = LayerNode.make({ service: Service, layer: layer, deps: [EventV2Bridge.node] })

export * as SessionStatus from "./status"
