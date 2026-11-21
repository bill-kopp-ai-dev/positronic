import { expect } from "bun:test"
import { $ } from "bun"
import { readFileSync } from "node:fs"
import path from "node:path"
import { Context, Deferred, Duration, Effect, Exit, Fiber, Layer, Logger, Scope } from "effect"
import { FileSystem } from "@opencode-ai/core/filesystem"
import { IdleResources } from "@opencode-ai/core/filesystem/idle-resources"
import { Watcher } from "@opencode-ai/core/filesystem/watcher"
import { Location } from "@opencode-ai/core/location"
import { buildLocationServiceMap, LocationServiceMap } from "@opencode-ai/core/location-services"
import { AbsolutePath } from "@opencode-ai/core/schema"
import { WorkspaceID } from "@opencode-ai/schema/workspace-id"
import { tmpdir } from "./fixture/tmpdir"
import { it } from "./lib/effect"

const baseline = process.env.POSITRONIC_F13_MEASURE === "baseline"
const measure = baseline || process.env.POSITRONIC_F13_MEASURE === "1"

function memory() {
  if (!measure) return
  const group = `/sys/fs/cgroup${readFileSync("/proc/self/cgroup", "utf8").trim().split("::")[1]}`
  return {
    anon: Number(readFileSync(`${group}/memory.stat`, "utf8").match(/^anon (\d+)$/m)?.[1]),
    peak: Number(readFileSync(`${group}/memory.peak`, "utf8").trim()),
  }
}

it.live(
  "bounds heavy resources across Locations while preserving a watcher lease",
  () =>
    Effect.gen(function* () {
      const makeLocation = (index: number) =>
        Effect.acquireRelease(
          Effect.promise(() => tmpdir()),
          (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
        ).pipe(Effect.map((tmp) => ({ index, directory: AbsolutePath.make(tmp.path) })))
      const fixtures = yield* Effect.forEach([0, 1, 2, 3, 4], makeLocation)
      yield* Effect.forEach(
        fixtures,
        (fixture) =>
          Effect.promise(async () => {
            await $`git init -q`.cwd(fixture.directory).quiet()
            await Bun.write(path.join(fixture.directory, `needle-${fixture.index}.txt`), "probe")
          }),
        { concurrency: "unbounded", discard: true },
      )

      const records: string[] = []
      const trace = Logger.layer([
        Logger.make(({ message }) => {
          if (Array.isArray(message) && typeof message[1]?.directory === "string") {
            records.push(`${message[0]}:${message[1].directory}`)
          }
        }),
      ])
      const useResources = Effect.gen(function* () {
        const locations = yield* LocationServiceMap.Service
        const first = Location.Ref.make({ directory: fixtures[0].directory })
        const refs = fixtures.slice(1).map((fixture) => Location.Ref.make({ directory: fixture.directory }))
        const watcherFor = (ref: Location.Ref) =>
          Effect.gen(function* () {
            const context = yield* locations.contextEffect(ref)
            yield* Context.get(context, Watcher.Service).retain
          })
        const find = (ref: Location.Ref) =>
          FileSystem.Service.use((fs) => fs.find({ query: "needle" })).pipe(Effect.provide(locations.get(ref)))
        const count = (event: string, ref?: Location.Ref) =>
          records.filter((record) => (ref ? record === `${event}:${ref.directory}` : record.startsWith(`${event}:`)))
            .length
        const acquired = "acquired file search index"
        const released = "released file search index"
        const opened = "acquired location watcher"
        const closed = "released location watcher"

        const before = memory()
        const retained = yield* Deferred.make<void>()
        const active = yield* watcherFor(first).pipe(
          Effect.andThen(Deferred.succeed(retained, undefined)),
          Effect.andThen(Effect.never),
          Effect.scoped,
          Effect.forkScoped,
        )
        yield* Deferred.await(retained)
        for (const ref of refs) {
          expect(yield* find(ref)).toHaveLength(1)
        }
        expect(count(acquired)).toBe(4)
        if (baseline) expect(count(released)).toBe(0)
        else expect(count(released)).toBeGreaterThanOrEqual(2)
        const loaded = memory()
        yield* Effect.sleep(Duration.millis(1150))
        expect(count(released)).toBe(baseline ? 0 : 4)
        const idle = memory()
        if (Watcher.hasNativeBinding()) {
          expect(count(opened, first)).toBe(1)
          expect(count(closed, first)).toBe(0)
        }
        expect(yield* find(refs[0])).toHaveLength(1)
        expect(count(acquired, refs[0])).toBe(baseline ? 1 : 2)
        const workspace = Location.Ref.make({ directory: refs[0].directory, workspaceID: WorkspaceID.create() })
        const previousScope = yield* Scope.fork(yield* Scope.Scope)
        const original = yield* Scope.provide(locations.contextEffect(refs[0]), previousScope)
        const isolated = yield* Scope.provide(locations.contextEffect(workspace), previousScope)
        expect(Context.get(original, FileSystem.Service)).not.toBe(Context.get(isolated, FileSystem.Service))
        yield* locations.invalidateDirectory(workspace.directory)
        const replacement = Context.get(yield* locations.contextEffect(refs[0]), FileSystem.Service)
        expect(replacement).not.toBe(Context.get(original, FileSystem.Service))
        expect(Context.get(yield* locations.contextEffect(workspace), FileSystem.Service)).not.toBe(
          Context.get(isolated, FileSystem.Service),
        )
        yield* Scope.close(previousScope, Exit.void)
        expect(Context.get(yield* locations.contextEffect(refs[0]), FileSystem.Service)).toBe(replacement)
        yield* Fiber.interrupt(active)
        yield* Effect.sleep(Duration.millis(1150))
        if (Watcher.hasNativeBinding()) expect(count(closed, first)).toBe(baseline ? 0 : 1)
        if (measure) console.log("F13 memory (bytes)", { baseline, before, loaded, idle, after: memory() })
      })
      yield* useResources.pipe(
        Effect.provide(
          buildLocationServiceMap(
            [],
            Layer.effect(
              IdleResources.Service,
              IdleResources.make(
                baseline ? { capacity: Infinity, ttl: "60 minutes" } : { capacity: 2, ttl: "1 second" },
              ),
            ),
          ),
        ),
        Effect.provide(trace),
      )
    }),
  20_000,
)
