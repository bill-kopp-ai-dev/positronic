import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises"
import { hostname } from "node:os"
import { join } from "node:path"
import { Effect, Schema } from "effect"
export class Error extends Schema.TaggedErrorClass<Error>()("FileLockError", {
  reason: Schema.Literals(["io", "busy"]),
  message: Schema.String,
}) {}

// Identity is evidence, never a timeout. Unknown owners remain blocked;
// legacy records can only be recovered when their local PID is dead.
export function withLock<A, E, R>(
  root: string,
  name: string,
  effect: Effect.Effect<A, E, R>,
  attempts = 100,
): Effect.Effect<A, E | Error, R> {
  const path = join(root, name)
  const token = crypto.randomUUID()
  const acquire = Effect.tryPromise({
    try: async () => {
      await mkdir(root, { recursive: true, mode: 0o700 })
      for (let attempt = 0; attempt < attempts; attempt++) {
        const acquired = await mkdir(path, { mode: 0o700 }).then(
          () => true,
          (cause: NodeJS.ErrnoException) => {
            if (cause.code !== "EEXIST") throw cause
            return false
          },
        )
        if (acquired) {
          await writeFile(
            join(path, "owner.json"),
            JSON.stringify({
              token,
              pid: process.pid,
              host: hostname(),
              startedAt: new Date().toISOString(),
              boot: await readFile("/proc/sys/kernel/random/boot_id", "utf8").then(
                (text) => text.trim(),
                () => "",
              ),
              start: await processStart(process.pid),
            }),
            { mode: 0o600 },
          ).catch(async (error: unknown) => {
            await rm(path, { recursive: true })
            throw error
          })
          return
        }
        const raw = await readFile(join(path, "owner.json"), "utf8").catch(() => undefined)
        const owner =
          raw &&
          Effect.runSync(
            Effect.try({
              try: () =>
                JSON.parse(raw) as { pid: number; host: string; token: string; boot?: unknown; start?: unknown },
              catch: () => undefined,
            }).pipe(Effect.catch(() => Effect.succeed(undefined))),
          )
        if (owner && owner.host === hostname() && Number.isInteger(owner.pid) && owner.pid > 0) {
          const dead = Effect.runSync(
            Effect.try({
              try: () => {
                process.kill(owner.pid, 0)
                return false
              },
              catch: (cause) => !!cause && typeof cause === "object" && "code" in cause && cause.code === "ESRCH",
            }).pipe(Effect.catch((dead) => Effect.succeed(dead))),
          )
          const boot = await readFile("/proc/sys/kernel/random/boot_id", "utf8").then(
            (text) => text.trim(),
            () => "",
          )
          const start = await processStart(owner.pid)
          const identified =
            typeof owner.boot === "string" &&
            !!owner.boot &&
            typeof owner.start === "string" &&
            /^\d+$/.test(owner.start)
          const replaced = identified && !!boot && (owner.boot !== boot || (!!start && owner.start !== start))
          if (dead || replaced) {
            const recovery = `${path}.recovery`
            const exclusive = await mkdir(recovery, { mode: 0o700 }).then(
              () => true,
              (cause: NodeJS.ErrnoException) => {
                if (cause.code !== "EEXIST") throw cause
                return false
              },
            )
            if (exclusive) {
              await Promise.resolve()
                .then(async () => {
                  const latest = await readFile(join(path, "owner.json"), "utf8").catch(() => undefined)
                  if (latest === raw) {
                    const recovered = `${path}.abandoned-${crypto.randomUUID()}`
                    await rename(path, recovered).then(
                      () => rm(recovered, { recursive: true }),
                      (cause: NodeJS.ErrnoException) => {
                        if (cause.code !== "ENOENT") throw cause
                      },
                    )
                  }
                })
                .finally(() => rm(recovery, { recursive: true }))
            }
            continue
          }
        }
        if (attempt + 1 < attempts) await Bun.sleep(10)
      }
      throw new Error({ reason: "busy", message: "storage has a live or unverifiable lock owner" })
    },
    catch: (cause) => (cause instanceof Error ? cause : new Error({ reason: "io", message: "storage lock failed" })),
  })
  const release = Effect.tryPromise({
    try: async () => {
      const owner = JSON.parse(await readFile(join(path, "owner.json"), "utf8")) as { token: string }
      if (owner.token === token) await rm(path, { recursive: true })
    },
    catch: () => new Error({ reason: "io", message: "storage lock release failed" }),
  })
  return Effect.acquireUseRelease(
    acquire,
    () => effect,
    () => release.pipe(Effect.orDie),
  )
}

async function processStart(pid: number) {
  return readFile(`/proc/${pid}/stat`, "utf8").then(
    (text) => {
      const start = text.slice(text.lastIndexOf(")") + 2).split(" ")[19]
      return start && /^\d+$/.test(start) ? start : ""
    },
    () => "",
  )
}

export * as FileLock from "./file-lock"
