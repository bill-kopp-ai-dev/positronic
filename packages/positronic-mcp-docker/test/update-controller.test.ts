import { expect, test } from "bun:test"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { UpdateController } from "../src/update-controller"
import { UpdateLedger } from "../src/update-ledger"
import { UpdateBarrier } from "../src/update-barrier"

const digest = (value: string) => `sha256:${value.repeat(64)}`
const request = {
  id: "request",
  sessionID: "session",
  target: "agent" as const,
  candidate: { imageId: digest("a"), buildRecord: digest("b"), version: "candidate" },
  previous: { release: digest("c"), config: digest("d") },
}

test("controller drains, switches and releases the barrier; lost response reconciles", async () => {
  const directory = await mkdtemp(join(tmpdir(), "update-controller-"))
  try {
    const store = new UpdateLedger.Store(directory)
    await store.submit(request)
    const release = join(directory, "release")
    await writeFile(release, "previous")
    const calls: string[] = []
    const driver: UpdateController.Driver = {
      preflight: async () => true,
      installBarrier: async () => { calls.push("barrier"); return true },
      drain: async () => { calls.push("drain"); return true },
      switchRelease: async () => { calls.push("switch"); await writeFile(release, "candidate"); throw new Error("lost response") },
      observe: async () => (await readFile(release, "utf8")) === "candidate" ? "candidate" : "previous",
      healthy: async () => true,
      restore: async () => { calls.push("restore"); await writeFile(release, "previous") },
      releaseBarrier: async () => { calls.push("release") },
    }
    expect((await new UpdateController.Controller(directory, driver).run(request.id))?.state).toBe("succeeded")
    expect((await new UpdateController.Controller(directory, driver).run(request.id))?.state).toBe("succeeded")
    expect(calls.filter((item) => item === "switch")).toHaveLength(1)
    expect(calls).toContain("release")
    expect(await store.active()).toBeUndefined()
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test("unhealthy candidate rolls back and crash recovery does not repeat an uncertain switch", async () => {
  const directory = await mkdtemp(join(tmpdir(), "update-controller-rollback-"))
  try {
    const store = new UpdateLedger.Store(directory)
    await store.submit(request)
    const release = join(directory, "release")
    await writeFile(release, "previous")
    const calls: string[] = []
    const driver: UpdateController.Driver = {
      preflight: async () => true, installBarrier: async () => true, drain: async () => true,
      switchRelease: async () => { calls.push("switch"); await writeFile(release, "candidate") },
      observe: async () => (await readFile(release, "utf8")) === "candidate" ? "candidate" : "previous",
      healthy: async (_request, current) => current === "previous",
      restore: async () => { calls.push("restore"); await writeFile(release, "previous") },
      releaseBarrier: async () => { calls.push("release") },
    }
    expect((await new UpdateController.Controller(directory, driver).run(request.id))?.state).toBe("rolled-back")
    expect(calls).toEqual(["switch", "restore", "release"])
    await store.submit({ ...request, id: "crash" })
    await store.transition("crash", "awaiting-barrier", "admitted")
    await store.transition("crash", "admitted", "releasing")
    await store.transition("crash", "releasing", "drained")
    await store.transition("crash", "drained", "switching")
    expect((await new UpdateController.Controller(directory, driver).run("crash"))?.state).toBe("rolled-back")
    expect(calls.filter((item) => item === "switch")).toHaveLength(1)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test("active work keeps the barrier closed and an ambiguous release requires recovery", async () => {
  const directory = await mkdtemp(join(tmpdir(), "update-controller-busy-"))
  try {
    const store = new UpdateLedger.Store(directory)
    await store.submit(request)
    const driver: UpdateController.Driver = {
      preflight: async () => true, installBarrier: async () => true, drain: async () => false,
      switchRelease: async () => { throw new Error("unexpected switch") }, observe: async () => "unknown",
      healthy: async () => false, restore: async () => {}, releaseBarrier: async () => { throw new Error("unexpected release") },
    }
    const controller = new UpdateController.Controller(directory, driver)
    expect((await controller.run(request.id))?.state).toBe("releasing")
    await store.transition(request.id, "releasing", "drained")
    await store.transition(request.id, "drained", "switching")
    expect((await controller.run(request.id))?.state).toBe("needs-manual-recovery")
    await expect(store.submit({ ...request, id: "other" })).rejects.toBeInstanceOf(UpdateLedger.Conflict)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test("preflight failure does not switch and a failed restoration keeps admission locked", async () => {
  const directory = await mkdtemp(join(tmpdir(), "update-controller-failure-"))
  try {
    const store = new UpdateLedger.Store(directory)
    await store.submit(request)
    const calls: string[] = []
    const driver: UpdateController.Driver = {
      preflight: async () => false,
      installBarrier: async () => { throw new Error("unexpected barrier") },
      drain: async () => { throw new Error("unexpected drain") },
      switchRelease: async () => { calls.push("switch") },
      observe: async () => "candidate", healthy: async () => false,
      restore: async () => { calls.push("restore"); throw new Error("restore failed") },
      releaseBarrier: async () => { calls.push("release") },
    }
    const controller = new UpdateController.Controller(directory, driver)
    expect((await controller.run(request.id))?.state).toBe("cancelled")
    expect(calls).toEqual(["release"])
    await store.submit({ ...request, id: "failed-restore" })
    await store.transition("failed-restore", "awaiting-barrier", "admitted")
    await store.transition("failed-restore", "admitted", "releasing")
    await store.transition("failed-restore", "releasing", "drained")
    await store.transition("failed-restore", "drained", "switching")
    expect((await controller.run("failed-restore"))?.state).toBe("needs-manual-recovery")
    expect(calls).toEqual(["release", "restore"])
    await expect(store.submit({ ...request, id: "other" })).rejects.toBeInstanceOf(UpdateLedger.Conflict)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test("a failed barrier release keeps the request active and is retried after restart", async () => {
  const directory = await mkdtemp(join(tmpdir(), "update-controller-finalize-"))
  try {
    const store = new UpdateLedger.Store(directory)
    await store.submit(request)
    let attempts = 0
    const driver: UpdateController.Driver = {
      preflight: async () => true, installBarrier: async () => true, drain: async () => true,
      switchRelease: async () => {}, observe: async () => "candidate", healthy: async () => true,
      restore: async () => { throw new Error("unexpected restore") },
      releaseBarrier: async () => { if (++attempts === 1) throw new Error("unavailable") },
    }
    await expect(new UpdateController.Controller(directory, driver).run(request.id)).rejects.toThrow("unavailable")
    expect((await store.active())?.state).toBe("finalizing-success")
    await expect(store.submit({ ...request, id: "other" })).rejects.toBeInstanceOf(UpdateLedger.Conflict)
    expect((await new UpdateController.Controller(directory, driver).run(request.id))?.state).toBe("succeeded")
    expect(attempts).toBe(2)
    expect(await store.active()).toBeUndefined()
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test("controller waits for a real barrier lease before switching", async () => {
  const directory = await mkdtemp(join(tmpdir(), "update-controller-leases-"))
  try {
    const store = new UpdateLedger.Store(directory)
    const barrier = new UpdateBarrier.Barrier(join(directory, "barrier"))
    const lease = await barrier.admit()
    await store.submit(request)
    let switches = 0
    const driver: UpdateController.Driver = {
      preflight: async () => true,
      installBarrier: async (input) => { await barrier.install(input.id); return true },
      drain: (input) => barrier.drained(input.id),
      switchRelease: async () => { switches++ }, observe: async () => "candidate", healthy: async () => true,
      restore: async () => { throw new Error("unexpected restore") },
      releaseBarrier: (input) => barrier.release(input.id),
    }
    const controller = new UpdateController.Controller(directory, driver)
    expect((await controller.run(request.id))?.state).toBe("releasing")
    expect(switches).toBe(0)
    await expect(barrier.admit()).rejects.toBeInstanceOf(UpdateBarrier.Closed)
    await lease.close()
    expect((await controller.run(request.id))?.state).toBe("succeeded")
    expect(switches).toBe(1)
    const next = await barrier.admit()
    await next.close()
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
