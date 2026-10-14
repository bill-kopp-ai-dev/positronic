import { expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect, Layer } from "effect"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { FSUtil } from "@opencode-ai/core/fs-util"
import { Paths, Projects } from "@positronic/projects"
import { Journal } from "../src"

test("legacy service baseline resolves name/key/trusted local path and propagates registry failure", async () => {
  const root = await mkdtemp(join(tmpdir(), "journal-service-"))
  const cleanup = {
    async [Symbol.asyncDispose]() {
      await rm(root, { recursive: true, force: true })
    },
  }
  await using owned = cleanup
  const paths = Paths.resolvePositronicPaths({ HOME: root })
  const projects = Projects.make(paths)
  const journal = Journal.make(paths)
  const layer = Layer.merge(LayerNode.compile(FSUtil.node), Layer.succeed(Projects.Service, projects))
  await Effect.runPromise(
    Effect.gen(function* () {
      const project = yield* projects.create({ name: "demo" })
      yield* journal.append("demo", { author: "operator", body: "before cutover", timestamp: 1700000000000 })
      const named = yield* journal.read("demo")
      expect(yield* journal.read(project.projectKey)).toEqual(named)
      expect(yield* journal.read(project.projectRoot)).toEqual(named)
      const header = yield* journal.header("demo")
      expect(header.lastEntryAt).toBe(1700000000000)
      expect(header.createdAt).toBeGreaterThan(1700000000000) // Header creation time is independent of the supplied event timestamp.
      expect(yield* journal.markdown("demo")).toContain("before cutover")
      const absent = yield* Effect.flip(journal.read("missing"))
      expect(absent.reason).toBe("io") // Existing v1 loses the registry reason; JournalAccess corrects the new boundary.
    }).pipe(Effect.provide(layer)),
  )
})
