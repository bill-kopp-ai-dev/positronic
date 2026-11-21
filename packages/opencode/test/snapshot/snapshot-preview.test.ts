import { afterEach, expect } from "bun:test"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { FSUtil } from "@opencode-ai/core/fs-util"
import { Effect, Layer } from "effect"
import { Snapshot } from "../../src/snapshot"
import { disposeAllInstances, provideInstance, testInstanceStoreLayer, TestInstance } from "../fixture/fixture"
import { testEffect } from "../lib/effect"

const it = testEffect(Layer.mergeAll(LayerNode.compile(LayerNode.group([Snapshot.node, FSUtil.node])), testInstanceStoreLayer))

afterEach(async () => {
  await disposeAllInstances()
})

const write = (file: string, content: string | Uint8Array) =>
  FSUtil.Service.use((fs) => fs.writeWithDirs(file, content))
const rm = (file: string) =>
  FSUtil.Service.use((fs) => fs.remove(file, { recursive: true, force: true }).pipe(Effect.ignore))

const rows = (count: number) => Array.from({ length: count }, (_, index) => `row-${String(index).padStart(3, "0")}`)

const bootstrap = Effect.fn("SnapshotPreview.bootstrap")(function* () {
  const tmp = yield* TestInstance
  return tmp.directory
})

it.instance(
  "preview keeps a finite context around the change",
  Effect.gen(function* () {
    const dir = yield* bootstrap()
    const snapshot = yield* Snapshot.Service
    const file = `${dir}/wide.txt`
    yield* write(file, rows(200).join("\n") + "\n")
    const before = yield* snapshot.track()
    expect(before).toBeTruthy()
    yield* write(file, rows(200).map((row, index) => (index === 100 ? "row-100-changed" : row)).join("\n") + "\n")
    const after = yield* snapshot.track()
    expect(after).toBeTruthy()

    const diffs = yield* snapshot.diffFull(before!, after!)
    expect(diffs.length).toBe(1)
    const preview = diffs[0]!
    expect(preview.status).toBe("modified")
    expect(preview.patch).toContain("+row-100-changed")
    expect(preview.patch).toContain("-row-100")
    // The unchanged head of the file is outside the context of the hunk.
    expect(preview.patch).not.toContain("row-000")
    expect(preview.limited).toBeUndefined()
  }),
  { git: true },
)

it.instance(
  "file above the preview budget reports a limited preview without blocking the other files",
  Effect.gen(function* () {
    const dir = yield* bootstrap()
    const snapshot = yield* Snapshot.Service
    const big = `${dir}/big.txt`
    const small = `${dir}/small.txt`
    yield* write(big, "x".repeat(1024 * 1024 + 64))
    yield* write(small, "small\n")
    const before = yield* snapshot.track()
    expect(before).toBeTruthy()
    yield* write(big, "y".repeat(1024 * 1024 + 64))
    yield* write(small, "small changed\n")
    const after = yield* snapshot.track()
    expect(after).toBeTruthy()

    const diffs = yield* snapshot.diffFull(before!, after!)
    expect(diffs.map((item) => item.file)).toEqual(["big.txt", "small.txt"])
    const limited = diffs.find((item) => item.file === "big.txt")!
    expect(limited.limited).toBe(true)
    expect(limited.status).toBe("modified")
    expect(limited.additions).toBeGreaterThan(0)
    expect(limited.deletions).toBeGreaterThan(0)
    expect(limited.patch ?? "").toBe("")
    const preview = diffs.find((item) => item.file === "small.txt")!
    expect(preview.limited).toBeUndefined()
    expect(preview.patch).toContain("+small changed")
  }),
  { git: true },
)

it.instance(
  "detailed diff of one file is read on demand",
  Effect.gen(function* () {
    const dir = yield* bootstrap()
    const snapshot = yield* Snapshot.Service
    const file = `${dir}/wide.txt`
    yield* write(file, rows(200).join("\n") + "\n")
    const before = yield* snapshot.track()
    expect(before).toBeTruthy()
    yield* write(file, rows(200).map((row, index) => (index === 100 ? "row-100-changed" : row)).join("\n") + "\n")
    const after = yield* snapshot.track()
    expect(after).toBeTruthy()

    const preview = (yield* snapshot.diffFull(before!, after!))[0]!
    expect(preview.patch).not.toContain("row-000")

    const detail = yield* snapshot.diffFile(before!, after!, "wide.txt")
    expect(detail).toBeDefined()
    expect(detail!.status).toBe("modified")
    expect(detail!.additions).toBe(preview.additions)
    expect(detail!.deletions).toBe(preview.deletions)
    expect(detail!.patch).toContain("+row-100-changed")
    expect(detail!.patch).toContain("row-000")

    expect(yield* snapshot.diffFile(before!, after!, "missing.txt")).toBeUndefined()
  }),
  { git: true },
)

it.instance(
  "preview keeps the counts of a deleted file above the budget",
  Effect.gen(function* () {
    const dir = yield* bootstrap()
    const snapshot = yield* Snapshot.Service
    const big = `${dir}/big.txt`
    yield* write(big, "x".repeat(1024 * 1024 + 64))
    const before = yield* snapshot.track()
    expect(before).toBeTruthy()
    yield* rm(big)
    const after = yield* snapshot.track()
    expect(after).toBeTruthy()

    const diffs = yield* snapshot.diffFull(before!, after!)
    expect(diffs.length).toBe(1)
    expect(diffs[0]!.file).toBe("big.txt")
    expect(diffs[0]!.status).toBe("deleted")
    expect(diffs[0]!.limited).toBe(true)
    expect(diffs[0]!.deletions).toBeGreaterThan(0)
  }),
  { git: true },
)
