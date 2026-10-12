import { Context, Effect, Layer } from "effect"
import { makeGlobalNode } from "@opencode-ai/core/effect/app-node"
import { MemoryGraph } from "@positronic/memory-graphify"
import { Projects } from "@positronic/projects"
import { Config } from "@/config/config"

export interface Settings {
  readonly backend: "graphify" | "sqlite"
  readonly diagnostic?: string
  readonly dream: {
    readonly enabled: boolean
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
    const adapter = yield* Effect.try({
      try: () => MemoryGraph.make(Projects.Paths.resolvePositronicPaths(), input),
      catch: () => undefined,
    }).pipe(Effect.catch(() => Effect.succeed(undefined)))
    const diagnostic =
      loaded.diagnostic ?? (!adapter ? "invalid memory configuration; memory disabled until restart" : undefined)
    const settings: Settings = {
      backend: input?.backend ?? "graphify",
      diagnostic,
      dream: {
        enabled: input?.dream?.enabled ?? true,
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
    const close = () => (adapter ? adapter.close() : Effect.void)
    yield* Effect.addFinalizer(() => close().pipe(Effect.orDie))
    const blocked = () => Effect.fail(new MemoryGraph.MemoryGraphError({ reason: "io", message: diagnostic! }))
    const service: MemoryGraph.Interface = diagnostic
      ? { get: blocked, query: blocked, retrieve: blocked, upsert: blocked, delete: blocked, traverse: blocked, close }
      : adapter!
    return Context.make(MemoryGraph.Service, service).pipe(Context.add(Configuration, settings))
  }),
)
export const node = makeGlobalNode({ service: MemoryGraph.Service, layer, deps: [Config.node] })
export * as MemoryRuntime from "./runtime"
