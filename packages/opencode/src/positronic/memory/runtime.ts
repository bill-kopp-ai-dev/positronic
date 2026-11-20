import { Context, Effect, Layer } from "effect"
import { makeGlobalNode } from "@positronic/runtime/app-node"
import { MemoryGraph } from "@positronic/memory-graphify"
import { Paths } from "@positronic/projects"
import type { ProjectStorage } from "./project-storage"
import { error } from "./storage"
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
  /** @deprecated Retired storage boundary; callers must use global MemoryAccess. */
  readonly project: (keyOrDirectory: string) => Effect.Effect<ProjectStorage, MemoryGraph.MemoryGraphError>
  /** @deprecated Context is provenance, never a storage selector. */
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
 * @adr 0022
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
    const valid = yield* Effect.try({
      try: () => MemoryGraph.resolveConfig("/unused", input),
      catch: () => undefined,
    }).pipe(Effect.catch(() => Effect.succeed(undefined)))
    const diagnostic =
      loaded.diagnostic ?? (!valid ? "invalid memory configuration; memory disabled until restart" : undefined)
    const globalPaths = yield* Effect.try({ try: () => Paths.resolvePositronicPaths(), catch: () => undefined }).pipe(
      Effect.catch(() => Effect.succeed(undefined)),
    )
    const validation =
      diagnostic || !globalPaths
        ? Effect.fail(error("io", diagnostic ?? "invalid server HOME configuration"))
        : Effect.try({
            try: () => new GlobalStorage(globalPaths, input ?? {}),
            catch: () => error("io", "invalid server HOME configuration"),
          })
    const storage = yield* validation.pipe(Effect.catch(() => Effect.succeed(undefined)))
    const startup = yield* (storage ? storage.validate() : validation).pipe(Effect.result)
    let storageDiagnostic = startup._tag === "Failure" ? startup.failure.message : undefined
    const settings: Settings = {
      backend: input?.backend ?? "graphify",
      get diagnostic() {
        return storageDiagnostic
      },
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
    const global: Authority["global"] = () =>
      Effect.gen(function* () {
        // Revalida arquivos sem alterar a configuracao capturada na inicializacao.
        const current = yield* (storage ? storage.assertReadable() : validation).pipe(Effect.result)
        storageDiagnostic = current._tag === "Failure" ? current.failure.message : undefined
        if (current._tag === "Failure") return yield* Effect.fail(current.failure)
        return storage!
      })
    // Legacy requests must not silently become global writes or open experimental local files.
    const retired = <A>(): Effect.Effect<A, MemoryGraph.MemoryGraphError> =>
      Effect.fail(
        startup._tag === "Failure"
          ? startup.failure
          : error("invalid-input", "project memory storage is retired; use global MemoryAccess"),
      )
    const project: Authority["project"] = () => retired()
    const context: Authority["context"] = () => retired()
    const service: MemoryGraph.Interface = {
      query: () => retired(),
      retrieve: () => retired(),
      get: () => retired(),
      traverse: () => retired(),
      upsert: () => retired(),
      delete: () => retired(),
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
  deps: [Config.node],
})
export * as MemoryRuntime from "./runtime"
