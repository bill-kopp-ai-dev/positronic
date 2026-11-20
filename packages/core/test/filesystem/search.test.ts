import { describe, expect } from "bun:test"
import fs from "fs/promises"
import path from "path"
import { Effect, Layer } from "effect"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { FileSystem } from "@opencode-ai/core/filesystem"
import { Location } from "@opencode-ai/core/location"
import { Ripgrep } from "@opencode-ai/core/ripgrep"
import { internalTrees } from "@opencode-ai/core/filesystem/positronic-home"
import { AbsolutePath, RelativePath } from "@opencode-ai/core/schema"
import { tmpdir } from "../fixture/tmpdir"
import { location } from "../fixture/location"
import { testEffect } from "../lib/effect"

const it = testEffect(LayerNode.compile(Ripgrep.node))

const withTmp = <A, E, R>(f: (directory: AbsolutePath) => Effect.Effect<A, E, R>) =>
  Effect.acquireRelease(
    Effect.promise(() => tmpdir()),
    (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
  ).pipe(Effect.flatMap((tmp) => f(AbsolutePath.make(tmp.path))))

describe("Ripgrep", () => {
  it.live("selects the pruned Home search and permits explicit internal paths", () =>
    withTmp((cwd) =>
      Effect.gen(function* () {
        const previous = process.env.POSITRONIC_HOME
        process.env.POSITRONIC_HOME = cwd
        yield* Effect.addFinalizer(() => Effect.sync(() => {
          if (previous === undefined) delete process.env.POSITRONIC_HOME
          else process.env.POSITRONIC_HOME = previous
        }))
        yield* Effect.promise(() => fs.mkdir(path.join(cwd, "runtime")))
        yield* Effect.promise(() => fs.writeFile(path.join(cwd, "allowed.txt"), "needle"))
        yield* Effect.promise(() => fs.writeFile(path.join(cwd, "runtime", "internal.txt"), "needle"))
        yield* Effect.gen(function* () {
          const search = yield* FileSystem.Service
          expect((yield* search.glob({ pattern: "**/*.txt" })).map((item) => item.path)).toEqual([RelativePath.make("allowed.txt")])
          expect((yield* search.grep({ pattern: "needle" })).map((item) => item.entry.path)).toEqual([RelativePath.make("allowed.txt")])
          expect((yield* search.grep({ pattern: "needle", path: RelativePath.make("runtime") })).map((item) => item.entry.path)).toEqual([RelativePath.make("runtime/internal.txt")])
          yield* Effect.gen(function* () {
            while (!(yield* search.find({ query: "allowed" })).length) yield* Effect.sleep("20 millis")
          }).pipe(Effect.timeout("5 seconds"))
          expect((yield* search.find({ query: "internal" })).length).toBe(0)
          expect((yield* search.find({ query: "allowed" })).map((item) => item.path)).toContain(RelativePath.make("allowed.txt"))
        }).pipe(Effect.provide(LayerNode.compile(FileSystem.node, [
          [Location.node, Layer.succeed(Location.Service, Location.Service.of(location({ directory: cwd })))],
        ])))
      }),
    ),
  )

  it.live("prunes internal Home trees while preserving explicit and project searches", () =>
    withTmp((cwd) =>
      Effect.gen(function* () {
        const previous = process.env.POSITRONIC_HOME
        process.env.POSITRONIC_HOME = cwd
        yield* Effect.addFinalizer(() => Effect.sync(() => {
          if (previous === undefined) delete process.env.POSITRONIC_HOME
          else process.env.POSITRONIC_HOME = previous
        }))
        yield* Effect.promise(() => fs.mkdir(path.join(cwd, "runtime", "deep"), { recursive: true }))
        yield* Effect.promise(() => fs.mkdir(path.join(cwd, "project", "runtime"), { recursive: true }))
        yield* Effect.promise(() => fs.writeFile(path.join(cwd, "allowed.txt"), "needle"))
        yield* Effect.promise(() => fs.writeFile(path.join(cwd, "runtime", "deep", "internal.txt"), "needle"))
        yield* Effect.promise(() => fs.writeFile(path.join(cwd, "project", "runtime", "project.txt"), "needle"))
        const rg = yield* Ripgrep.Service
        const files = yield* rg.find({ cwd, pattern: "*", limit: 100 })
        const expected = [RelativePath.make("allowed.txt"), RelativePath.make("project/runtime/project.txt")]
        expect(files.map((item) => item.path).sort()).toEqual(expected)
        expect((yield* rg.glob({ cwd, pattern: "**/*.txt", limit: 100 })).map((item) => item.path).sort()).toEqual(expected)
        expect((yield* rg.grep({ cwd, pattern: "needle", limit: 100 })).map((item) => item.entry.path).sort()).toEqual(expected)
        const explicit = path.join(cwd, "runtime")
        expect(internalTrees(explicit)).toEqual([])
        expect((yield* rg.find({ cwd: explicit, pattern: "*", limit: 100 })).map((item) => item.path)).toEqual([RelativePath.make("deep/internal.txt")])
        expect(internalTrees(path.join(cwd, "project"))).toEqual([])
      }),
    ),
  )

  it.live("globs files as an array", () =>
    withTmp((cwd) =>
      Effect.gen(function* () {
        yield* Effect.promise(() => fs.mkdir(path.join(cwd, "src")))
        yield* Effect.promise(() => fs.writeFile(path.join(cwd, "src", "match.ts"), "needle\n"))
        const result = yield* (yield* Ripgrep.Service).glob({ cwd, pattern: "**/*.ts", limit: 10 })
        expect(result.map((item) => item.path)).toEqual([RelativePath.make("src/match.ts")])
      }),
    ),
  )

  it.live("greps files with include filtering", () =>
    withTmp((cwd) =>
      Effect.gen(function* () {
        yield* Effect.promise(() => fs.mkdir(path.join(cwd, "src")))
        yield* Effect.promise(() => fs.writeFile(path.join(cwd, "src", "match.ts"), "needle\n"))
        yield* Effect.promise(() => fs.writeFile(path.join(cwd, "src", "skip.txt"), "needle\n"))
        const result = yield* (yield* Ripgrep.Service).grep({ cwd, pattern: "needle", include: "*.ts", limit: 10 })
        expect(result).toHaveLength(1)
        expect(result[0]?.entry.path).toBe(RelativePath.make("src/match.ts"))
        expect(result[0]?.submatches[0]?.text).toBe("needle")
      }),
    ),
  )
})
