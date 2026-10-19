import { describe, expect, test } from "bun:test"
import { Effect, Layer } from "effect"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { FSUtil } from "@positronic/opencode-core/fs-util"
import { LayerNode } from "@positronic/runtime/layer-node"
import * as Tree from "../src/tree"

const fsLayer: Layer.Layer<FSUtil.Service, never, never> = LayerNode.compile(FSUtil.node)

async function withTempProject<T>(
  setup: (projectRoot: string) => Promise<void>,
  fn: (projectRoot: string) => Promise<T>,
): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), "positronic-projects-tree-"))
  const projectRoot = join(dir, "demo")
  try {
    await mkdir(projectRoot, { recursive: true })
    await setup(projectRoot)
    return await fn(projectRoot)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

const DEFAULT_POLICY: Parameters<typeof Tree.walk>[0]["policy"] = {
  schemaVersion: 1,
}

async function runWalk(input: {
  projectRoot: string
  options?: Tree.WalkOptions
}): Promise<Tree.TreeResponse> {
  return Effect.runPromise(
    Tree.walk({
      projectRoot: input.projectRoot,
      policy: DEFAULT_POLICY,
      options: input.options,
    }).pipe(Effect.provide(fsLayer)),
  )
}

describe("tree walker", () => {
  test("1. small project (5 files) returns an exact match", async () => {
    await withTempProject(
      async (projectRoot) => {
        await mkdir(join(projectRoot, "src"), { recursive: true })
        await writeFile(join(projectRoot, "README.md"), "hello")
        await writeFile(join(projectRoot, "src", "main.ts"), "// main")
        await writeFile(join(projectRoot, "src", "util.ts"), "// util")
        await writeFile(join(projectRoot, "data.json"), "{}")
        await writeFile(join(projectRoot, "scripts", "build.sh"), "#!/bin/sh\n", {
          mode: 0o755,
        }).catch(async () => {
          await mkdir(join(projectRoot, "scripts"), { recursive: true })
          await writeFile(join(projectRoot, "scripts", "build.sh"), "#!/bin/sh\n", {
            mode: 0o755,
          })
        })
      },
      async (projectRoot) => {
        const result = await runWalk({ projectRoot })
        expect(result.nodes.map((n) => n.path).sort()).toEqual([
          ".",
          "README.md",
          "data.json",
          "scripts",
          "scripts/build.sh",
          "src",
          "src/main.ts",
          "src/util.ts",
        ])
        expect(result.truncated).toBe(false)
      },
    )
  })

  test("2. honors .gitignore + hard excludes", async () => {
    await withTempProject(
      async (projectRoot) => {
        await writeFile(join(projectRoot, ".gitignore"), "node_modules/\ndist/\n.cache/\nbuild/\n")
        await mkdir(join(projectRoot, "node_modules"), { recursive: true })
        await writeFile(join(projectRoot, "node_modules", "pkg.json"), "{}")
        await mkdir(join(projectRoot, "dist"), { recursive: true })
        await writeFile(join(projectRoot, "dist", "out.js"), "noop")
        await mkdir(join(projectRoot, "src"), { recursive: true })
        await writeFile(join(projectRoot, "src", "main.ts"), "// main")
      },
      async (projectRoot) => {
        const result = await runWalk({ projectRoot })
        const paths = result.nodes.map((n) => n.path)
        expect(paths).toContain("src/main.ts")
        expect(paths).not.toContain("node_modules")
        expect(paths).not.toContain("node_modules/pkg.json")
        expect(paths).not.toContain("dist")
        expect(paths).not.toContain(".cache")
      },
    )
  })

  test("3. flags .env as sensitive when policy.sensitivePaths lists it", async () => {
    await withTempProject(
      async (projectRoot) => {
        await writeFile(join(projectRoot, ".env"), "secret=1")
        await writeFile(join(projectRoot, "main.ts"), "// main")
      },
      async (projectRoot) => {
        const result = await runWalk({
          projectRoot,
          options: { includeHidden: true },
        })
        const envNode = result.nodes.find((n) => n.path === ".env")
        const mainNode = result.nodes.find((n) => n.path === "main.ts")
        expect(envNode?.sensitive).toBe(true)
        expect(mainNode?.sensitive).toBe(false)
      },
    )
  })

  test("4. includeIgnored=true exposes gitignored entries", async () => {
    await withTempProject(
      async (projectRoot) => {
        await writeFile(join(projectRoot, ".gitignore"), "build/\n")
        await mkdir(join(projectRoot, "build"), { recursive: true })
        await writeFile(join(projectRoot, "build", "out.bin"), "0101")
      },
      async (projectRoot) => {
        const result = await runWalk({
          projectRoot,
          options: { includeIgnored: true, includeHidden: true },
        })
        expect(result.nodes.map((n) => n.path)).toContain("build/out.bin")
      },
    )
  })

  test("5. hard excludes always win even when includeHidden + includeIgnored are set", async () => {
    await withTempProject(
      async (projectRoot) => {
        await mkdir(join(projectRoot, ".git"), { recursive: true })
        await writeFile(join(projectRoot, ".git", "HEAD"), "ref: refs/heads/main")
        await mkdir(join(projectRoot, "node_modules"), { recursive: true })
        await writeFile(join(projectRoot, "node_modules", "pkg.json"), "{}")
        await mkdir(join(projectRoot, ".positronic", "journal"), { recursive: true })
        await writeFile(join(projectRoot, ".positronic", "journal", "log.ndjson"), "{}")
      },
      async (projectRoot) => {
        const result = await runWalk({
          projectRoot,
          options: { includeIgnored: true, includeHidden: true, depth: 8 },
        })
        const paths = result.nodes.map((n) => n.path)
        expect(paths).not.toContain(".git")
        expect(paths).not.toContain("node_modules")
        expect(paths).not.toContain(".positronic/journal")
        expect(paths).not.toContain(".positronic/journal/log.ndjson")
      },
    )
  })

  test("truncates when maxNodes is reached and reports truncated=true", async () => {
    await withTempProject(
      async (projectRoot) => {
        for (let i = 0; i < 8; i++) {
          await writeFile(join(projectRoot, `f-${i}.txt`), `text ${i}`)
        }
      },
      async (projectRoot) => {
        const result = await runWalk({
          projectRoot,
          options: { maxNodes: 4 },
        })
        expect(result.nodes.length).toBeLessThanOrEqual(4)
        expect(result.truncated).toBe(true)
      },
    )
  })
})

describe("GitignoreMatcher", () => {
  test("respects negation (!pattern)", () => {
    const matcher = new Tree.GitignoreMatcher(["build/", "!build/keep.txt"])
    expect(matcher.match("build/out.bin")).toBe(true)
    expect(matcher.match("build/keep.txt")).toBe(false)
  })

  test("uses the last matching rule, including a later ignore after negation", () => {
    const matcher = new Tree.GitignoreMatcher(["!keep.txt", "keep.txt"])
    expect(matcher.match("keep.txt")).toBe(true)
  })

  test("anchors patterns starting with /", () => {
    const matcher = new Tree.GitignoreMatcher(["/only-root.txt"])
    expect(matcher.match("only-root.txt")).toBe(true)
    expect(matcher.match("sub/only-root.txt")).toBe(false)
  })

  test("supports ** across segments", () => {
    const matcher = new Tree.GitignoreMatcher(["src/**/*.tmp"])
    expect(matcher.match("src/a/b/c.tmp")).toBe(true)
    expect(matcher.match("docs/c.tmp")).toBe(false)
  })
})
