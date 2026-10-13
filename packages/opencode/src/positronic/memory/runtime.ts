import { Context, Effect, Layer } from "effect"
import { makeGlobalNode } from "@opencode-ai/core/effect/app-node"
import { MemoryGraph } from "@positronic/memory-graphify"
import { Paths, Projects } from "@positronic/projects"
import { FSUtil } from "@opencode-ai/core/fs-util"
import { ProjectStorage, resolveOwner, error } from "./project-storage"
import { GlobalStorage } from "./global-storage"
import { Config } from "@/config/config"

export interface Settings {
  readonly backend: "graphify" | "sqlite"
  readonly diagnostic?: string
  readonly dream: {
    readonly intervalHours: number
    readonly minAgeMinutes: number
    readonly maxSessions: number
    readonly analysisTimeout: number
    readonly maxDuration: number
    readonly maxInput: number
    readonly maxOutput: number
    readonly historyLimit: number
  }
  readonly recall: {
    readonly enabled: boolean
    readonly maxNodes: number
    readonly maxChars: number
    readonly timeout: number
  }
}
export interface Authority {
  readonly global: () => Effect.Effect<GlobalStorage, MemoryGraph.MemoryGraphError>
  readonly project: (keyOrDirectory: string) => Effect.Effect<ProjectStorage, MemoryGraph.MemoryGraphError>
  readonly context: (context: MemoryGraph.MemoryContext) => Effect.Effect<ProjectStorage, MemoryGraph.MemoryGraphError>
}
export class Storage extends Context.Service<Storage, Authority>()("@positronic/MemoryStorage") {}
export class Configuration extends Context.Service<Configuration, Settings>()("@positronic/MemoryConfiguration") {}
/**
 * Reads the immutable global startup settings and any blocking diagnostic; public transports authorize this read.
 * @capability experimental.positronic.memory.status
 * @invoker operator, agent, runtime
 * @input none
 * @output Settings (backend, dream, recall, diagnostic?)
 * @example yield* MemoryRuntime.status()
 * @adr 0021
 */
export const status = () => Effect.map(Configuration, (settings) => settings)
export const layer = Layer.effectContext(
  Effect.gen(function* () {
    const config = yield* Config.Service
    const projects = yield* Projects.Service
    const fs = yield* FSUtil.Service
    const loaded = yield* config.getGlobalStrict().pipe(
      Effect.map((value) => ({ value, diagnostic: undefined as string | undefined })),
      Effect.catch(() =>
        Effect.succeed({
          value: {} as Effect.Success<ReturnType<Config.Interface["getGlobal"]>>,
          diagnostic: "invalid global configuration; memory disabled until restart",
        }),
      ),
    )
    const input = loaded.value.experimental?.positronic?.memory
    const valid = yield* Effect.try({
      try: () => MemoryGraph.resolveConfig("/unused", input),
      catch: () => undefined,
    }).pipe(Effect.catch(() => Effect.succeed(undefined)))
    const diagnostic =
      loaded.diagnostic ?? (!valid ? "invalid memory configuration; memory disabled until restart" : undefined)
    const settings: Settings = {
      backend: input?.backend ?? "graphify",
      diagnostic,
      dream: {
        intervalHours: input?.dream_interval_hours ?? 6,
        minAgeMinutes: input?.dream?.min_session_age_minutes ?? 60,
        maxSessions: input?.dream?.max_sessions_per_run ?? 20,
        analysisTimeout: input?.dream?.analysis_timeout_ms ?? 120000,
        maxDuration: input?.dream?.max_run_duration_ms ?? 300000,
        maxInput: input?.dream?.max_input_chars ?? 12000,
        maxOutput: input?.dream?.max_output_tokens ?? 1024,
        historyLimit: input?.dream?.history_limit ?? 100,
      },
      recall: {
        enabled: input?.recall?.enabled ?? false,
        maxNodes: Math.min(input?.recall?.max_nodes ?? 8, 100),
        maxChars: Math.min(input?.recall?.max_chars ?? 6000, 32000),
        timeout: input?.recall?.timeout_ms ?? 250,
      },
    }
    const globalPaths = yield* Effect.try({ try: () => Paths.resolvePositronicPaths(), catch: () => undefined }).pipe(
      Effect.catch(() => Effect.succeed(undefined)),
    )
    const global: Authority["global"] = () =>
      diagnostic || !globalPaths
        ? Effect.fail(error("io", diagnostic ?? "invalid server HOME configuration"))
        : Effect.try({
            try: () => new GlobalStorage(globalPaths, input ?? {}),
            catch: () => error("io", "invalid server HOME configuration"),
          })
    const project: Authority["project"] = (key) =>
      diagnostic
        ? Effect.fail(error("io", diagnostic))
        : resolveOwner(projects, key).pipe(
            Effect.provideService(FSUtil.Service, fs),
            Effect.map((owner) => new ProjectStorage(owner, input ?? {})),
          )
    const context: Authority["context"] = (ctx) =>
      ctx.scope === "global"
        ? Effect.fail(error("invalid-input", "Global Memory is unavailable; select a registered project"))
        : project(ctx.projectKey)
    const read = <A>(
      ctx: MemoryGraph.MemoryContext,
      work: (memory: MemoryGraph.Interface) => Effect.Effect<A, MemoryGraph.MemoryGraphError>,
    ) => context(ctx).pipe(Effect.flatMap((storage) => storage.read((lease) => work(lease.memory))))
    const service: MemoryGraph.Interface = {
      query: (input) => read(input as MemoryGraph.MemoryContext, (memory) => memory.query(input)),
      retrieve: (input) => read(input as MemoryGraph.MemoryContext, (memory) => memory.retrieve(input)),
      get: (ref) => read(ref.context, (memory) => memory.get(ref)),
      traverse: (ref, options) =>
        typeof ref === "string"
          ? Effect.fail(error("invalid-input", "Memory requires a contextual reference"))
          : read(ref.context, (memory) => memory.traverse(ref, options)),
      upsert: (node, options) =>
        context(MemoryGraph.ref(node).context).pipe(
          Effect.flatMap((storage) => storage.mutate((lease) => lease.memory.upsert(node, options), true)),
        ),
      delete: (ref, revision) =>
        typeof ref === "string"
          ? Effect.fail(error("invalid-input", "Memory requires a contextual reference"))
          : context(ref.context).pipe(
              Effect.flatMap((storage) => storage.mutate((lease) => lease.memory.delete(ref, revision))),
            ),
      close: () => Effect.void,
    }
    return Context.make(MemoryGraph.Service, service).pipe(
      Context.add(Configuration, settings),
      Context.add(Storage, { global, project, context }),
    )
  }),
)
export const node = makeGlobalNode({
  service: MemoryGraph.Service,
  layer,
  deps: [Config.node, Projects.node, FSUtil.node],
})
export * as MemoryRuntime from "./runtime"
