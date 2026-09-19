import { describe, expect, test } from "bun:test"
import { Effect, Layer } from "effect"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { FSUtil } from "@opencode-ai/core/fs-util"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { Paths, Projects } from "@positronic/projects"
import * as JournalPaths from "../src/paths"
import { JournalError } from "../src/schema"
import { MarkdownJournalStore, type ResolvedProject } from "../src/markdown-store"

const stubProjects: Projects.Registry.Interface = {
  list: () => Effect.succeed([]),
  info: () => Effect.die(new Error("not used")),
  create: () => Effect.die(new Error("not used")),
  open: () => Effect.die(new Error("not used")),
  close: () => Effect.succeed(false),
  isOpen: () => Effect.succeed(false),
  opened: () => Effect.succeed([]),
  restore: () => Effect.succeed([]),
  resolveKey: () => Effect.die(new Error("not used")),
}

const stubProjectsLayer: Layer.Layer<Projects.Service, never, never> = Layer.succeed(Projects.Service, stubProjects)

const testLayer: Layer.Layer<FSUtil.Service | Projects.Service, never, never> = Layer.merge(
  LayerNode.compile(FSUtil.node),
  stubProjectsLayer,
)

const run = <A, E>(
  effect: Effect.Effect<A, E, FSUtil.Service | Projects.Service>,
): Promise<A> => Effect.runPromise(effect.pipe(Effect.provide(testLayer)))

const runExit = <A, E>(
  effect: Effect.Effect<A, E, FSUtil.Service | Projects.Service>,
): Promise<{ _tag: "Success" | "Failure"; value?: A; cause?: unknown }> =>
  Effect.runPromiseExit(effect.pipe(Effect.provide(testLayer))).then((exit) => {
    if (exit._tag === "Success") return { _tag: "Success", value: exit.value }
    return { _tag: "Failure", cause: exit.cause }
  })

const stableResolver = (resolved: ResolvedProject) => (keyOrName: string) => {
  if (keyOrName === resolved.projectKey || keyOrName === resolved.projectRoot || keyOrName === "alpha") {
    return Effect.succeed(resolved)
  }
  return Effect.fail(
    new JournalError({
      reason: "io",
      message: `no such project: ${keyOrName}`,
    }),
  )
}

async function setup(): Promise<{ root: string; home: string; projects: string; resolved: ResolvedProject }> {
  const root = await mkdtemp(join(tmpdir(), "positronic-journal-store-"))
  const home = join(root, "home")
  const projects = join(root, "Projects")
  await mkdir(home, { recursive: true })
  await mkdir(projects, { recursive: true })
  const projectRoot = join(projects, "alpha")
  await mkdir(projectRoot, { recursive: true })
  const paths = Paths.resolvePositronicPaths({
    HOME: root,
    POSITRONIC_HOME: home,
    POSITRONIC_PROJECTS: projects,
  })
  const resolved: ResolvedProject = {
    projectRoot,
    displayName: "Alpha",
    projectKey: Paths.projectKeyForPath(projectRoot),
  }
  return { root, home, projects, resolved }
}

