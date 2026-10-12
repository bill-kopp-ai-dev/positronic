import { mkdir, writeFile, rename, readFile, rm } from "node:fs/promises"
import { hostname } from "node:os"
import { join } from "node:path"
import { Effect } from "effect"
import { Paths } from "@positronic/projects"

/** Shared cross-process activity marker; ownership is never inferred from age. */
export function setActivity(sessionID: string, active: boolean) {
  return Effect.tryPromise({
    try: async () => {
      const root = join(Paths.resolvePositronicPaths().home, "dream", "activity")
      const path = join(root, `${sessionID}.json`)
      await mkdir(root, { recursive: true, mode: 0o700 })
      if (!active) {
        const raw = await readFile(path, "utf8").catch(() => undefined)
        if (raw) {
          const owner: unknown = JSON.parse(raw)
          if (
            typeof owner === "object" &&
            owner !== null &&
            "pid" in owner &&
            "host" in owner &&
            owner.pid === process.pid &&
            owner.host === hostname()
          )
            await rm(path)
        }
        return
      }
      const temp = `${path}.${crypto.randomUUID()}.tmp`
      await writeFile(temp, JSON.stringify({ pid: process.pid, host: hostname(), updatedAt: Date.now() }), {
        mode: 0o600,
      })
      await rename(temp, path)
    },
    catch: () => new Error("Session activity persistence unavailable"),
  })
}

export * as MemoryActivity from "./activity"
