import { expect, test } from "bun:test"
import { mkdir, mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect } from "effect"
import { FileLock } from "../src/file-lock"

test("adapter and upstream writers exclude each other across processes", async () => {
  const root = await mkdtemp(join(tmpdir(), "positronic-lock-interop-"))
  const child = Bun.spawn([process.execPath, join(import.meta.dir, "lock-child.ts"), root], {
    stdout: "pipe",
    stderr: "pipe",
  })
  const reader = child.stdout.getReader()
  try {
    // Child signals only after acquiring the original upstream lock.
    const ready = await reader.read()
    expect(new TextDecoder().decode(ready.value)).toContain("locked")
    const busy = await Effect.runPromise(
      FileLock.withLock(root, "storage.lock", Effect.succeed("acquired"), 1).pipe(Effect.result),
    )
    expect(busy._tag).toBe("Failure")
    if (busy._tag === "Failure") expect(busy.failure.reason).toBe("busy")
    child.kill("SIGKILL")
    await child.exited
    // Recovery uses the same dead-owner record, not another lock path/domain.
    expect(await Effect.runPromise(FileLock.withLock(root, "storage.lock", Effect.succeed("recovered")))).toBe(
      "recovered",
    )
    expect(await Bun.file(join(root, "storage.lock/owner.json")).exists()).toBe(false)
  } finally {
    child.kill()
    await child.exited
    reader.releaseLock()
    await rm(root, { recursive: true, force: true })
  }
})

for (const scenario of [
  "previous boot",
  "recycled pid",
  "live",
  "legacy",
  "foreign host",
  "invalid",
  "partial",
  "malformed identity",
]) {
  test(`owner identity: ${scenario}`, async () => {
    const root = await mkdtemp(join(tmpdir(), "positronic-lock-identity-"))
    try {
      // Read the actual writer's record so the test also checks publication.
      const owner = await Effect.runPromise(
        FileLock.withLock(
          root,
          "storage.lock",
          Effect.promise(async () => {
            return Bun.file(join(root, "storage.lock/owner.json")).json()
          }),
        ),
      )
      expect(owner.boot).toBe((await Bun.file("/proc/sys/kernel/random/boot_id").text()).trim())
      expect(owner.start).toMatch(/^\d+$/)
      if (scenario === "previous boot") owner.boot = crypto.randomUUID()
      if (scenario === "recycled pid") owner.start = String(BigInt(owner.start) + 1n)
      if (scenario === "legacy") {
        delete owner.boot
        delete owner.start
      }
      if (scenario === "foreign host") {
        owner.host += "-other"
        owner.boot = crypto.randomUUID()
      }
      if (scenario === "partial") {
        owner.boot = crypto.randomUUID()
        delete owner.start
      }
      if (scenario === "malformed identity") {
        owner.boot = crypto.randomUUID()
        owner.start = "unknown"
      }
      await mkdir(join(root, "storage.lock"))
      await Bun.write(join(root, "storage.lock/owner.json"), scenario === "invalid" ? "{" : JSON.stringify(owner))
      const result = await Effect.runPromise(
        FileLock.withLock(root, "storage.lock", Effect.succeed("acquired"), 3).pipe(Effect.result),
      )
      expect(result._tag).toBe(["previous boot", "recycled pid"].includes(scenario) ? "Success" : "Failure")
      if (result._tag === "Failure") expect(result.failure.reason).toBe("busy")
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
}
