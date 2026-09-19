import { resolve } from "node:path"

export interface MemoryConfig {
  readonly backend: "graphify" | "sqlite"
  readonly graphifyMaxContexts: number
  readonly graphifyRoot: string
  readonly sqlitePath: string
}

export interface MemoryConfigInput {
  readonly backend?: "graphify" | "sqlite"
  readonly graphify_max_contexts?: number
  readonly fallback_sqlite_path?: string
}

export function resolveConfig(home: string, input: MemoryConfigInput = {}, env: NodeJS.ProcessEnv = process.env): MemoryConfig {
  const configuredLimit = input.graphify_max_contexts ?? parseLimit(env.GRAPHIFY_MAX_CONTEXTS)
  return {
    backend: input.backend ?? "graphify",
    graphifyMaxContexts: configuredLimit ?? 16,
    graphifyRoot: resolve(home, "memory", "graphify"),
    sqlitePath: input.fallback_sqlite_path ?? resolve(home, "memory.sqlite"),
  }
}

function parseLimit(value: string | undefined): number | undefined {
  if (!value) return
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 1) return
  return parsed
}

export * as MemoryConfig from "./config"
