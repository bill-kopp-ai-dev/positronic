import { dirname, resolve } from "node:path"
import { mkdir, rename, writeFile } from "node:fs/promises"
import { Effect, Schema } from "effect"
import { FSUtil } from "@positronic/opencode-core/fs-util"

export const STATE_SCHEMA_VERSION = 1

export const ActiveProjectState = Schema.Struct({
  schemaVersion: Schema.Literal(STATE_SCHEMA_VERSION),
  activeProjectPath: Schema.optional(Schema.String),
})
export interface ActiveProjectState extends Schema.Schema.Type<typeof ActiveProjectState> {}

export function activeStatePath(home: string): string {
  return resolve(home, "state.json")
}

export const readActiveState = Effect.fn("Projects.readActiveState")(function* (home: string) {
  const fs = yield* FSUtil.Service
  const path = activeStatePath(home)
  const exists = yield* fs.existsSafe(path)
  if (!exists) return {} as ActiveProjectState
  const raw = yield* fs.readJson(path).pipe(Effect.catch(() => Effect.succeed(undefined)))
  if (!raw || typeof raw !== "object") return {} as ActiveProjectState
  const decoded = Schema.decodeUnknownOption(ActiveProjectState)(raw)
  return decoded._tag === "Some" ? decoded.value : ({} as ActiveProjectState)
})

export const writeActiveState = Effect.fn("Projects.writeActiveState")(function* (input: {
  home: string
  state: ActiveProjectState
}) {
  const path = activeStatePath(input.home)
  yield* Effect.tryPromise({
    try: async () => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 })
      const temporary = `${path}.${crypto.randomUUID()}.tmp`
      await writeFile(temporary, JSON.stringify(input.state, null, 2) + "\n", { mode: 0o600 })
      await rename(temporary, path)
    },
    catch: (cause) =>
      cause instanceof Error
        ? new Error(`failed to persist active project state at ${path}: ${cause.message}`)
        : new Error(`failed to persist active project state at ${path}: ${String(cause)}`),
  })
})

export * as State from "./state"
