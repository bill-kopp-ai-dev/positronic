import { Effect } from "effect"
import { ShellJobReceipt } from "@opencode-ai/core/shell-job-receipt"

const directory = process.argv[2]
const id = process.argv[3]
const mode = process.argv[4]
if (!directory || !id || !mode) throw new Error("usage: shell-job-receipt-worker <directory> <id> <read|conflict>")

const owner = { type: "session" as const, sessionID: "ses_other" }
const seen = await Effect.runPromise(ShellJobReceipt.get(directory, id, 1_000))
if (mode === "read") {
  process.stdout.write(JSON.stringify({ found: seen?.id === id, state: seen?.state, command: "command" in (seen ?? {}) }))
  process.exit(0)
}

const exit = await Effect.runPromise(
  Effect.exit(
    ShellJobReceipt.reserve(directory, {
      id,
      owner,
      location: "/work",
      toolCallID: "call_other",
      command: "echo other",
      now: 2_000,
    }),
  ),
)
process.stdout.write(JSON.stringify({ found: seen?.id === id, conflict: exit._tag === "Failure" }))
