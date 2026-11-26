import { describe, expect } from "bun:test"
import fs from "fs/promises"
import path from "path"
import { Effect } from "effect"
import { ShellJobReceipt } from "@opencode-ai/core/shell-job-receipt"
import { ToolOutputStore } from "@opencode-ai/core/tool-output-store"
import { it } from "./lib/effect"

const owner = { type: "session" as const, sessionID: "ses_shell" }
const reserveInput = (directory: string, now = 1_000) => ({
  id: "job_shell",
  owner,
  location: directory,
  toolCallID: "call_shell",
  command: "echo secret-command",
  now,
})

describe("ShellJobReceipt", () => {
  it.live("keeps an identical reserve and rejects a different owner or command", () =>
    Effect.gen(function* () {
      const directory = yield* Effect.promise(() => fs.mkdtemp("/tmp/shell-job-receipt-"))
      const first = yield* ShellJobReceipt.reserve(directory, reserveInput(directory))
      const again = yield* ShellJobReceipt.reserve(directory, reserveInput(directory, 5_000))
      expect(again).toEqual(first)
      expect(JSON.stringify(again)).not.toContain("secret-command")
      expect(yield* ShellJobReceipt.readCommand(directory, first.id)).toBe("echo secret-command")

      const conflict = yield* Effect.exit(
        ShellJobReceipt.reserve(directory, { ...reserveInput(directory), command: "echo other" }),
      )
      expect(conflict._tag).toBe("Failure")
      const otherOwner = yield* Effect.exit(
        ShellJobReceipt.reserve(directory, {
          ...reserveInput(directory),
          owner: { type: "session", sessionID: "ses_other" },
        }),
      )
      expect(otherOwner._tag).toBe("Failure")
      yield* Effect.promise(() => fs.rm(directory, { recursive: true, force: true }))
    }),
  )

  it.live("moves only through monotonic states and reopens the same ID", () =>
    Effect.gen(function* () {
      const directory = yield* Effect.promise(() => fs.mkdtemp("/tmp/shell-job-receipt-"))
      yield* ShellJobReceipt.reserve(directory, reserveInput(directory))
      const running = yield* ShellJobReceipt.transition(directory, "job_shell", "running", 2_000)
      expect(running.startedAt).toBe(2_000)
      const illegal = yield* Effect.exit(ShellJobReceipt.transition(directory, "job_shell", "reserved", 3_000))
      expect(illegal._tag).toBe("Failure")
      const done = yield* ShellJobReceipt.transition(directory, "job_shell", "completed", 4_000)
      expect(done.completedAt).toBe(4_000)

      const reopened = yield* ShellJobReceipt.get(directory, "job_shell", 4_000)
      expect(reopened?.state).toBe("completed")
      yield* Effect.promise(() => fs.rm(directory, { recursive: true, force: true }))
    }),
  )

  it.live("stores capped output apart from the interface receipt", () =>
    Effect.gen(function* () {
      const directory = yield* Effect.promise(() => fs.mkdtemp("/tmp/shell-job-receipt-"))
      yield* ShellJobReceipt.reserve(directory, reserveInput(directory))
      const extra = new Uint8Array(ToolOutputStore.MAX_STORED_BYTES + 8)
      extra.fill(97)
      const stored = yield* ShellJobReceipt.appendOutput(directory, "job_shell", extra)
      expect(stored).toBe(ToolOutputStore.MAX_STORED_BYTES)
      const output = yield* ShellJobReceipt.readOutput(directory, "job_shell")
      expect(output.length).toBe(ToolOutputStore.MAX_STORED_BYTES)
      const receipt = yield* Effect.promise(() => fs.readFile(path.join(directory, "job_shell.json"), "utf8"))
      expect(receipt).not.toContain("aaa")
      yield* Effect.promise(() => fs.rm(directory, { recursive: true, force: true }))
    }),
  )

  it.live("hides a terminal job from listings before it disappears by ID", () =>
    Effect.gen(function* () {
      const directory = yield* Effect.promise(() => fs.mkdtemp("/tmp/shell-job-receipt-"))
      yield* ShellJobReceipt.reserve(directory, reserveInput(directory))
      yield* ShellJobReceipt.transition(directory, "job_shell", "running", 2_000)
      yield* ShellJobReceipt.transition(directory, "job_shell", "cancelled", 3_000)
      const listed = yield* ShellJobReceipt.list(directory, 3_000 + ShellJobReceipt.LIST_RETENTION_MS + 1)
      expect(listed).toEqual([])
      expect((yield* ShellJobReceipt.get(directory, "job_shell", 3_000 + ShellJobReceipt.LIST_RETENTION_MS + 1))?.state).toBe(
        "cancelled",
      )
      expect(yield* ShellJobReceipt.get(directory, "job_shell", 3_000 + ShellJobReceipt.ID_RETENTION_MS + 1)).toBe(
        undefined,
      )
      const delivered = path.join(directory, "delivered-session-message")
      yield* Effect.promise(() => fs.writeFile(delivered, "kept"))
      yield* ShellJobReceipt.remove(directory, "job_shell")
      expect(yield* Effect.promise(() => fs.readFile(delivered, "utf8"))).toBe("kept")
      yield* Effect.promise(() => fs.rm(directory, { recursive: true, force: true }))
    }),
  )

  it.live("is visible to a second process, which cannot reserve a different intent", () =>
    Effect.gen(function* () {
      const directory = yield* Effect.promise(() => fs.mkdtemp("/tmp/shell-job-receipt-"))
      yield* ShellJobReceipt.reserve(directory, reserveInput(directory))
      const worker = new URL("./fixture/shell-job-receipt-worker.ts", import.meta.url).pathname
      const once = Bun.spawn([process.execPath, worker, directory, "job_shell", "read"], { stdout: "pipe", stderr: "pipe" })
      expect(yield* Effect.promise(() => once.exited)).toBe(0)
      expect(JSON.parse(yield* Effect.promise(() => new Response(once.stdout).text()))).toEqual({
        found: true,
        state: "reserved",
        command: false,
      })
      const conflict = Bun.spawn([process.execPath, worker, directory, "job_shell", "conflict"], {
        stdout: "pipe",
        stderr: "pipe",
      })
      expect(yield* Effect.promise(() => conflict.exited)).toBe(0)
      expect(JSON.parse(yield* Effect.promise(() => new Response(conflict.stdout).text()))).toMatchObject({
        found: true,
        conflict: true,
      })
      yield* Effect.promise(() => fs.rm(directory, { recursive: true, force: true }))
    }),
  )

  it.live("skips a receipt whose command file or json is incomplete", () =>
    Effect.gen(function* () {
      const directory = yield* Effect.promise(() => fs.mkdtemp("/tmp/shell-job-receipt-"))
      yield* Effect.promise(() => fs.writeFile(path.join(directory, "torn.json"), "{"))
      yield* Effect.promise(() => fs.writeFile(path.join(directory, "missing.json"), "{}"))
      expect(yield* ShellJobReceipt.get(directory, "torn", Date.now())).toBeUndefined()
      expect(yield* ShellJobReceipt.list(directory, Date.now())).toEqual([])
      yield* Effect.promise(() => fs.rm(directory, { recursive: true, force: true }))
    }),
  )
})
