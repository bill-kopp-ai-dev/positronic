import { describe, expect, test } from "bun:test"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect } from "effect"
import { Paths } from "@positronic/projects"
import { make } from "../src/service"
import type { MemoryEdge } from "../src/schema"

async function memory(backend: "graphify" | "sqlite" = "graphify") {
  const root = await mkdtemp(join(tmpdir(), "positronic-memory-"))
  const paths = Paths.resolvePositronicPaths({ HOME: root, POSITRONIC_HOME: join(root, "home"), POSITRONIC_PROJECTS: join(root, "projects") })
  return make(paths, { backend, graphify_max_contexts: 2 })
}

const node = (id: string, content: string, edges: readonly MemoryEdge[] = []) => ({
  id,
  scope: "project" as const,
  projectKey: "project-a",
  kind: "fact" as const,
  content,
  createdAt: "2026-09-19T00:00:00.000Z",
  updatedAt: "2026-09-19T00:00:00.000Z",
  edges,
})

describe("MemoryGraph", () => {
  test.each(["graphify", "sqlite"] as const)("%s isolates contexts, retrieves text, traverses, and deletes", async (backend) => {
    const service = await memory(backend)
    await Effect.runPromise(service.upsert(node("one", "release checklist", [{ sourceID: "one", targetID: "two", relation: "depends_on" }])))
    await Effect.runPromise(service.upsert(node("two", "publish package")))
    await Effect.runPromise(service.upsert({ ...node("global", "global release policy"), scope: "global", projectKey: undefined }))

    expect((await Effect.runPromise(service.retrieve({ scope: "project", projectKey: "project-a", text: "checklist" }))).map((item) => item.id)).toEqual(["one"])
    expect((await Effect.runPromise(service.retrieve({ scope: "global", text: "policy" }))).map((item) => item.id)).toEqual(["global"])
    expect(await Effect.runPromise(service.traverse("one", { depth: 2 }))).toEqual([expect.objectContaining({ targetID: "two" })])

    await Effect.runPromise(service.delete("one"))
    expect(await Effect.runPromise(service.traverse("two", { depth: 1 }))).toEqual([])
  })

  test("limits Graphify project contexts without counting the global graph", async () => {
    const service = await memory()
    await Effect.runPromise(service.upsert(node("one", "one")))
    await Effect.runPromise(service.upsert({ ...node("two", "two"), projectKey: "project-b" }))
    await expect(Effect.runPromise(service.upsert({ ...node("three", "three"), projectKey: "project-c" }))).rejects.toMatchObject({ reason: "context-limit" })
  })

  test("rejects project keys that could escape the Graphify context root", async () => {
    const service = await memory()
    await expect(Effect.runPromise(service.upsert({ ...node("one", "one"), projectKey: "../escape" }))).rejects.toMatchObject({ reason: "invalid-input" })
  })
})
