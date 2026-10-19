import { mkdir, open, rename, rm, lstat } from "node:fs/promises"
import { dirname, isAbsolute, join, parse, relative, resolve } from "node:path"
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

/** Validate existing ancestors even when HOME or its memory root does not exist yet. */
export async function assertPath(anchor: string, target: string, privateRoot = anchor): Promise<void> {
  const suffix = relative(anchor, target)
  if (
    !isAbsolute(anchor) ||
    resolve(anchor) !== anchor ||
    !isAbsolute(target) ||
    resolve(target) !== target ||
    suffix === ".." ||
    suffix.startsWith("../") ||
    isAbsolute(suffix)
  )
    throw new MemoryGraphError({ reason: "invalid-input", message: "invalid global memory path" })
  let current = parse(target).root
  for (const component of target.slice(current.length).split("/").filter(Boolean)) {
    current = join(current, component)
    const entry = await lstat(current).catch((cause: NodeJS.ErrnoException) => {
      if (cause.code === "ENOENT") return undefined
      throw cause
    })
    if (!entry) return
    if (entry.isSymbolicLink() || (current !== target && !entry.isDirectory()))
      throw new MemoryGraphError({ reason: "invalid-input", message: "noncanonical global memory path" })
    const privateSuffix = relative(privateRoot, current)
    if (privateSuffix !== ".." && !privateSuffix.startsWith("../") && !isAbsolute(privateSuffix)) {
      if (
        (!entry.isDirectory() && !entry.isFile()) ||
        (entry.mode & 0o077) !== 0 ||
        (process.getuid && entry.uid !== process.getuid())
      )
        throw new MemoryGraphError({
          reason: "io",
          message: "global memory requires private owned files and directories",
        })
    }
  }
}
