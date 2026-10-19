import { expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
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
