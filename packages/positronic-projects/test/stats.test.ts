import { describe, expect, test } from "bun:test"
import { Effect, Layer } from "effect"
import { mkdir, mkdtemp, rm, utimes, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { FSUtil } from "@positronic/opencode-core/fs-util"
import { LayerNode } from "@positronic/runtime/layer-node"
import * as Capsule from "../src/capsule"
import { finalizeStats, MAX_TREE_NODES, resolveBranch, summarizeJournal, summarizeTree } from "../src/stats"

const fsLayer: Layer.Layer<FSUtil.Service, never, never> = LayerNode.compile(FSUtil.node)

const run = <A, E>(effect: Effect.Effect<A, E, FSUtil.Service>): Promise<A> =>
  Effect.runPromise(effect.pipe(Effect.provide(fsLayer)))

// Stat-friendly policy: declares `.env` as sensitive so the helper
// exercises the matcher. `sensitivePaths` is the same field used by
// `tree.walk`.
const basePolicy: Capsule.ProjectPolicy = {
  trust: "default",
  default: "allow",
  rules: [],
  sensitivePaths: [".env", ".env.*", "**/.env", "**/.env.*"],
}

describe("summarizeTree", () => {
  test("counts files/dirs and flags sensitive nodes", async () => {
    const root = await mkdtemp(join(tmpdir(), "stats-tree-"))
    try {
      // Layout:
      //   root/
      //   ├── README.md
      //   ├── src/index.ts
      //   ├── src/util.ts
      //   ├── .env            (sensitive)
      //   ├── .gitignore      (gitignored pattern: should be ignored only if gitignore says so)
      //   └── pkg/sub/file.ts (3 dirs + 1 file deep)
      await mkdir(join(root, "src"), { recursive: true })
      await mkdir(join(root, "pkg", "sub"), { recursive: true })
      await writeFile(join(root, "README.md"), "hi")
      await writeFile(join(root, "src", "index.ts"), "export {}")
      await writeFile(join(root, "src", "util.ts"), "export {}")
      await writeFile(join(root, ".env"), "SECRET=1")
      await writeFile(join(root, ".gitignore"), "")
      await writeFile(join(root, "pkg", "sub", "file.ts"), "//")

      const stats = await run(summarizeTree({ projectRoot: root, policy: basePolicy }))
      // 5 tracked files: README.md, .env, .gitignore, src/index.ts, src/util.ts,
      // pkg/sub/file.ts. The `.gitignore` is *not* a candidate for the
      // ignore matcher (the file's contents are gitignore rules, not a
      // file flag), so it is counted.
      expect(stats.fileCount).toBe(6)
      // 3 dirs: src, pkg, pkg/sub.
      expect(stats.dirCount).toBe(3)
      // 1 sensitive: .env (subdirectory `.env` patterns only fire when nested).
      expect(stats.sensitiveCount).toBe(1)
      expect(stats.truncated).toBe(false)
      expect(typeof stats.lastActivityAt).toBe("number")
      expect(stats.lastActivityAt).toBeGreaterThan(0)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("records the most recent mtime across files and dirs", async () => {
    const root = await mkdtemp(join(tmpdir(), "stats-mtime-"))
    try {
      await writeFile(join(root, "old.txt"), "old")
      // Backdate the file by 1 hour.
      const oneHourAgo = new Date(Date.now() - 3_600_000)
      await utimes(join(root, "old.txt"), oneHourAgo, oneHourAgo)
      await writeFile(join(root, "fresh.txt"), "fresh")
      const stats = await run(summarizeTree({ projectRoot: root, policy: basePolicy }))
      expect(stats.lastActivityAt).toBeDefined()
      // `fresh.txt` should be the upper bound; pick a generous delta so
      // the assertion is immune to filesystem timestamp truncation.
      expect(
        Math.abs((stats.lastActivityAt ?? 0) - Math.floor((await lastMtime(root, "fresh.txt")) ?? 0)),
      ).toBeLessThan(2)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("flags `truncated` when the node cap is exceeded", async () => {
    const root = await mkdtemp(join(tmpdir(), "stats-truncated-"))
    try {
      // Generate MAX_TREE_NODES + 50 files so the bounded walk trips.
      for (let i = 0; i < MAX_TREE_NODES + 50; i++) {
        await writeFile(join(root, `f${i}.txt`), `${i}`)
      }
      const stats = await run(summarizeTree({ projectRoot: root, policy: basePolicy }))
      expect(stats.truncated).toBe(true)
      // We don't pin the count exactly because the cap is a queue-driven
      // soft limit; it just has to be at least one and not have hit the
      // full payload.
      expect(stats.fileCount).toBeGreaterThan(0)
      expect(stats.fileCount).toBeLessThanOrEqual(MAX_TREE_NODES)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("returns the zero stats shape on an empty directory", async () => {
    const root = await mkdtemp(join(tmpdir(), "stats-empty-"))
    try {
      const stats = await run(summarizeTree({ projectRoot: root, policy: basePolicy }))
      expect(stats.fileCount).toBe(0)
      expect(stats.dirCount).toBe(0)
      expect(stats.sensitiveCount).toBe(0)
      expect(stats.truncated).toBe(false)
      expect(stats.lastActivityAt).toBeUndefined()
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})

describe("summarizeJournal", () => {
  test("does not infer authorized counts from legacy ndjson", async () => {
    const root = await mkdtemp(join(tmpdir(), "stats-journal-"))
    try {
      await mkdir(join(root, ".positronic", "journal"), { recursive: true })
      await writeFile(
        join(root, ".positronic", "journal", "log.ndjson"),
        '{"timestamp":1}\n\n{"timestamp":2}\n   \n{"timestamp":3}\n',
      )
      const stats = await run(summarizeJournal(root))
      expect(stats.entryCount).toBeUndefined()
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("leaves the count unavailable without a journal grant", async () => {
    const root = await mkdtemp(join(tmpdir(), "stats-journal-missing-"))
    try {
      const stats = await run(summarizeJournal(root))
      expect(stats.entryCount).toBeUndefined()
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})

describe("resolveBranch", () => {
  test("returns undefined when git: false", async () => {
    const result = await Effect.runPromise(resolveBranch("/tmp", false))
    expect(result).toBeUndefined()
  })
})

describe("finalizeStats", () => {
  test("merges tree + journal + branch and omits branch when undefined", () => {
    const merged = finalizeStats(
      {
        fileCount: 4,
        dirCount: 2,
        sensitiveCount: 1,
        lastActivityAt: 1000,
        truncated: true,
      },
      { entryCount: 7 },
      "main",
    )
    expect(merged).toEqual({
      lastActivityAt: 1000,
      entryCount: 7,
      fileCount: 4,
      dirCount: 2,
      sensitiveCount: 1,
      treeTruncated: true,
      branch: "main",
    })
  })

  test("omits `branch` when resolveBranch yields undefined", () => {
    const merged = finalizeStats(
      { fileCount: 0, dirCount: 0, sensitiveCount: 0, lastActivityAt: undefined, truncated: false },
      { entryCount: 0 },
      undefined,
    )
    expect("branch" in merged).toBe(false)
  })
})

async function lastMtime(root: string, name: string): Promise<number | undefined> {
  // Minimal helper so the assertion in `records the most recent mtime`
  // can compare with the value the kernel reports. Avoids relying on
  // Bun.file/lstat from outside the effect runtime.
  const { stat } = await import("node:fs/promises")
  const s = await stat(join(root, name))
  return Number(s.mtimeMs)
}
