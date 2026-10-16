/** @jsxImportSource @opentui/solid */
// Isolated runtime smoke: observe the actual recovery worker through authenticated HTTP.
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createDefaultOpenTuiKeymap } from "@opentui/keymap/opentui"
import { testRender, useRenderer } from "@opentui/solid"
import { OpencodeKeymapProvider } from "../../src/keymap"
import { JournalWorkspace } from "../../src/feature-plugins/positronic/journal/workspace"
import { Fixtures } from "../feature-plugins/positronic/__fixtures__"

const server = process.env.POSITRONIC_JOURNAL_TEST_SERVER
const target = process.env.POSITRONIC_JOURNAL_TEST_TARGET
const noteId = process.env.POSITRONIC_JOURNAL_TEST_NOTE
const authorization = process.env.POSITRONIC_JOURNAL_TEST_AUTH
if (!server?.startsWith("http://127.0.0.1:") || !target || !noteId || !authorization)
  throw new Error("Isolated authenticated runtime fixture required")
let sawPending = false
let sawSynced = false
let calls = 0
let loadedID = ""
const app = await testRender(
  () => {
    const keymap = createDefaultOpenTuiKeymap(useRenderer())
    const api = {
      ...Fixtures.api,
      ui: { dialog: { open: false } },
      route: { current: { name: "journal-navigator", params: { projectKey: target } }, navigate() {} },
      async request(path: string, init?: RequestInit) {
        if (init?.method && init.method !== "GET") throw new Error("Read-only smoke required")
        calls++
        const response = await fetch(new URL(path, server), { ...init, headers: { authorization } })
        if (path.includes("/notes/") && !path.includes("?") && response.ok) {
          const detail = await response.clone().json()
          loadedID = detail.summary.noteId
          if (loadedID === noteId) {
            sawPending ||= detail.syncStatus === "pending"
            sawSynced ||= detail.syncStatus === "synced"
          }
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

async function wait(check: (frame: string) => boolean) {
  const deadline = Date.now() + 75_000
  while (Date.now() < deadline) {
    await app.renderOnce()
    if (check(app.captureCharFrame())) return
    await Bun.sleep(25)
  }
  throw new Error(
    `Runtime publication did not update the open Navigator: ${JSON.stringify({ sawPending, sawSynced, calls, loadedID })}`,
  )
}
try {
  await wait(() => !!loadedID)
  for (let step = 0; loadedID !== noteId && step < 3; step++) {
    const before = loadedID
    app.mockInput.pressKey("\u001b[B")
    await wait(() => loadedID !== before)
  }
  await wait((frame) => sawPending && frame.includes("Sync: pending"))
  await wait((frame) => sawSynced && !frame.includes("Sync: pending") && !frame.includes("Memory pending"))
  console.log(JSON.stringify({ success: true, sawPending, sawSynced, manualRefresh: false, calls }))
} finally {
  app.renderer.destroy()
}
