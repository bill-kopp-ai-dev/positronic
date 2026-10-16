/** @jsxImportSource @opentui/solid */
// Invoked by the host's real HttpApi test. All durable state belongs to its temporary HOME.
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createDefaultOpenTuiKeymap } from "@opentui/keymap/opentui"
import { testRender, useRenderer } from "@opentui/solid"
import { OpencodeKeymapProvider } from "../../src/keymap"
import { JournalWorkspace } from "../../src/feature-plugins/positronic/journal/workspace"
import { Fixtures } from "../feature-plugins/positronic/__fixtures__"
import { JournalFixtures } from "../feature-plugins/positronic/journal-fixtures"

const server = process.env.POSITRONIC_JOURNAL_TEST_SERVER
const policy = process.env.POSITRONIC_JOURNAL_TEST_POLICY
if (!server || !policy || !policy.includes("journal-http-")) throw new Error("Isolated HTTP fixture required")
const calls: { path: string; status: number; method: string }[] = []
let lostReply = false
let noteId = ""
let capture = ""
const app = await testRender(
  () => {
    const keymap = createDefaultOpenTuiKeymap(useRenderer())
    const api = {
      ...Fixtures.api,
      ui: { dialog: { open: false } },
      route: { current: { name: "journal-navigator" }, navigate() {} },
      async request(path: string, init?: RequestInit) {
        const response = await fetch(new URL(path, server), {
          ...init,
          headers: { ...init?.headers, authorization: "Bearer ptok_valid" },
        })
        calls.push({ path, status: response.status, method: init?.method ?? "GET" })
        if (!lostReply && path.endsWith("/lifecycle") && response.ok) {
          lostReply = true
          await response.body?.cancel()
          throw new DOMException("Simulated lost reply after real commit", "TimeoutError")
        }
        return response
      },
    } as unknown as TuiPluginApi
    return (
      <OpencodeKeymapProvider keymap={keymap}>
        <JournalWorkspace api={api} />
      </OpencodeKeymapProvider>
    )
  },
  { width: 120, height: 36 },
)
async function frame() {
  await app.renderOnce()
  capture = app.captureCharFrame()
  return capture
}
async function visible(text: string) {
  for (let attempt = 0; attempt < 200; attempt++) {
    if ((await frame()).includes(text)) return
    await new Promise<void>((resolve) => setTimeout(resolve, 5))
  }
  throw new Error(`Remote TUI did not show ${text}: ${capture}`)
}
async function key(value: string) {
  app.mockInput.pressKey(value)
  await frame()
}
async function act(keyName: string, action: string) {
  await key(keyName)
  await visible(`Confirm ${action}`)
  app.mockInput.typeText("Operator remote validation")
  await key("\r")
  if (["protect", "unprotect", "archive", "restore"].includes(action)) {
    await visible("Typed confirmation")
    app.mockInput.typeText(`${action.toUpperCase()} ${noteId}`)
    await key("\r")
  }
  await visible("Committed")
  // Wait until the response-triggered reload has obtained the fresh detail.
  if (action !== "cool" && action !== "archive" && action !== "restore") await visible("Remote authenticated terminal")
}
try {
  await visible("Remote acceptance")
  const page = await fetch(`${server}/experimental/positronic/journal/global/notes`, {
    headers: { authorization: "Bearer ptok_valid" },
  }).then((response) => response.json())
  noteId = page.items[0].noteId
  await visible("Remote authenticated terminal")
  await act("c", "cool")
  await key("2")
  await visible("Remote acceptance")
  await visible("Remote authenticated terminal")
  await act("p", "protect")
  const before = calls.filter((call) => call.method === "POST").length
  await key("X")
  await visible("Action blocked")
  if (calls.filter((call) => call.method === "POST").length !== before) throw new Error("Protected note mutated")
  await act("r", "flag")
  await act("R", "resolve")
  await act("P", "unprotect")
  await act("X", "archive")
  await key("5")
  await visible("Remote acceptance")
  await visible("Remote authenticated terminal")
  await act("U", "restore")
  // Restore preserves the original cold lifecycle; recover it through Cold.
  await key("2")
  await visible("Remote acceptance")
  await key("]")
  await JournalFixtures.until(() => calls.some((call) => call.path.includes("/history?")))
  await key("s")
  await visible("Observed Memory/shared storage")
  await Bun.write(
    policy,
    JSON.stringify({ trust: "full", rules: [{ permission: "journal_provenance", pattern: "*", action: "deny" }] }),
  )
  await key("\u001b[15~") // F5
  await visible("Storage statistics unavailable")
  await key("s")
  await visible("Journal resource unavailable")
  if ((await frame()).includes("Remote acceptance")) throw new Error("Revoked note remains visible")
  if (
    calls.some((call) => call.method === "PATCH" || call.path.includes("heartbeat") || call.path.includes("compaction"))
  )
    throw new Error("Unexpected write surface")
  console.log(
    JSON.stringify({
      success: true,
      noteId,
      lostReply,
      mutations: calls.filter((call) => call.method === "POST" && !call.path.endsWith("/requests")).length,
      lookups: calls.filter((call) => call.path.includes("/operations?")).length,
      revoked: calls.some((call) => call.status === 404),
      calls: calls.length,
    }),
  )
} finally {
  app.renderer.destroy()
}