describe("MarkdownJournalStore.append", () => {
  test("first append creates header + entry", async () => {
    const { root, resolved } = await setup()
    try {
      const now = () => 1700000000000
      const store = new MarkdownJournalStore({
        paths: Paths.resolvePositronicPaths({ HOME: root }),
        now,
        projectResolver: stableResolver(resolved),
      })
      const header = await run(store.append("alpha", { author: "operator", body: "hello world" }))
      expect(header.schemaVersion).toBe(1)
      expect(header.projectKey).toBe(resolved.projectKey)
      expect(header.displayName).toBe("Alpha")
      expect(header.createdAt).toBe(now())
      expect(header.lastEntryAt).toBe(now())

      const journalPath = JournalPaths.journalPathForProject(
        Paths.resolvePositronicPaths({ HOME: root }).home,
        resolved.projectRoot,
      )
      const markdown = await readFile(journalPath, "utf8")
      expect(markdown).toContain("# Alpha Journal")
      expect(markdown).toContain("<!-- positronic-journal: ")
      expect(markdown).toContain("<!-- positronic-entry: ")
      expect(markdown).toContain("hello world")
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("second append preserves header and appends entry", async () => {
    const { root, resolved } = await setup()
    try {
      const store = new MarkdownJournalStore({
        paths: Paths.resolvePositronicPaths({ HOME: root }),
        projectResolver: stableResolver(resolved),
      })
      await run(store.append("alpha", { author: "operator", body: "first" }))
      await run(store.append("alpha", { author: "agent", body: "second" }))
      const entries = await run(store.read("alpha"))
      expect(entries).toHaveLength(2)
      expect(entries[0]?.body).toBe("first")
      expect(entries[1]?.body).toBe("second")
      expect(entries[1]?.author).toBe("agent")
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("appends preserve header.createdAt but advance lastEntryAt", async () => {
    const { root, resolved } = await setup()
    try {
      const now = () => 1700000000000
      const store = new MarkdownJournalStore({
        paths: Paths.resolvePositronicPaths({ HOME: root }),
        now,
        projectResolver: stableResolver(resolved),
      })
      const header1 = await run(store.append("alpha", { author: "operator", body: "first" }))
      const header2 = await run(store.append("alpha", { author: "operator", body: "second", timestamp: now() + 1000 }))
      expect(header1.createdAt).toBe(now())
      expect(header1.lastEntryAt).toBe(now())
      expect(header2.createdAt).toBe(now())
      expect(header2.lastEntryAt).toBe(now() + 1000)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("rejects empty body via schema", async () => {
    const { root, resolved } = await setup()
    try {
      const store = new MarkdownJournalStore({
        paths: Paths.resolvePositronicPaths({ HOME: root }),
        projectResolver: stableResolver(resolved),
      })
      const exit = await runExit(store.append("alpha", { author: "operator", body: "" }))
      expect(exit._tag).toBe("Failure")
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("rejects entry exceeding maxEntryBytes", async () => {
    const { root, resolved } = await setup()
    try {
      const store = new MarkdownJournalStore({
        paths: Paths.resolvePositronicPaths({ HOME: root }),
        maxEntryBytes: 32,
        projectResolver: stableResolver(resolved),
      })
      const exit = await runExit(
        store.append("alpha", { author: "operator", body: "this body is way too long for the configured limit" }),
      )
      expect(exit._tag).toBe("Failure")
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("rejects journal exceeding maxJournalBytes", async () => {
    const { root, resolved } = await setup()
    try {
      const store = new MarkdownJournalStore({
        paths: Paths.resolvePositronicPaths({ HOME: root }),
        maxJournalBytes: 512,
        projectResolver: stableResolver(resolved),
      })
      const exit = await runExit(
        store.append("alpha", { author: "operator", body: "x".repeat(2000) }),
      )
      expect(exit._tag).toBe("Failure")
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})

describe("MarkdownJournalStore.read / list", () => {
  test("read returns empty array when no journal exists", async () => {
    const { root, resolved } = await setup()
    try {
      const store = new MarkdownJournalStore({
        paths: Paths.resolvePositronicPaths({ HOME: root }),
        projectResolver: stableResolver(resolved),
      })
      const entries = await run(store.read("alpha"))
      expect(entries).toEqual([])
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("read filters by topic substring (case-insensitive)", async () => {
    const { root, resolved } = await setup()
    try {
      const store = new MarkdownJournalStore({
        paths: Paths.resolvePositronicPaths({ HOME: root }),
        projectResolver: stableResolver(resolved),
      })
      await run(store.append("alpha", { author: "operator", body: "TODO add tests" }))
      await run(store.append("alpha", { author: "operator", body: "DONE shipped feature" }))
      const filtered = await run(store.read("alpha", { topic: "todo" }))
      expect(filtered).toHaveLength(1)
      expect(filtered[0]?.body).toBe("TODO add tests")
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("list returns summary previews", async () => {
    const { root, resolved } = await setup()
    try {
      const store = new MarkdownJournalStore({
        paths: Paths.resolvePositronicPaths({ HOME: root }),
        projectResolver: stableResolver(resolved),
      })
      await run(store.append("alpha", { author: "operator", body: "hello world this is the first entry" }))
      const summaries = await run(store.list("alpha"))
      expect(summaries).toHaveLength(1)
      expect(summaries[0]?.author).toBe("operator")
      expect(summaries[0]?.preview).toBe("hello world this is the first entry")
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("markdown returns full markdown file", async () => {
    const { root, resolved } = await setup()
    try {
      const store = new MarkdownJournalStore({
        paths: Paths.resolvePositronicPaths({ HOME: root }),
        projectResolver: stableResolver(resolved),
      })
      await run(store.append("alpha", { author: "operator", body: "line 1" }))
      const markdown = await run(store.markdown("alpha"))
      expect(markdown).toContain("# Alpha Journal")
      expect(markdown).toContain("line 1")
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})

describe("MarkdownJournalStore.fingerprint reconciliation", () => {
  test("rebuilds index when manual edit changes fingerprint", async () => {
    const { root, resolved } = await setup()
    try {
      const paths = Paths.resolvePositronicPaths({ HOME: root })
      const store = new MarkdownJournalStore({
        paths,
        projectResolver: stableResolver(resolved),
      })
      await run(store.append("alpha", { author: "operator", body: "original" }))

      const journalPath = JournalPaths.journalPathForProject(paths.home, resolved.projectRoot)
      const markdown = await readFile(journalPath, "utf8")
      const tampered = markdown.replace("original", "tampered")
      await writeFile(journalPath, tampered, "utf8")

      const originalFingerprint = await Bun.file(journalPath).text().then((t) => {
        const hasher = new Bun.CryptoHasher("sha256")
        hasher.update(t)
        return hasher.digest("hex")
      })

      await run(store.read("alpha"))

      const indexPath = JournalPaths.journalIndexPathForProject(resolved.projectRoot)
      const db = await import("../src/index-sqlite")
      expect(db.readIndexFingerprint(indexPath)).toBe(originalFingerprint)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("rebuilds index when pending marker exists", async () => {
    const { root, resolved } = await setup()
    try {
      const paths = Paths.resolvePositronicPaths({ HOME: root })
      const store = new MarkdownJournalStore({
        paths,
        projectResolver: stableResolver(resolved),
      })
      await run(store.append("alpha", { author: "operator", body: "original" }))

      const pendingPath = JournalPaths.pendingMarkerPathFor(
        JournalPaths.journalPathForProject(paths.home, resolved.projectRoot),
      )
      await writeFile(pendingPath, "pending\n", "utf8")

      const entries = await run(store.read("alpha"))
      expect(entries).toHaveLength(1)
      const fileExists = await Bun.file(pendingPath).exists()
      expect(fileExists).toBe(false)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("rejects journal whose header claims a different project", async () => {
    const { root, resolved } = await setup()
    try {
      const paths = Paths.resolvePositronicPaths({ HOME: root })
      const journalPath = JournalPaths.journalPathForProject(paths.home, resolved.projectRoot)
      const wrongHeader = `# Bogus Journal\n\n<!-- positronic-journal: ${Buffer.from(
        JSON.stringify({
          schemaVersion: 1,
          projectKey: "different",
          journalPointer: journalPath,
          projectPath: "/somewhere/else",
          displayName: "Bogus",
          createdAt: 0,
          lastEntryAt: 0,
        }),
        "utf8",
      ).toString("base64url")} -->\n`
      await mkdir(join(paths.home, "journals", resolved.projectKey), { recursive: true })
      await writeFile(journalPath, wrongHeader, "utf8")

      const store = new MarkdownJournalStore({
        paths,
        projectResolver: stableResolver(resolved),
      })
      const exit = await runExit(store.read("alpha"))
      expect(exit._tag).toBe("Failure")
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})

describe("MarkdownJournalStore serialization", () => {
  test("concurrent appends serialize per project", async () => {
    const { root, resolved } = await setup()
    try {
      const store = new MarkdownJournalStore({
        paths: Paths.resolvePositronicPaths({ HOME: root }),
        now: (() => {
          let n = 1700000000000
          return () => ++n
        })(),
        projectResolver: stableResolver(resolved),
      })
      const appends = Array.from({ length: 10 }, (_, i) =>
        store.append("alpha", { author: "operator", body: `entry ${i}` }),
      )
      await Promise.all(appends.map((effect) => run(effect)))
      const entries = await run(store.read("alpha"))
      expect(entries).toHaveLength(10)
      const bodies = entries.map((entry) => entry.body)
      for (let i = 0; i < 10; i++) {
        expect(bodies).toContain(`entry ${i}`)
      }
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("serializes appends from independent store instances", async () => {
    const { root, resolved } = await setup()
    try {
      const paths = Paths.resolvePositronicPaths({ HOME: root })
      const first = new MarkdownJournalStore({ paths, projectResolver: stableResolver(resolved) })
      const second = new MarkdownJournalStore({ paths, projectResolver: stableResolver(resolved) })
      await Promise.all([
        run(first.append("alpha", { author: "operator", body: "first" })),
        run(second.append("alpha", { author: "operator", body: "second" })),
      ])
      expect(await run(first.read("alpha"))).toHaveLength(2)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("rejects invalid append timestamps before rendering", async () => {
    const { root, resolved } = await setup()
    try {
      const store = new MarkdownJournalStore({ paths: Paths.resolvePositronicPaths({ HOME: root }), projectResolver: stableResolver(resolved) })
      await expect(run(store.append("alpha", { author: "operator", body: "entry", timestamp: -1 }))).rejects.toMatchObject({
        reason: "invalid-input",
      })
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})

describe("MarkdownJournalStore.header", () => {
  test("returns header for non-existent journal (synthesizes default)", async () => {
    const { root, resolved } = await setup()
    try {
      const store = new MarkdownJournalStore({
        paths: Paths.resolvePositronicPaths({ HOME: root }),
        projectResolver: stableResolver(resolved),
      })
      const header = await run(store.header("alpha"))
      expect(header.projectKey).toBe(resolved.projectKey)
      expect(header.displayName).toBe("Alpha")
      expect(header.lastEntryAt).toBeGreaterThanOrEqual(0)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})
