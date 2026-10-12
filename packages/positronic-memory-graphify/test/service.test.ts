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
  const paths = Paths.resolvePositronicPaths({
    HOME: root,
    POSITRONIC_HOME: join(root, "home"),
    POSITRONIC_PROJECTS: join(root, "projects"),
  })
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
  test.each(["graphify", "sqlite"] as const)(
    "%s isolates contexts, retrieves text, traverses, and deletes",
    async (backend) => {
      const service = await memory(backend)
      await Effect.runPromise(
        service.upsert(
          node("one", "release checklist", [{ sourceID: "one", targetID: "two", relation: "depends_on" }]),
        ),
      )
      await Effect.runPromise(service.upsert(node("two", "publish package")))
      await Effect.runPromise(
        service.upsert({ ...node("global", "global release policy"), scope: "global", projectKey: undefined }),
      )

      expect(
        (
          await Effect.runPromise(service.retrieve({ scope: "project", projectKey: "project-a", text: "checklist" }))
        ).map((item) => item.id),
      ).toEqual(["one"])
      expect(
        (await Effect.runPromise(service.retrieve({ scope: "global", text: "policy" }))).map((item) => item.id),
      ).toEqual(["global"])
      expect(await Effect.runPromise(service.traverse("one", { depth: 2 }))).toEqual([
        expect.objectContaining({ targetID: "two" }),
      ])

      await Effect.runPromise(service.delete("one"))
      expect(await Effect.runPromise(service.traverse("two", { depth: 1 }))).toEqual([])
    },
  )

  test("limits Graphify project contexts without counting the global graph", async () => {
    const service = await memory()
    await Effect.runPromise(service.upsert(node("one", "one")))
    await Effect.runPromise(service.upsert({ ...node("two", "two"), projectKey: "project-b" }))
    await expect(
      Effect.runPromise(service.upsert({ ...node("three", "three"), projectKey: "project-c" })),
    ).rejects.toMatchObject({ reason: "context-limit" })
  })

  test("serializes concurrent writes to one Graphify context", async () => {
    const service = await memory()
    await Effect.runPromise(
      Effect.all([service.upsert(node("one", "one")), service.upsert(node("two", "two"))], {
        concurrency: "unbounded",
      }),
    )

    expect(
      (await Effect.runPromise(service.retrieve({ scope: "project", projectKey: "project-a", limit: 10 })))
        .map((item) => item.id)
        .toSorted(),
    ).toEqual(["one", "two"])
  })

  test.each(["graphify", "sqlite"] as const)("%s keeps same node IDs isolated between sessions", async (backend) => {
    const service = await memory(backend)
    const first = { ...node("shared", "first"), scope: "session" as const, sessionID: "one" }
    const second = { ...node("shared", "second"), scope: "session" as const, sessionID: "two" }
    await Effect.runPromise(service.upsert(first))
    await Effect.runPromise(service.upsert(second))

    expect(
      await Effect.runPromise(service.retrieve({ scope: "session", projectKey: "project-a", sessionID: "one" })),
    ).toEqual([expect.objectContaining({ id: "shared", content: "first" })])
    expect(
      await Effect.runPromise(service.retrieve({ scope: "session", projectKey: "project-a", sessionID: "two" })),
    ).toEqual([expect.objectContaining({ id: "shared", content: "second" })])
  })

  test.each(["graphify", "sqlite"] as const)("%s searches memory metadata", async (backend) => {
    const service = await memory(backend)
    await Effect.runPromise(service.upsert({ ...node("one", "release"), metadata: { owner: "operations" } }))

    expect(
      (
        await Effect.runPromise(service.retrieve({ scope: "project", projectKey: "project-a", text: "operations" }))
      ).map((item) => item.id),
    ).toEqual(["one"])
  })

  test("rejects project keys that could escape the Graphify context root", async () => {
    const service = await memory()
    await expect(
      Effect.runPromise(service.upsert({ ...node("one", "one"), projectKey: "../escape" })),
    ).rejects.toMatchObject({ reason: "invalid-input" })
  })
})

test.each(["graphify", "sqlite"] as const)(
  "%s contextual CAS, lexical search, cursors and delete/recreate",
  async (backend) => {
    const service = await memory(backend)
    const first = await Effect.runPromise(service.upsert(node("same", 'Ação release "checklist"'), { ifAbsent: true }))
    const second = await Effect.runPromise(
      service.upsert({ ...node("same", "other"), projectKey: "project-b" }, { ifAbsent: true }),
    )
    const ref = { context: { scope: "project" as const, projectKey: "project-a" }, id: "same" }
    await expect(Effect.runPromise(service.delete("same"))).rejects.toMatchObject({ reason: "ambiguous-id" })
    expect(
      (await Effect.runPromise(service.retrieve({ ...ref.context, text: '"acao" checklist' }))).map((n) => n.id),
    ).toEqual(["same"])
    expect(await Effect.runPromise(service.retrieve({ ...ref.context, kinds: [] }))).toEqual([])
    expect((await Effect.runPromise(service.get(ref))).revision).toEqual(first.revision!)
    const page = await Effect.runPromise(service.query({ ...ref.context, limit: 1 }))
    const update = await Effect.runPromise(
      service.upsert({ ...first, content: "updated" }, { expectedRevision: first.revision! }),
    )
    expect(update.createdAt).toEqual(first.createdAt)
    expect(update.revision).not.toEqual(first.revision)
    await expect(Effect.runPromise(service.delete(ref, first.revision!))).rejects.toMatchObject({ reason: "conflict" })
    await Effect.runPromise(service.delete(ref, update.revision!))
    const recreated = await Effect.runPromise(service.upsert(first, { ifAbsent: true }))
    await expect(Effect.runPromise(service.delete(ref, update.revision!))).rejects.toMatchObject({ reason: "conflict" })
    expect(recreated.revision).not.toEqual(update.revision)
    expect(page.revision).not.toEqual((await Effect.runPromise(service.query(ref.context))).revision)
    expect(
      (await Effect.runPromise(service.get({ ...ref, context: { scope: "project", projectKey: "project-b" } })))
        .revision,
    ).toEqual(second.revision!)
    await Effect.runPromise(service.close())
  },
)

test.each(["graphify", "sqlite"] as const)(
  "%s pagination conflicts and concurrent conditional writes",
  async (backend) => {
    const service = await memory(backend)
    for (let i = 0; i < 4; i++) await Effect.runPromise(service.upsert(node(`n${i}`, "release")))
    const query = { scope: "project" as const, projectKey: "project-a", limit: 2 }
    const first = await Effect.runPromise(service.query(query))
    const next = await Effect.runPromise(service.query({ ...query, cursor: first.nextCursor! }))
    expect(new Set([...first.items, ...next.items].map((item) => item.node.id)).size).toBe(4)
    await Effect.runPromise(service.upsert(node("new", "release")))
    await expect(Effect.runPromise(service.query({ ...query, cursor: first.nextCursor! }))).rejects.toMatchObject({
      reason: "conflict",
    })
    const outcomes = await Promise.allSettled([
      Effect.runPromise(service.upsert(node("race", "one"), { ifAbsent: true })),
      Effect.runPromise(service.upsert(node("race", "two"), { ifAbsent: true })),
    ])
    expect(outcomes.filter((value) => value.status === "fulfilled")).toHaveLength(1)
    await expect(Effect.runPromise(service.upsert(node("bad\u0000id", "one")))).rejects.toMatchObject({
      reason: "invalid-input",
    })
    await Effect.runPromise(service.close())
  },
)
