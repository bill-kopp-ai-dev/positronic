import { expect, test } from "bun:test"
import { Effect } from "effect"
import { collect, inspect, type SessionRecord } from "../src/positronic/memory/candidates"
import { emptyProject } from "../src/positronic/memory/dream-store"

test("metadata paging reaches eligible sessions beyond the first hundred and bounds transcripts", async () => {
  const records: SessionRecord[] = Array.from({ length: 105 }, (_, index) => ({
    id: `s${index}`,
    directory: "/server/a",
    title: "fixture",
    time: { updated: 1 },
  }))
  const pages: number[] = [],
    reads: string[] = []
  const result = await Effect.runPromise(
    collect({
      directory: "/server/a",
      force: false,
      minAgeMinutes: 60,
      maxSessions: 2,
      now: 10_000_000,
      list: (offset, limit) =>
        Effect.sync(() => {
          pages.push(offset)
          return records.slice(offset, offset + limit)
        }),
      idle: (id) => Effect.succeed(Number(id.slice(1)) >= 100),
      transcript: (id) =>
        Effect.sync(() => {
          reads.push(id)
          return "API deployment"
        }),
    }),
  )
  expect(pages).toEqual([0, 100])
  expect(reads).toEqual(["s100", "s101"])
  expect(result.map((item) => item.id)).toEqual(reads)
})
test("watermark avoids reading committed transcripts; resumed, force, empty and foreign sessions", async () => {
  const prior = {
    ...emptyProject(),
    checkpoints: { one: "old" },
    ledgers: {
      "one:old": {
        sessionID: "one",
        revision: "old",
        updatedAt: 1,
        analysis: { summary: "old", entities: [], frictions: [] },
        writes: [],
        committed: true,
      },
    },
  }
  let reads = 0
  const records: SessionRecord[] = [
    { id: "one", directory: "/server/a", title: "one", time: { updated: 1 } },
    { id: "foreign", directory: "/server/b", title: "foreign", time: { updated: 1 } },
    { id: "empty", directory: "/server/a", title: "empty", time: { updated: 1 } },
  ]
  const input = {
    directory: "/server/a",
    force: false,
    minAgeMinutes: 60,
    maxSessions: 20,
    prior,
    now: 10_000_000,
    list: () => Effect.succeed(records),
    idle: () => Effect.succeed(true),
    transcript: (id: string) =>
      Effect.sync(() => {
        reads++
        return id === "empty" ? "" : "API record"
      }),
  }
  expect(await Effect.runPromise(collect(input))).toHaveLength(0)
  expect(reads).toBe(1)
  expect(await Effect.runPromise(collect({ ...input, force: true }))).toHaveLength(1)
  records[0] = { ...records[0], time: { updated: 2 } }
  expect((await Effect.runPromise(collect(input)))[0].updatedAt).toBe(2)
})

test("canonical owner filter accepts subdirectories, excludes nested projects and retains only fingerprints in inventory", async () => {
  const records: SessionRecord[] = [
    { id: "root", directory: "/server/a", title: "root", time: { updated: 1 } },
    { id: "sub", directory: "/server/a/src", title: "sub", time: { updated: 1 } },
    { id: "nested", directory: "/server/a/nested", title: "nested", time: { updated: 1 } },
    { id: "neighbor", directory: "/server/ab", title: "neighbor", time: { updated: 1 } },
  ]
  const inventory = await Effect.runPromise(
    collect({
      directory: "/server/a",
      force: false,
      minAgeMinutes: 60,
      maxSessions: 10001,
      now: 10000000,
      owns: (directory) => Effect.succeed(["/server/a", "/server/a/src"].includes(directory)),
      list: () => Effect.succeed(records),
      idle: () => Effect.succeed(true),
      transcript: () => Effect.succeed("private source transcript"),
      omitTranscripts: true,
    }),
  )
  expect(inventory.map((item) => item.id)).toEqual(["root", "sub"])
  expect(inventory.every((item) => item.transcript === "" && item.revision.length === 64)).toBeTrue()
})

test("eligibility counts pending, recent and active sessions without rereading checkpointed transcripts", async () => {
  const records: SessionRecord[] = [
    { id: "done", directory: "/server/a", title: "done", time: { updated: 1 } },
    { id: "pending", directory: "/server/a", title: "pending", time: { updated: 2 } },
    { id: "recent", directory: "/server/a", title: "recent", time: { updated: 9_950_000 } },
    { id: "active", directory: "/server/a", title: "active", time: { updated: 2 } },
  ]
  const prior = {
    ...emptyProject(),
    checkpoints: { done: "done-revision" },
    ledgers: {
      "done:done-revision": {
        sessionID: "done",
        revision: "done-revision",
        updatedAt: 1,
        analysis: { summary: "done", entities: [], frictions: [] },
        writes: [],
        committed: true,
      },
    },
  }
  const transcripts: string[] = []
  const result = await Effect.runPromise(
    inspect({
      directory: "/server/a",
      owns: (directory) => Effect.succeed(directory === "/server/a"),
      prior,
      minAgeMinutes: 1,
      now: 10_000_000,
      list: () => Effect.succeed(records),
      idle: (id) => Effect.succeed(id !== "active"),
      transcript: (id) =>
        Effect.sync(() => {
          transcripts.push(id)
          return "changed transcript"
        }),
    }),
  )
  expect(result).toEqual({ pending: 1, recent: 1, active: 1, limited: false })
  expect(transcripts).toEqual(["pending"])
})
