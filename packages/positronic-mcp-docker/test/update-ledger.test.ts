import { expect, test } from "bun:test"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { UpdateLedger } from "../src/update-ledger"

const digest = (value: string) => `sha256:${value.repeat(64)}`
const request = {
  id: "request-1",
  sessionID: "session-1",
  target: "agent" as const,
  candidate: { imageId: digest("a"), buildRecord: digest("b"), version: "candidate" },
  previous: { release: digest("c"), config: digest("d") },
}

test("durable admission reconciles retries, serializes competitors and fails closed on corruption", async () => {
  const directory = await mkdtemp(join(tmpdir(), "positronic-update-ledger-"))
  try {
    const store = new UpdateLedger.Store(directory)
    const [first, retry] = await Promise.all([store.submit(request), store.submit(request)])
    expect(first).toEqual(retry)
    expect(first.state).toBe("awaiting-barrier")
    expect(await new UpdateLedger.Store(directory).status(request.id)).toEqual(first)
    await expect(store.submit({ ...request, candidate: { ...request.candidate, imageId: digest("e") } })).rejects.toBeInstanceOf(UpdateLedger.Conflict)
    await expect(store.submit({ ...request, id: "request-2" })).rejects.toBeInstanceOf(UpdateLedger.Conflict)
    await expect(store.submit({ ...request, id: "../unsafe" })).rejects.toThrow()
    const saved = JSON.parse(await readFile(join(directory, "ledger.json"), "utf8"))
    expect(saved.entries).toHaveLength(1)
    await writeFile(join(directory, "ledger.json"), "{")
    await expect(store.submit(request)).rejects.toThrow()
    expect(await readFile(join(directory, "ledger.json"), "utf8")).toBe("{")
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test("separate processes contend and a lost response is recovered from disk", async () => {
  const directory = await mkdtemp(join(tmpdir(), "positronic-update-process-"))
  try {
    const script = `import { UpdateLedger } from ${JSON.stringify(join(import.meta.dir, "../src/update-ledger.ts"))};
      const store = new UpdateLedger.Store(process.argv[1]);
      await store.submit(JSON.parse(process.argv[2]));`
    const spawn = (id: string) => Bun.spawn([process.execPath, "-e", script, directory, JSON.stringify({ ...request, id })], {
      stdout: "ignore", stderr: "ignore",
    })
    const first = spawn("first")
    const second = spawn("second")
    const codes = await Promise.all([first.exited, second.exited])
    expect(codes.toSorted()).toEqual([0, 1])
    const winner = codes[0] === 0 ? "first" : "second"
    const recovered = await new UpdateLedger.Store(directory).submit({ ...request, id: winner })
    expect(await new UpdateLedger.Store(directory).status(winner)).toEqual(recovered)
    expect(recovered.state).toBe("awaiting-barrier")
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test("transitions are durable, conditional and retain completed request history", async () => {
  const directory = await mkdtemp(join(tmpdir(), "positronic-update-states-"))
  try {
    const store = new UpdateLedger.Store(directory)
    await store.submit(request)
    await expect(store.transition(request.id, "awaiting-barrier", "switching")).rejects.toBeInstanceOf(UpdateLedger.Conflict)
    await store.transition(request.id, "awaiting-barrier", "admitted")
    const releasing = await store.transition(request.id, "admitted", "releasing")
    expect(await new UpdateLedger.Store(directory).transition(request.id, "admitted", "releasing")).toEqual(releasing)
    await expect(store.transition(request.id, "awaiting-barrier", "cancelled")).rejects.toBeInstanceOf(UpdateLedger.Conflict)
    await store.transition(request.id, "releasing", "drained")
    await store.transition(request.id, "drained", "switching")
    await store.transition(request.id, "switching", "rolling-back")
    await store.transition(request.id, "rolling-back", "finalizing-rollback")
    const rolledBack = await store.transition(request.id, "finalizing-rollback", "rolled-back")
    expect(await new UpdateLedger.Store(directory).status(request.id)).toEqual(rolledBack)
    await store.submit({ ...request, id: "request-2" })
    expect(await store.submit(request)).toEqual(rolledBack)
    await expect(store.submit({ ...request, id: "request-3" })).rejects.toBeInstanceOf(UpdateLedger.Conflict)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test("ambiguous recovery keeps the deployment locked", async () => {
  const directory = await mkdtemp(join(tmpdir(), "positronic-update-ambiguous-"))
  try {
    const store = new UpdateLedger.Store(directory)
    await store.submit(request)
    await store.transition(request.id, "awaiting-barrier", "admitted")
    await store.transition(request.id, "admitted", "releasing")
    await store.transition(request.id, "releasing", "needs-manual-recovery")
    await expect(new UpdateLedger.Store(directory).submit({ ...request, id: "request-2" })).rejects.toBeInstanceOf(UpdateLedger.Conflict)
    await expect(store.transition(request.id, "needs-manual-recovery", "cancelled")).rejects.toBeInstanceOf(UpdateLedger.Conflict)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test("competing transitions cannot both advance the same request", async () => {
  const directory = await mkdtemp(join(tmpdir(), "positronic-update-race-"))
  try {
    const store = new UpdateLedger.Store(directory)
    await store.submit(request)
    await store.transition(request.id, "awaiting-barrier", "admitted")
    await store.transition(request.id, "admitted", "releasing")
    const results = await Promise.allSettled([
      store.transition(request.id, "releasing", "drained"),
      new UpdateLedger.Store(directory).transition(request.id, "releasing", "finalizing-cancellation"),
    ])
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1)
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1)
    expect(["drained", "finalizing-cancellation"]).toContain((await store.status(request.id))?.state ?? "missing")
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
