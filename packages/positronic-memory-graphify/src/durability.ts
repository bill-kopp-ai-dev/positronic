import { mkdir, open, rename, rm } from "node:fs/promises"
import { dirname } from "node:path"
import { Effect } from "effect"
import { MemoryGraphError } from "./schema"

/** Persist bytes and the renamed directory entry before declaring a Memory/Dream commit durable. */
export function writeJSON(path: string, value: unknown) {
  return Effect.tryPromise({
    try: async () => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 })
      const temp = `${path}.${crypto.randomUUID()}.tmp`
      const file = await open(temp, "wx", 0o600)
      await file
        .writeFile(JSON.stringify(value) + "\n")
        .then(() => file.sync())
        .finally(() => file.close())
      await rename(temp, path).catch(async (cause: unknown) => {
        await rm(temp, { force: true })
        throw cause
      })
      const directory = await open(dirname(path), "r")
      await directory.sync().finally(() => directory.close())
    },
    catch: (cause) =>
      cause instanceof MemoryGraphError
        ? cause
        : new MemoryGraphError({ reason: "io", message: "cannot commit durable memory state" }),
  })
}
export * as MemoryDurability from "./durability"
