import { expect, test } from "bun:test"
import { generateKeyPairSync } from "node:crypto"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { UpdateController } from "../src/update-controller"
import { UpdateLedger } from "../src/update-ledger"
import { UpdateBarrier } from "../src/update-barrier"
import { UpdateHostBarrier } from "../src/update-host-barrier"
import { DeploymentAuthorization } from "../src/deployment-authorization"

const digest = (value: string) => `sha256:${value.repeat(64)}`
const request = {
  id: "request",
  sessionID: "session",
  target: "agent" as const,
  candidate: { imageId: digest("a"), buildRecord: digest("b"), version: "candidate" },
  previous: { release: digest("c"), config: digest("d") },
}

test("manual recovery keeps exclusion until the previous release is verified and never repeats restoration", async () => {
  const directory = await mkdtemp(join(tmpdir(), "update-manual-recovery-"))
  try {
    const store = new UpdateLedger.Store(directory)
    const barrier = new UpdateBarrier.Barrier(directory)
    await store.submit(request)
    const activeLease = await barrier.admit()
    await barrier.install(request.id)
    await store.transition(request.id, "awaiting-barrier", "admitted")
    await store.transition(request.id, "admitted", "releasing")
    await store.transition(request.id, "releasing", "needs-manual-recovery")
    let healthy = false
    let restores = 0
    const driver = UpdateHostBarrier.bind(directory, {
      preflight: async () => true,
      switchRelease: async () => { throw new Error("unexpected switch") },
      restore: async () => { restores++; healthy = true },
      observe: async () => "previous" as const,
      healthy: async () => healthy,
    })
    const controller = new UpdateController.Controller(directory, driver)
    await expect(controller.reconcileManual(request.id, async () => {})).rejects.toThrow("active leases")
    await expect(controller.restoreManual(request.id, async () => {})).rejects.toThrow("active leases")
    await activeLease.close()
    await expect(controller.reconcileManual(request.id, async () => {})).rejects.toThrow("not healthy")
    await expect(controller.restoreManual(request.id, async () => { throw new Error("invalid snapshot") })).rejects.toThrow("invalid snapshot")
    const lease = await barrier.drained(request.id)
    expect(lease).toBe(true)
    await controller.restoreManual(request.id, async () => {})
    await expect(controller.restoreManual(request.id, async () => {})).rejects.toThrow("restore intent already recorded")
    await expect(controller.reconcileManual(request.id, async () => { throw new Error("configuration drift") })).rejects.toThrow("configuration drift")
    expect(await barrier.isClosed()).toBe(true)
    expect((await store.active())?.state).toBe("needs-manual-recovery")
    expect((await controller.reconcileManual(request.id, async () => {})).state).toBe("rolled-back")
    expect(await barrier.isClosed()).toBe(false)
    expect(restores).toBe(1)
    expect((await store.intents(request.id)).map((intent) => intent.effect)).toEqual(["manual-restore", "manual-reconcile"])
    expect(await store.active()).toBeUndefined()
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test("an uncertain restore intent is not replayed by manual recovery", async () => {
  const directory = await mkdtemp(join(tmpdir(), "update-manual-uncertain-"))
  try {
    const store = new UpdateLedger.Store(directory)
    const barrier = new UpdateBarrier.Barrier(directory)
    await store.submit(request)
    await barrier.install(request.id)
    await store.transition(request.id, "awaiting-barrier", "admitted")
    await store.transition(request.id, "admitted", "releasing")
    await store.intent(request.id, "restore")
    await store.transition(request.id, "releasing", "needs-manual-recovery")
    const controller = new UpdateController.Controller(directory, UpdateHostBarrier.bind(directory, {
      preflight: async () => true, switchRelease: async () => {}, restore: async () => { throw new Error("unexpected restore") },
      observe: async () => "previous", healthy: async () => true,
    }))
    await expect(controller.restoreManual(request.id, async () => {})).rejects.toThrow("restore intent already recorded")
    expect(await barrier.isClosed()).toBe(true)
    expect((await controller.reconcileManual(request.id, async () => {})).state).toBe("rolled-back")
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test("manual reconciliation resumes finalization after barrier release fails", async () => {
  const directory = await mkdtemp(join(tmpdir(), "update-manual-finalize-"))
  try {
    const store = new UpdateLedger.Store(directory)
    const barrier = new UpdateBarrier.Barrier(directory)
    await store.submit(request)
    await barrier.install(request.id)
    await store.transition(request.id, "awaiting-barrier", "admitted")
    await store.transition(request.id, "admitted", "releasing")
    await store.transition(request.id, "releasing", "needs-manual-recovery")
    const host = UpdateHostBarrier.bind(directory, {
      preflight: async () => true, switchRelease: async () => {}, restore: async () => {},
      observe: async () => "previous", healthy: async () => true,
    })
    const failing = new UpdateController.Controller(directory, { ...host, releaseBarrier: async () => { throw new Error("release failed") } })
    await expect(failing.reconcileManual(request.id, async () => {})).rejects.toThrow("release failed")
    expect((await store.active())?.state).toBe("finalizing-rollback")
    expect(await barrier.isClosed()).toBe(true)
    expect((await new UpdateController.Controller(directory, host).run(request.id))?.state).toBe("rolled-back")
    expect(await barrier.isClosed()).toBe(false)
    expect((await store.intents(request.id)).map((intent) => intent.effect)).toEqual(["manual-reconcile"])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test("manual recovery rejects a different deployment authorization key", async () => {
  const directory = await mkdtemp(join(tmpdir(), "update-manual-authorization-"))
  try {
    const key = generateKeyPairSync("ed25519")
    const store = new UpdateLedger.Store(directory)
    const barrier = new UpdateBarrier.Barrier(directory)
    await store.submitAuthorized(DeploymentAuthorization.issue(key.privateKey, "submit", request, {
      sessionID: request.sessionID, requestId: request.id, target: request.target,
    }), key.publicKey)
    await barrier.install(request.id)
    await store.transition(request.id, "awaiting-barrier", "admitted")
    await store.transition(request.id, "admitted", "releasing")
    await store.transition(request.id, "releasing", "needs-manual-recovery")
    const driver = UpdateHostBarrier.bind(directory, {
      preflight: async () => true, switchRelease: async () => {}, restore: async () => { throw new Error("unexpected restore") },
      observe: async () => "previous", healthy: async () => true,
    })
    const controller = new UpdateController.Controller(directory, driver, generateKeyPairSync("ed25519").publicKey)
    await expect(controller.restoreManual(request.id, async () => {})).rejects.toThrow()
    await expect(controller.reconcileManual(request.id, async () => {})).rejects.toThrow()
    expect(await barrier.isClosed()).toBe(true)
    expect(await store.intents(request.id)).toEqual([])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test("a failed preflight cancels safely even after an interrupted barrier installation", async () => {
  const directory = await mkdtemp(join(tmpdir(), "update-preflight-interrupted-"))
  try {
    const store = new UpdateLedger.Store(directory)
    const barrier = new UpdateBarrier.Barrier(directory)
    await store.submit(request)
    await barrier.install(request.id)
    const controller = new UpdateController.Controller(directory, UpdateHostBarrier.bind(directory, {
      preflight: async () => { throw new Error("effective configuration changed") },
      switchRelease: async () => { throw new Error("unexpected switch") },
      observe: async () => { throw new Error("unexpected observation") },
      healthy: async () => { throw new Error("unexpected health check") },
      restore: async () => { throw new Error("unexpected restore") },
    }))
    expect((await controller.run(request.id))?.state).toBe("cancelled")
    expect(await barrier.isClosed()).toBe(false)
    expect(await store.intents(request.id)).toEqual([])
    expect(await store.active()).toBeUndefined()
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test("controller failpoints cover transition and intent boundaries without replaying effects", async () => {
  const boundaries = [
    "after-transition-admitted", "after-transition-releasing", "after-transition-drained",
    "after-intent-switch", "after-transition-switching", "after-intent-restore",
    "after-transition-rolling-back", "before-transition-rolled-back",
    "before-preflight", "after-preflight", "before-transition-admitted", "before-transition-releasing",
    "before-transition-drained", "before-intent-switch", "before-transition-verifying",
    "before-intent-restore", "before-transition-rolling-back",
    "before-transition-finalizing-rollback",
  ]
  for (const boundary of boundaries) {
    const directory = await mkdtemp(join(tmpdir(), "update-controller-failpoint-"))
    const prior = process.env.POSITRONIC_UPDATE_FAILPOINT
    const priorRequest = process.env.POSITRONIC_UPDATE_FAILPOINT_REQUEST
    const priorNodeEnv = process.env.NODE_ENV
    try {
      const store = new UpdateLedger.Store(directory)
      const current = { ...request, id: `req-${boundary.replaceAll("_", "-")}` }
      await store.submit(current)
      let release = "previous"
      let switches = 0
      let restores = 0
      const driver: UpdateController.Driver = {
        preflight: async () => true, installBarrier: async () => true, requesterReleased: async () => true,
        drain: async () => true,
        switchRelease: async () => { switches++; release = "candidate" },
        observe: async () => release as "candidate" | "previous",
        healthy: async (_request, target) => target === "previous",
        restore: async () => { restores++; release = "previous" },
        releaseBarrier: async () => {},
      }
      process.env.POSITRONIC_UPDATE_FAILPOINT = boundary
      process.env.POSITRONIC_UPDATE_FAILPOINT_REQUEST = current.id
      process.env.NODE_ENV = "test"
      const controller = new UpdateController.Controller(directory, driver)
      await expect(controller.run(current.id)).rejects.toMatchObject({ boundary })
      process.env.POSITRONIC_UPDATE_FAILPOINT = ""
      process.env.POSITRONIC_UPDATE_FAILPOINT_REQUEST = ""
      await controller.run(current.id)
      expect(await store.status(current.id)).toBeDefined()
      expect(switches).toBeLessThanOrEqual(1)
      expect(restores).toBeLessThanOrEqual(1)
      expect((await store.intents(current.id)).filter((intent) => intent.effect === "switch")).toHaveLength(1)
    } finally {
      if (prior === undefined) delete process.env.POSITRONIC_UPDATE_FAILPOINT
      else process.env.POSITRONIC_UPDATE_FAILPOINT = prior
      if (priorRequest === undefined) delete process.env.POSITRONIC_UPDATE_FAILPOINT_REQUEST
      else process.env.POSITRONIC_UPDATE_FAILPOINT_REQUEST = priorRequest
      if (priorNodeEnv === undefined) delete process.env.NODE_ENV
      else process.env.NODE_ENV = priorNodeEnv
      await rm(directory, { recursive: true, force: true })
    }
  }
})

test("controller drains, switches and releases the barrier; lost response reconciles", async () => {
  const directory = await mkdtemp(join(tmpdir(), "update-controller-"))
  try {
    const store = new UpdateLedger.Store(directory)
    await store.submit(request)
    const release = join(directory, "release")
    await writeFile(release, "previous")
    const calls: string[] = []
    const driver: UpdateController.Driver = {
      requesterReleased: async () => true,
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
      requesterReleased: async () => true,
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
      requesterReleased: async () => true,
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
      requesterReleased: async () => true,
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
      requesterReleased: async () => true,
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
      requesterReleased: async () => true,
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

test("requesting session must stop before controller drains or switches", async () => {
  const directory = await mkdtemp(join(tmpdir(), "update-controller-requester-"))
  try {
    const store = new UpdateLedger.Store(directory)
    await store.submit(request)
    const barrier = new UpdateBarrier.Barrier(join(directory, "barrier"))
    const lease = await barrier.admit()
    const calls: string[] = []
    const driver: UpdateController.Driver = {
      preflight: async () => true,
      installBarrier: async (input) => { await barrier.install(input.id); return true },
      requesterReleased: (input) => barrier.requesterReleased(input.id),
      drain: async (input) => { calls.push("drain"); return barrier.drained(input.id) },
      switchRelease: async () => { calls.push("switch") },
      observe: async () => "candidate", healthy: async () => true,
      restore: async () => { throw new Error("unexpected restore") },
      releaseBarrier: (input) => barrier.release(input.id),
    }
    const controller = new UpdateController.Controller(directory, driver)
    expect((await controller.run(request.id))?.state).toBe("admitted")
    expect(calls).toEqual([])
    await expect(barrier.admit()).rejects.toBeInstanceOf(UpdateBarrier.Closed)
    await lease.close()
    expect((await controller.run(request.id))?.state).toBe("succeeded")
    expect(calls).toEqual(["drain", "drain", "switch"])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test("host barrier binding waits for a separate process to stop before switching", async () => {
  const directory = await mkdtemp(join(tmpdir(), "update-host-barrier-"))
  const barrierDirectory = join(directory, "barrier")
  const script = `import { UpdateBarrier } from ${JSON.stringify(join(import.meta.dir, "../src/update-barrier.ts"))};
    await new UpdateBarrier.Barrier(process.argv[1]).admit(); console.log('ready'); setInterval(() => {}, 1000);`
  const child = Bun.spawn([process.execPath, "-e", script, barrierDirectory], { stdout: "pipe", stderr: "pipe" })
  try {
    expect(new TextDecoder().decode((await child.stdout.getReader().read()).value)).toContain("ready")
    const store = new UpdateLedger.Store(directory)
    await store.submit(request)
    let switches = 0
    const driver = UpdateHostBarrier.bind(barrierDirectory, {
      preflight: async () => true,
      switchRelease: async () => { switches++ },
      observe: async () => "candidate", healthy: async () => true,
      restore: async () => { throw new Error("unexpected restore") },
    })
    expect((await new UpdateController.Controller(directory, driver).run(request.id))?.state).toBe("admitted")
    expect(switches).toBe(0)
    child.kill()
    await child.exited
    expect((await new UpdateController.Controller(directory, driver).run(request.id))?.state).toBe("succeeded")
    expect(switches).toBe(1)
  } finally {
    child.kill()
    await child.exited
    await rm(directory, { recursive: true, force: true })
  }
})

test("ambiguous verification and interrupted intent recording never trigger an effect", async () => {
  const directory = await mkdtemp(join(tmpdir(), "update-controller-intent-"))
  try {
    const store = new UpdateLedger.Store(directory)
    await store.submit(request)
    await store.transition(request.id, "awaiting-barrier", "admitted")
    await store.transition(request.id, "admitted", "releasing")
    await store.transition(request.id, "releasing", "drained")
    await store.intent(request.id, "switch")
    const calls: string[] = []
    const driver: UpdateController.Driver = {
      requesterReleased: async () => true,
      preflight: async () => true, installBarrier: async () => true, drain: async () => true,
      switchRelease: async () => { calls.push("switch") }, observe: async () => "unknown", healthy: async () => false,
      restore: async () => { calls.push("restore") }, releaseBarrier: async () => { calls.push("release") },
    }
    expect((await new UpdateController.Controller(directory, driver).run(request.id))?.state).toBe("needs-manual-recovery")
    expect(calls).toEqual([])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
  const verifyDirectory = await mkdtemp(join(tmpdir(), "update-controller-observe-"))
  try {
    const store = new UpdateLedger.Store(verifyDirectory)
    await store.submit(request)
    await store.transition(request.id, "awaiting-barrier", "admitted")
    await store.transition(request.id, "admitted", "releasing")
    await store.transition(request.id, "releasing", "drained")
    await store.transition(request.id, "drained", "switching")
    await store.transition(request.id, "switching", "verifying")
    const driver: UpdateController.Driver = {
      requesterReleased: async () => true,
      preflight: async () => true, installBarrier: async () => true, drain: async () => true,
      switchRelease: async () => { throw new Error("unexpected switch") }, observe: async () => "unknown", healthy: async () => false,
      restore: async () => { throw new Error("unexpected restore") }, releaseBarrier: async () => { throw new Error("unexpected release") },
    }
    expect((await new UpdateController.Controller(verifyDirectory, driver).run(request.id))?.state).toBe("needs-manual-recovery")
  } finally {
    await rm(verifyDirectory, { recursive: true, force: true })
  }
})

test("interrupted restore intent and corrupt intent log do not repeat effects", async () => {
  for (const corrupt of [false, true]) {
    const directory = await mkdtemp(join(tmpdir(), "update-controller-restore-intent-"))
    try {
      const store = new UpdateLedger.Store(directory)
      await store.submit(request)
      await store.transition(request.id, "awaiting-barrier", "admitted")
      await store.transition(request.id, "admitted", "releasing")
      await store.transition(request.id, "releasing", "drained")
      await store.transition(request.id, "drained", "switching")
      await store.transition(request.id, "switching", "verifying")
      await store.intent(request.id, "restore")
      if (corrupt) await writeFile(join(directory, "intents.jsonl"), "{broken\n")
      const calls: string[] = []
      const driver: UpdateController.Driver = {
      requesterReleased: async () => true,
        preflight: async () => true, installBarrier: async () => true, drain: async () => true,
        switchRelease: async () => { calls.push("switch") }, observe: async () => "candidate", healthy: async () => false,
        restore: async () => { calls.push("restore") }, releaseBarrier: async () => { calls.push("release") },
      }
      const run = new UpdateController.Controller(directory, driver).run(request.id)
      if (corrupt) await expect(run).rejects.toThrow()
      if (!corrupt) expect((await run)?.state).toBe("needs-manual-recovery")
      expect(calls).toEqual([])
      expect((await store.active())?.state).toBe(corrupt ? "verifying" : "needs-manual-recovery")
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  }
})

test("controller validates the persisted authorization before host effects", async () => {
  const directory = await mkdtemp(join(tmpdir(), "update-controller-authorization-"))
  try {
    const key = generateKeyPairSync("ed25519")
    const otherKey = generateKeyPairSync("ed25519")
    const store = new UpdateLedger.Store(directory)
    await store.submitAuthorized(DeploymentAuthorization.issue(key.privateKey, "submit", request, {
      sessionID: request.sessionID, requestId: request.id, target: request.target,
    }), key.publicKey)
    const calls: string[] = []
    const driver: UpdateController.Driver = {
      requesterReleased: async () => true,
      preflight: async () => { calls.push("preflight"); return false },
      installBarrier: async () => true, drain: async () => true, switchRelease: async () => {},
      observe: async () => "previous", healthy: async () => true, restore: async () => {}, releaseBarrier: async () => {},
    }
    await expect(new UpdateController.Controller(directory, driver).run(request.id)).rejects.toThrow("authorization key required")
    await expect(new UpdateController.Controller(directory, driver, otherKey.publicKey).run(request.id)).rejects.toThrow()
    expect(calls).toEqual([])
    expect((await new UpdateController.Controller(directory, driver, key.publicKey).run(request.id))?.state).toBe("cancelled")
    expect(calls).toEqual(["preflight"])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
