/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import { JournalFixtures } from "./journal-fixtures"
import { JournalHarness } from "./journal-harness"

function request(path: string, init?: RequestInit) {
  if (path.endsWith("/storage")) return Promise.resolve(Response.json(JournalFixtures.stats()))
  if (path.endsWith("aging-candidates"))
    return Promise.resolve(
      Response.json({
        items: [
          { noteId: "note-0", documentRevision: "a".repeat(64), lifecycle: "cold", protected: false, reason: "cold" },
        ],
        protectedSpared: [],
        policyVersion: "aging-diagnostic-v1",
      }),
    )
  if (path.includes("/history?")) return Promise.resolve(Response.json(JournalFixtures.history()))
  if (path.endsWith("/requests"))
    return Promise.resolve(Response.json({ requestId: "signed-handle", expiresAt: Date.now() + 100_000 }))
  if (init?.method === "POST") return Promise.resolve(Response.json(JournalFixtures.mutation()))
  return Promise.resolve(Response.json(path.includes("?") ? JournalFixtures.page() : JournalFixtures.managedDetail()))
}

test.each([
  { width: 60, height: 20 },
  { width: 80, height: 24 },
  { width: 100, height: 24 },
  { width: 120, height: 36 },
  { width: 140, height: 60 },
])("maintenance terminal snapshots at $width x $height", async (size) => {
  const view = await JournalHarness.mount({ ...size, request })
  try {
    await JournalFixtures.until(() => view.calls.length === 2)
    expect(await view.frame()).toMatchSnapshot("list")
    await view.key("]")
    await JournalFixtures.until(() => view.calls.some((call) => call.path.includes("/history?")))
    expect(await view.frame()).toMatchSnapshot("lifecycle")
    await view.key("s")
    await JournalFixtures.until(() => view.calls.some((call) => call.path.endsWith("/storage")))
    expect(await view.frame()).toMatchSnapshot("health")
    await view.key("s")
    const dialog = await view.key("p")
    expect(dialog).toContain("Confirm protect")
    expect(dialog).toContain("Reason (required)")
    expect(dialog).toMatchSnapshot("confirmation")
    view.app.mockInput.typeText("pPrcaXU1234")
    expect(await view.frame()).toContain("pPrcaXU1234")
    expect(view.calls.some((call) => call.method === "POST")).toBe(false)
    await view.key("\r")
    const identity = await view.frame()
    expect(identity).toContain("Typed confirmation")
    expect(identity).toMatchSnapshot("typed identity")
    await view.key("\u001b")
    expect(view.calls.some((call) => call.method === "POST")).toBe(false)
  } finally {
    view.app.renderer.destroy()
  }
})

test("dialog captures typed action shortcuts and commits only the confirmed action; review fields use Tab and arrows", async () => {
  const writes: { path: string; input: Record<string, unknown> }[] = []
  const view = await JournalHarness.mount({
    request: (path, init) => {
      if (init?.method === "POST") writes.push({ path, input: JSON.parse(String(init.body)) })
      return request(path, init)
    },
  })
  try {
    await JournalFixtures.until(() => view.calls.length === 2)
    await view.key("p")
    view.app.mockInput.typeText("pPrcaXU1234")
    await view.key("\r")
    view.app.mockInput.typeText("PROTECT note-0")
    await view.key("\r")
    await JournalFixtures.until(() => writes.length === 2)
    expect(writes[1].path).toEndWith("/note-0/protection")
    expect(writes[1].input).toMatchObject({
      protected: true,
      confirmation: "PROTECT JOURNAL NOTE",
      reason: "pPrcaXU1234",
    })
    await JournalFixtures.until(() => !view.calls.some((call) => call.path.includes("heartbeat")))
    await view.frame()
    await view.key("r")
    expect(await view.frame()).toContain("Kind: stale")
    await view.key("\t")
    expect(await view.frame()).toContain("Kind: stale · ←→ choose")
    await view.key("\u001b[C")
    expect(await view.frame()).toContain("Kind: contradiction")
    await view.key("\u001b[Z")
    view.app.mockInput.typeText("review needed")
    await view.key("\r")
    await JournalFixtures.until(() => writes.length === 4)
    expect(writes[3].path).toEndWith("/reviews")
    expect(writes[3].input).toMatchObject({ kind: "contradiction", reason: "review needed" })
  } finally {
    view.app.renderer.destroy()
  }
})

test("uppercase bindings reach archive/restore/unprotect/resolve and search consumes all maintenance shortcuts", async () => {
  const view = await JournalHarness.mount({ request })
  try {
    await JournalFixtures.until(() => view.calls.length === 2)
    expect(await view.key("X")).toContain("Confirm archive")
    await view.key("\u001b")
    expect(await view.key("R")).toContain("Confirm resolve")
    await view.key("\u001b")
    await view.key("/")
    view.app.mockInput.typeText("cpPrRXUa1234s")
    expect(await view.frame()).toContain("Search: cpPrRXUa1234s")
    expect(view.calls.some((call) => call.method === "POST")).toBe(false)
  } finally {
    view.app.renderer.destroy()
  }
})
