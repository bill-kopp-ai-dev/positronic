export * as Watcher from "./watcher"

// @ts-ignore
import { createWrapper } from "@parcel/watcher/wrapper"
import type ParcelWatcher from "@parcel/watcher"
import { makeGlobalNode, makeLocationNode } from "../effect/app-node"
import { Cause, Context, Effect, Fiber, Layer, Scope, Stream, SubscriptionRef } from "effect"
import { FileSystemWatcher } from "@opencode-ai/schema/filesystem-watcher"
import path from "path"
import { Config } from "../config"
import { EventV2 } from "../event"
import { Flag } from "../flag/flag"
import { FSUtil } from "../fs-util"
import { Git } from "../git"
import { Location } from "../location"
import { lazy } from "../util/lazy"
import { Ignore } from "./ignore"
import { Protected } from "./protected"
import { internalTrees } from "./positronic-home"
import { IdleResources } from "./idle-resources"

declare const OPENCODE_LIBC: string | undefined

const SUBSCRIBE_TIMEOUT_MS = 10_000

export const Event = FileSystemWatcher.Event

const watcher = lazy((): typeof import("@parcel/watcher") | undefined => {
  try {
    const libc = typeof OPENCODE_LIBC === "undefined" ? undefined : OPENCODE_LIBC
    const binding = require(
      `@parcel/watcher-${process.platform}-${process.arch}${process.platform === "linux" ? `-${libc || "glibc"}` : ""}`,
    )
    return createWrapper(binding) as typeof import("@parcel/watcher")
  } catch {
    return
  }
})

function getBackend() {
  if (process.platform === "win32") return "windows"
  if (process.platform === "darwin") return "fs-events"
  if (process.platform === "linux") return "inotify"
}

function protecteds(dir: string) {
  return Protected.paths().filter((item) => {
    const relative = path.relative(dir, item)
    return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative)
  })
}

export const hasNativeBinding = () => !!watcher()

export class Demand extends Context.Service<Demand, SubscriptionRef.SubscriptionRef<number>>()(
  "@opencode/FileWatcher/Demand",
) {}

export const demandLayer = Layer.effect(Demand, SubscriptionRef.make(0))
export const embeddedDemandLayer = Layer.effect(Demand, SubscriptionRef.make(1))
export const demandNode = makeGlobalNode({ service: Demand, layer: demandLayer, deps: [] })

export const retainGlobal = (demand: SubscriptionRef.SubscriptionRef<number>) =>
  Effect.acquireRelease(
    SubscriptionRef.update(demand, (count) => count + 1),
    () => SubscriptionRef.update(demand, (count) => count - 1),
  )

export interface Interface {
  readonly retain: Effect.Effect<void, never, Scope.Scope>
}

export class Service extends Context.Service<Service, Interface>()("@opencode/v2/FileWatcher") {}

