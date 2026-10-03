import { describe, expect, test } from "bun:test"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect } from "effect"
import { HeartbeatStore } from "../src/store"
import { definition } from "../src/paths"

function fixture() {
  const home = mkdtempSync(join(tmpdir(), "positronic-heartbeat-"))
  let now = 1_700_000_000_000
  const store = new HeartbeatStore({ home, now: () => now })
  const run = <A, E>(effect: Effect.Effect<A, E>) => Effect.runPromise(effect)
  const set = () => run(store.set({ sessionID: "ses_123", directory: "/tmp/project", everyMs: 60_000, prompt: "Check CI\nReport changes" }))
  return { home, store, run, set, get now() { return now }, advance(ms: number) { now += ms }, cleanup() { rmSync(home, { recursive: true, force: true }) } }
}

describe("heartbeat store", () => {
  test("persists one Markdown definition and reanchors resume", async () => {
    const f = fixture()
    try {
      const first = await f.set()
      expect(first.nextRunAt).toBe(f.now + 60_000)
      expect(readFileSync(definition(f.home, "ses_123"), "utf8")).toContain("Check CI\nReport changes")
      f.advance(60_000)
      expect((await f.run(f.store.due(f.now))).map((item) => item.sessionID)).toEqual(["ses_123"])
      const paused = await f.run(f.store.pause("ses_123"))
      expect(paused.nextRunAt).toBeNull()
      f.advance(300_000)
      const resumed = await f.run(f.store.resume("ses_123"))
      expect(resumed.nextRunAt).toBe(f.now + 60_000)
      expect(resumed.heartbeat.revision).toBe(3)
    } finally { f.cleanup() }
  })

  test("claims a coalesced window once and preserves history after clear", async () => {
    const f = fixture()
    try {
      await f.set()
      f.advance(5 * 60_000)
      const [run, duplicate] = await Promise.all([
        f.run(f.store.claimDue("ses_123", f.now)), f.run(f.store.claimDue("ses_123", f.now)),
      ])
      expect([run, duplicate].filter(Boolean)).toHaveLength(1)
      const claimed = run ?? duplicate!
      expect(claimed.scheduledFor).toBe(f.now - 4 * 60_000)
      expect(await f.run(f.store.markEntered(claimed.id))).toBeTrue()
      expect((await f.run(f.store.completeRun(claimed.id, "succeeded"))).status).toBe("succeeded")
      expect(await f.run(f.store.clear("ses_123"))).toBeTrue()
      expect(await f.run(f.store.get("ses_123"))).toBeUndefined()
      expect((await f.run(f.store.history({ sessionID: "ses_123" }))).map((item) => item.status)).toEqual(["succeeded"])
    } finally { f.cleanup() }
  })

  test("refund does not overwrite a newer revision", async () => {
    const f = fixture()
    try {
      await f.set()
      f.advance(60_000)
      const run = (await f.run(f.store.claimDue("ses_123", f.now)))!
      const updated = await f.set()
      await f.run(f.store.refundClaim(run.id))
      expect((await f.run(f.store.get("ses_123")))?.nextRunAt).toBe(updated.nextRunAt)
      expect((await f.run(f.store.history({ sessionID: "ses_123" })))[0]?.status).toBe("skipped")
    } finally { f.cleanup() }
  })

  test("invalid target pauses its due definition once without changing a newer revision", async () => {
    const f = fixture()
    try {
      const first = await f.set()
      f.advance(60_000)
      const newer = await f.set()
      await f.run(f.store.skipAndPauseDue("ses_123", f.now + 60_000, "invalid-session", first.heartbeat.revision))
      expect((await f.run(f.store.get("ses_123")))?.heartbeat.enabled).toBeTrue()
      f.advance(60_000)
      await f.run(f.store.skipAndPauseDue("ses_123", f.now, "invalid-session", newer.heartbeat.revision))
      expect((await f.run(f.store.get("ses_123")))?.heartbeat.enabled).toBeFalse()
      expect((await f.run(f.store.history({ sessionID: "ses_123" }))).map((run) => run.detail)).toEqual(["invalid-session"])
    } finally { f.cleanup() }
  })

  test("recovers reserved without reinjection and running as interrupted", async () => {
    const f = fixture()
    try {
      await f.set()
      f.advance(60_000)
      const reserved = (await f.run(f.store.claimDue("ses_123", f.now)))!
      await f.run(f.store.recover(f.now))
      expect((await f.run(f.store.history({ sessionID: "ses_123" })))[0]?.status).toBe("skipped")
      expect((await f.run(f.store.get("ses_123")))?.nextRunAt).toBe(reserved.scheduledFor)
      const running = (await f.run(f.store.claimDue("ses_123", f.now)))!
      await f.run(f.store.markEntered(running.id))
      await f.run(f.store.recover(f.now))
      const history = await f.run(f.store.history({ sessionID: "ses_123" }))
      expect(history[0]?.status).toBe("failed")
      expect(history[0]?.detail).toBe("interrupted")
    } finally { f.cleanup() }
  })

  test("prunes finalized runs older than 30 days", async () => {
    const f = fixture()
    try {
      await f.set()
      f.advance(60_000)
      const old = (await f.run(f.store.claimDue("ses_123", f.now)))!
      await f.run(f.store.markEntered(old.id))
      await f.run(f.store.completeRun(old.id, "succeeded"))
      f.advance(31 * 24 * 60 * 60 * 1000)
      const next = (await f.run(f.store.claimDue("ses_123", f.now)))!
      await f.run(f.store.markEntered(next.id))
      await f.run(f.store.completeRun(next.id, "succeeded"))
      expect((await f.run(f.store.history({ sessionID: "ses_123" }))).map((run) => run.id)).toEqual([next.id])
    } finally { f.cleanup() }
  })

  test("reports a corrupt definition and recovers after it is repaired", async () => {
    const f = fixture()
    try {
      const original = await f.set()
      const file = definition(f.home, "ses_123")
      writeFileSync(file, readFileSync(file, "utf8").replace("every_ms: 60000", "every_ms: \"bad\""))
      await expect(f.run(f.store.get("ses_123"))).rejects.toMatchObject({ reason: "corrupt-definition" })
      await f.run(f.store.recover(f.now))
      await expect(f.run(f.store.get("ses_123"))).rejects.toMatchObject({ reason: "corrupt-definition" })
      writeFileSync(file, readFileSync(file, "utf8").replace("every_ms: \"bad\"", "every_ms: 60000"))
      expect((await f.run(f.store.get("ses_123")))?.heartbeat.id).toBe(original.heartbeat.id)
    } finally { f.cleanup() }
  })

  test("rejects invalid prompt, interval and path traversal", async () => {
    const f = fixture()
    try {
      await expect(f.run(f.store.set({ sessionID: "../oops", directory: "/tmp", everyMs: 60_000, prompt: "x" }))).rejects.toMatchObject({ reason: "invalid-input" })
      await expect(f.run(f.store.set({ sessionID: "ses_123", directory: "/tmp", everyMs: 59_000, prompt: "x" }))).rejects.toMatchObject({ reason: "invalid-input" })
      await expect(f.run(f.store.set({ sessionID: "ses_123", directory: "/tmp", everyMs: 60_000, prompt: " " }))).rejects.toMatchObject({ reason: "invalid-input" })
    } finally { f.cleanup() }
  })
})
