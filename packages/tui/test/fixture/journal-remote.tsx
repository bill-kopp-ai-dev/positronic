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
const calls: { path: string; status: number; method: string; operationId?: string }[] = []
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
        const body = init?.method === "POST" ? await response.clone().json().catch(() => undefined) : undefined
        calls.push({ path, status: response.status, method: init?.method ?? "GET",
          operationId: typeof body?.operationId === "string" ? body.operationId : undefined })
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
async function move(destination: "Active" | "Cold" | "Protected" | "Pending Review" | "Archived") {
  const detailReadsBeforeRefresh = calls.filter((call) => call.method === "GET" && call.path.endsWith(`/${noteId}`)).length
  await key("\u001b[15~")
  await JournalFixtures.until(() => calls.filter((call) => call.method === "GET" && call.path.endsWith(`/${noteId}`)).length > detailReadsBeforeRefresh)
  await new Promise<void>((resolve) => setTimeout(resolve, 25))
  await frame()
  await key("m")
  await visible("Move note · choose a destination")
  // Reset at Active, then traverse the same picker the operator uses.
  for (let index = 0; index < 5; index++) await key("k")
  const index = ["Active", "Cold", "Protected", "Pending Review", "Archived"].indexOf(destination)
  for (let step = 0; step < index; step++) await key("j")
  await key("\r")
  await visible(`Destination: ${destination}`)
  const restoring = destination === "Active" && (await frame()).includes("Current: Archived")
  if (destination === "Pending Review") {
    await key("\t")
    await key("\u001b[C")
    await key("\u001b[Z")
  }
  app.mockInput.typeText("Operator category move acceptance")
  await key("\r")
  await visible("Typed confirmation:")
  app.mockInput.typeText(`MOVE ${destination} ${noteId}`)
  const mutationsBefore = calls.filter((call) => call.method === "POST" && !call.path.endsWith("/requests")).length
  await key("\r")
  if (restoring) {
    await visible("Partial result: Restore already committed.")
    app.mockInput.typeText("Confirm lifecycle after restore")
    await key("\r")
    await visible("Typed confirmation:")
    app.mockInput.typeText(`MOVE ${destination} ${noteId}`)
    await key("\r")
  }
  await JournalFixtures.until(
    () => calls.filter((call) => call.method === "POST" && !call.path.endsWith("/requests")).length >= mutationsBefore + (restoring ? 2 : 1),
    "Move did not send the expected confirmed mutation steps",
  )
  const finalStep = restoring ? "SetLifecycle" : destination === "Pending Review" ? "FlagReview" :
    destination === "Protected" ? "SetProtected" : destination === "Archived" ? "Archive" : "SetLifecycle"
  await visible(`move: ${finalStep} committed`)
}
async function remoteDetail() {
  return fetch(`${server}/experimental/positronic/journal/global/notes/${noteId}`, {
    headers: { authorization: "Bearer ptok_valid" },
  }).then((response) => response.json())
}
try {
  await visible("Remote acceptance")
  const page = await fetch(`${server}/experimental/positronic/journal/global/notes`, {
    headers: { authorization: "Bearer ptok_valid" },
  }).then((response) => response.json())
  noteId = page.items[0].noteId
  await visible("Remote authenticated terminal")
  await move("Cold")
  if ((await remoteDetail()).summary.lifecycle !== "cold") throw new Error("Cold destination did not persist")
  await key("2")
  await visible("Remote acceptance")
  await visible("Remote authenticated terminal")
  await move("Archived")
  if (!(await remoteDetail()).summary.archived) throw new Error("Archived destination did not persist")
  await key("5")
  await visible("Remote acceptance")
  await visible("Remote authenticated terminal")
  await move("Active")
  if ((await remoteDetail()).summary.lifecycle !== "active") throw new Error("Active destination after restore did not persist")
  await key("1")
  await visible("Remote acceptance")
  await visible("Remote authenticated terminal")
  await move("Pending Review")
  await move("Protected")
  const before = calls.filter((call) => call.method === "POST").length
  await key("X")
  await visible("Action blocked")
  if (calls.filter((call) => call.method === "POST").length !== before) throw new Error("Protected note mutated")
  await key("]")
  await JournalFixtures.until(() => calls.some((call) => call.path.includes("/history?")))
  const audit = await fetch(`${server}/experimental/positronic/journal/global/notes/${noteId}/history?limit=20`, {
    headers: { authorization: "Bearer ptok_valid" },
  }).then((response) => response.json())
  const auditKinds = audit.items.map((item: { kind: string }) => item.kind)
  for (const kind of ["lifecycle", "archive", "restore", "protection", "review"])
    if (!auditKinds.includes(kind)) throw new Error(`Missing ${kind} event from authorized audit`)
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
      operationIds: calls.filter((call) => call.operationId).length,
      lookups: calls.filter((call) => call.path.includes("/operations?")).length,
      auditKinds,
      revoked: calls.some((call) => call.status === 404),
      calls: calls.length,
    }),
  )
} finally {
  app.renderer.destroy()
}