const subscribeLocation = Effect.gen(function* () {
  if (yield* Flag.OPENCODE_EXPERIMENTAL_DISABLE_FILEWATCHER) return
  const backend = getBackend()
  const location = yield* Location.Service
  if (!backend) {
    yield* Effect.logError("watcher backend not supported", {
      directory: location.directory,
      platform: process.platform,
    })
    return
  }

  const w = watcher()
  if (!w || !location.vcs) return

  const events = yield* EventV2.Service
  const fs = yield* FSUtil.Service
  const git = yield* Git.Service
  const context = yield* Effect.context()
  const runFork = Effect.runForkWith(context)
  const scope = yield* Scope.Scope
  const subscriptions: Promise<ParcelWatcher.AsyncSubscription>[] = []
  let active = true
  yield* Effect.addFinalizer(() =>
    Effect.gen(function* () {
      active = false
      yield* Effect.promise(() =>
        Promise.allSettled(subscriptions.map((pending) => pending.then((subscription) => subscription.unsubscribe()))),
      )
      if (subscriptions.length) yield* Effect.logInfo("released location watcher", { directory: location.directory })
    }),
  )

  const callback: ParcelWatcher.SubscribeCallback = (_error, updates) => {
    if (!active || !updates) return
    for (const update of updates) {
      const event = update.type === "create" ? "add" : update.type === "delete" ? "unlink" : "change"
      Fiber.runIn(runFork(events.publish(Event.Updated, { file: update.path, event })), scope)
    }
  }

  const subscribe = Effect.fnUntraced(function* (directory: string, ignore: string[], only?: string) {
    const pending = w.subscribe(
      directory,
      only === undefined
        ? callback
        : (error, updates) =>
            callback(
              error,
              updates?.filter((update) => update.path === only),
            ),
      { ignore, backend },
    )
    subscriptions.push(pending)
    yield* Effect.tryPromise(() => pending).pipe(
      Effect.timeout(SUBSCRIBE_TIMEOUT_MS),
      Effect.catch((error) => Effect.logError("failed to subscribe", { directory, error })),
    )
  })

  const configService = yield* Config.Service
  const config = (yield* configService.entries())
    .filter((entry): entry is Config.Document => entry.type === "document")
    .flatMap((item) => item.info.watcher?.ignore ?? [])
  const start = []
  if (yield* Flag.OPENCODE_EXPERIMENTAL_FILEWATCHER) {
    start.push(
      subscribe(location.directory, [
        ...Ignore.PATTERNS,
        ...config,
        ...protecteds(location.directory),
        ...internalTrees(location.directory),
      ]),
    )
  }

  if (location.vcs?.type === "git") {
    const resolved = (yield* git.repo.discover(location.directory))?.gitDirectory
    const vcs = resolved ? yield* fs.realPath(resolved).pipe(Effect.catch(() => Effect.succeed(resolved))) : undefined
    if (vcs && !config.includes(".git") && !config.includes(vcs) && (!resolved || !config.includes(resolved))) {
      const ignore = (yield* fs.readDirectoryEntries(vcs).pipe(Effect.catch(() => Effect.succeed([])))).flatMap(
        (entry) => (entry.name === "HEAD" ? [] : [entry.name]),
      )
      start.push(subscribe(vcs, ignore, path.join(vcs, "HEAD")))
    }
  }

  if (!start.length) return
  yield* Effect.all(start, { concurrency: "unbounded", discard: true })
  yield* Effect.logInfo("acquired location watcher", { directory: location.directory, backend })
})

const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const location = yield* Location.Service
    if (!location.vcs) return Service.of({ retain: Effect.void })
    const pool = yield* IdleResources.Service
    const demand = yield* Demand
    const context = yield* Effect.context<Effect.Services<typeof subscribeLocation>>()
    const retain = yield* pool.resource(
      subscribeLocation.pipe(
        Effect.catch((error) => Effect.logError("failed to configure watcher service", { error })),
        Effect.catchDefect((defect) => Effect.logError("failed to init watcher service", { cause: Cause.die(defect) })),
        Effect.provide(Context.omit(Scope.Scope)(context)),
      ),
    )

    // Global event feeds have no Location filter. Keep the watcher of each
    // mounted Location only while that feed actually has a consumer.
    const changes = SubscriptionRef.changes(demand).pipe(Stream.map((count) => count > 0))
    const wait = (active: boolean) =>
      changes.pipe(
        Stream.filter((value) => value === active),
        Stream.runHead,
      )
    yield* wait(true).pipe(
      Effect.andThen(retain.pipe(Effect.andThen(wait(false)), Effect.scoped)),
      Effect.forever,
      Effect.forkScoped,
    )
    return Service.of({ retain })
  }),
)

export const node = makeLocationNode({
  service: Service,
  layer,
  deps: [FSUtil.node, Location.node, Config.node, Git.node, EventV2.node, IdleResources.node, demandNode],
})
