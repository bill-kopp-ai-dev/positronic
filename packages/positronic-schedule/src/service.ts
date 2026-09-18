import { Context, Effect, Layer } from "effect"
import { makeGlobalNode } from "@opencode-ai/core/effect/app-node"
import { Paths } from "@positronic/projects"
import { ScheduleStore } from "./store"
import type { CreateInput, RunStatus, Schedule, ScheduleError, ScheduleRun } from "./schema"
import type { ScheduleWithNextRun } from "./store"

export interface Interface {
  readonly create: (input: CreateInput) => Effect.Effect<ScheduleWithNextRun, ScheduleError>
  readonly get: (name: string) => Effect.Effect<ScheduleWithNextRun, ScheduleError>
  readonly list: () => Effect.Effect<readonly ScheduleWithNextRun[], ScheduleError>
  readonly pause: (name: string) => Effect.Effect<ScheduleWithNextRun, ScheduleError>
  readonly resume: (name: string) => Effect.Effect<ScheduleWithNextRun, ScheduleError>
  readonly delete: (name: string) => Effect.Effect<boolean, ScheduleError>
  readonly due: (now?: number) => Effect.Effect<readonly Schedule[], ScheduleError>
  readonly claimDue: (scheduleID: string, now?: number) => Effect.Effect<ScheduleRun | undefined, ScheduleError>
  readonly completeRun: (
    runID: string,
    status: Exclude<RunStatus, "running">,
    detail?: string,
  ) => Effect.Effect<ScheduleRun, ScheduleError>
  readonly history: (scheduleID: string) => Effect.Effect<readonly ScheduleRun[], ScheduleError>
}

export class Service extends Context.Service<Service, Interface>()("@positronic/Schedule") {}

export const make = (paths: Paths.PositronicPaths): Interface => {
  const store = new ScheduleStore({ home: paths.home })
  return {
    create: store.create.bind(store),
    get: store.get.bind(store),
    list: store.list.bind(store),
    pause: store.pause.bind(store),
    resume: store.resume.bind(store),
    delete: store.delete.bind(store),
    due: store.due.bind(store),
    claimDue: store.claimDue.bind(store),
    completeRun: store.completeRun.bind(store),
    history: store.history.bind(store),
  }
}

export const makeLayer = (paths: Paths.PositronicPaths): Layer.Layer<Service> => Layer.succeed(Service, make(paths))

export const layer = makeLayer(Paths.resolvePositronicPaths())

export const node = makeGlobalNode({
  service: Service,
  layer: layer as Layer.Layer<Service, never, never>,
  deps: [],
})

export * from "./paths"
export * from "./schema"
export * from "./store"
