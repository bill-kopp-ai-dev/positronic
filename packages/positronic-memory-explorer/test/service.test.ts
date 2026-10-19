import { describe, expect, test } from "bun:test"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect } from "effect"
import { MemoryGraph } from "@positronic/memory-graphify"
import { Paths } from "@positronic/projects"
import { make } from "../src/service"

async function explorer(backend: "graphify" | "sqlite") {
  const root = await mkdtemp(join(tmpdir(), "positronic-memory-explorer-"))
  const paths = Paths.resolvePositronicPaths({
    HOME: root,
    POSITRONIC_HOME: join(root, "home"),
    POSITRONIC_PROJECTS: join(root, "projects"),
  })
  const storage = MemoryGraph.make(paths, { backend })
  return { explorer: make(storage), storage }
}

const node = (
  id: string,
  content: string,
  updatedAt: string,
  edges: readonly { sourceID: string; targetID: string; relation: string }[] = [],
) => ({
  id,
  scope: "project" as const,
  projectKey: "project-a",
  kind: "fact" as const,
  content,
  createdAt: "2026-09-19T00:00:00.000Z",
  updatedAt,
  edges,
})

describe("MemoryExplorer", () => {
  test.each(["graphify", "sqlite"] as const)(
    "%s exposes graph, timeline, scoped neighbors, and ask context",
    async (backend) => {
      const { explorer: subject, storage } = await explorer(backend)
      await Effect.runPromise(
        storage.upsert(
          node("one", "release checklist", "2026-09-19T01:00:00.000Z", [
            { sourceID: "one", targetID: "two", relation: "depends_on" },
          ]),
        ),
      )
      // Mutations assign server time; advance the clock past the first millisecond.
      await Bun.sleep(2)
      await Effect.runPromise(storage.upsert(node("two", "publish package", "2026-09-19T02:00:00.000Z")))
      await Effect.runPromise(
        storage.upsert({ ...node("other", "unrelated", "2026-09-19T03:00:00.000Z"), projectKey: "project-b" }),
      )

      expect((await Effect.runPromise(subject.graph({ scope: "project", projectKey: "project-a" }))).edges).toEqual([
        expect.objectContaining({ sourceID: "one", targetID: "two" }),
      ])
      expect(
        (await Effect.runPromise(subject.timeline({ scope: "project", projectKey: "project-a" }))).map(
          (item) => item.id,
        ),
      ).toEqual(["two", "one"])
      expect(
        (await Effect.runPromise(subject.neighbors({ scope: "project", projectKey: "project-a" }, "one"))).nodes
          .map((item) => item.id)
          .toSorted(),
      ).toEqual(["one", "two"])
      expect(subject.askContext(node("one", "release checklist", "2026-09-19T01:00:00.000Z"))).toContain(
        "release checklist",
      )
      await Effect.runPromise(storage.close())
    },
  )
})
