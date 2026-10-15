/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createDefaultOpenTuiKeymap } from "@opentui/keymap/opentui"
import { testRender, useRenderer } from "@opentui/solid"
import { OpencodeKeymapProvider } from "../../../src/keymap"
import { JournalWorkspace } from "../../../src/feature-plugins/positronic/journal/workspace"
import { JournalFixtures } from "./journal-fixtures"
import { Fixtures } from "./__fixtures__"

async function mount(
  options: {
    width?: number
    height?: number
    request?: TuiPluginApi["request"]
  } = {},
) {
  const calls: { path: string; method?: string }[] = []
  const navigations: { name: string; params?: Record<string, unknown> }[] = []
  const notes = Array.from({ length: 2000 }, (_, index) => JournalFixtures.summary(index))
  function Harness() {
    const keymap = createDefaultOpenTuiKeymap(useRenderer())
    const api = {
      ...Fixtures.api,
      route: {
        current: {
          name: "journal-navigator",
          params: { returnRoute: { name: "session", params: { sessionID: "origin" } } },
        },
        navigate: (name: string, params?: Record<string, unknown>) => navigations.push({ name, params }),
      },
      ui: { dialog: { open: false } },
      async request(path: string, init?: RequestInit) {
        calls.push({ path, method: init?.method })
        if (options.request) return options.request(path, init)
        const url = new URL(path, "http://journal.test")
        if (!url.search) return Response.json(JournalFixtures.detail(notes[Number(url.pathname.split("-").at(-1))]))
        const offset = Number(url.searchParams.get("cursor") ?? "0")
        if (url.searchParams.get("text")) return Response.json(JournalFixtures.page([notes[1999]]))
        return Response.json({
          ...JournalFixtures.page(notes.slice(offset, offset + 50), offset < 1950 ? String(offset + 50) : undefined),
          total: 2000,
        })
      },
    } as unknown as TuiPluginApi
    return (
      <OpencodeKeymapProvider keymap={keymap}>
        <JournalWorkspace api={api} />
      </OpencodeKeymapProvider>
    )
  }
  const app = await testRender(() => <Harness />, { width: options.width ?? 120, height: options.height ?? 36 })
  async function frame() {
    await new Promise<void>((resolve) => setTimeout(resolve, 10))
    await app.renderOnce()
    return app.captureCharFrame()
  }
  async function key(value: string) {
    app.mockInput.pressKey(value)
    if (value === "\u001b") await new Promise<void>((resolve) => setTimeout(resolve, 50))
    return frame()
  }
  return { app, calls, navigations, frame, key }
}

test.each([
  { width: 60, height: 20 },
  { width: 80, height: 24 },
  { width: 100, height: 24 },
  { width: 120, height: 36 },
  { width: 140, height: 60 },
])("bounded note layout at $width x $height and full detail by keyboard", async (size) => {
  const view = await mount(size)
  try {
    await JournalFixtures.until(() => view.calls.length === 2)
    const list = await view.frame()
    expect(list).toContain("Journal Navigator")
    expect(list).toContain("2000 matching")
    expect(list).toContain("Note 0")
    expect((list.match(/Note \d+/g) ?? []).length).toBeLessThanOrEqual(Math.floor((size.height - 10) / 2) + 1)
    expect(list.includes("Read only")).toBe(size.width >= 120)
    const detail = await view.key("\r")
    expect(detail).toContain("noteId: note-0")
    expect(detail.replace(/[\s│█▀]/g, "")).toContain(`revision:${"a".repeat(64)}`)
    expect(detail).toContain("Sync: pending")
    const document = await view.key("]")
    expect(document).toContain("Canonical OKF document")
    expect(document + (await view.key("\u001b[6~"))).toContain("Source")
    expect(view.calls.every((call) => !call.method || call.method === "GET")).toBe(true)
  } finally {
    view.app.renderer.destroy()
  }
})

test("resize keeps selection and return route; next page replaces list instead of accumulating it", async () => {
  const view = await mount()
  try {
    await JournalFixtures.until(() => view.calls.length === 2)
    await view.key("j")
    await JournalFixtures.until(() => view.calls.some((call) => call.path.endsWith("/note-1")))
    await view.key("\r")
    view.app.renderer.resize(60, 20)
    expect(await view.frame()).toContain("noteId: note-1")
    view.app.renderer.resize(140, 60)
    expect(await view.frame()).toContain("noteId: note-1")
    await view.key("\u001b")
    await view.key("n")
    await JournalFixtures.until(() => view.calls.some((call) => call.path.includes("cursor=50")))
    const next = await view.frame()
    expect(next).toContain("Note 50")
    expect(next).not.toContain("Note 0 ·")
    await view.key("\u001b")
    expect(view.navigations).toEqual([{ name: "session", params: { sessionID: "origin" } }])
  } finally {
    view.app.renderer.destroy()
  }
})

test("input captures shortcut letters/numbers and search reaches a note outside the first page", async () => {
  const view = await mount({ width: 80, height: 24 })
  try {
    await JournalFixtures.until(() => view.calls.length === 2)
    await view.key("/")
    for (const character of "p1234n") view.app.mockInput.pressKey(character)
    await new Promise<void>((resolve) => setTimeout(resolve, 300))
    const searching = await view.frame()
    expect(searching).toContain("Search: p1234n")
    expect(searching).toContain("Note 1999")
    expect(view.calls.some((call) => call.path.includes("text=p1234n"))).toBe(true)
    expect(view.calls.every((call) => !call.path.includes("cursor=") && call.path.includes("/global/"))).toBe(true)
    await view.key("\r")
    await view.key("\r")
    expect(await view.frame()).toContain("noteId: note-1999")
    await view.key("e")
    await view.key("X")
    expect(view.calls.every((call) => !call.method || call.method === "GET")).toBe(true)
  } finally {
    view.app.renderer.destroy()
  }
})

test.each([
  { reason: "forbidden", code: "read-denied", status: 403, label: "Access forbidden" },
  { reason: "corrupt", code: "invalid-state", status: 500, label: "Corrupt journal storage" },
  { reason: "legacy-journal", code: "legacy-conversion-required", status: 409, label: "Legacy journal" },
  { reason: "disabled", code: "journal-okf-disabled", status: 409, label: "capability disabled" },
  { reason: "io", code: "disk-failed", status: 500, label: "Journal request failed" },
])("explicit $reason state without rendering server diagnostics", async (failure) => {
  const view = await mount({
    request: async () => Response.json({ ...failure, message: "secret path/token" }, { status: failure.status }),
  })
  try {
    await JournalFixtures.until(() => view.calls.length > 0)
    const frame = await view.frame()
    expect(frame).toContain(failure.label)
    expect(frame).not.toContain("secret path/token")
  } finally {
    view.app.renderer.destroy()
  }
})

test("loading and empty are explicit and target input changes the authenticated API target", async () => {
  let complete: ((response: Response) => void) | undefined
  const view = await mount({
    request: () =>
      new Promise<Response>((resolve) => {
        complete = resolve
      }),
  })
  try {
    await JournalFixtures.until(() => !!complete)
    expect(await view.frame()).toContain("Loading notes...")
    complete!(Response.json(JournalFixtures.page([])))
    await JournalFixtures.until(() => view.calls.length === 1)
    expect(await view.frame()).toContain("No matching authorized notes")
    await view.key("p")
    // The selector starts with the current target.
    for (let index = 0; index < 6; index++) view.app.mockInput.pressKey("\u007f")
    for (const character of "project-b") view.app.mockInput.pressKey(character)
    await view.key("\r")
    await JournalFixtures.until(() => view.calls.some((call) => call.path.includes("/project-b/notes")))
    expect(await view.frame()).toContain("project-b")
  } finally {
    view.app.renderer.destroy()
  }
})

test("long note content scrolls fully and mouse selection stays within the bounded list", async () => {
  const view = await mount({
    request: async (path) => {
      if (path.includes("?"))
        return Response.json(
          JournalFixtures.page(Array.from({ length: 50 }, (_, index) => JournalFixtures.summary(index))),
        )
      const item = JournalFixtures.summary(Number(path.split("-").at(-1)))
      return Response.json({
        ...JournalFixtures.detail(item),
        body: Array.from({ length: 200 }, (_, index) => `Line ${index} 日本語`).join("\n"),
      })
    },
  })
  try {
    await JournalFixtures.until(() => view.calls.length === 2)
    await view.frame()
    await view.app.mockMouse.scroll(10, 6, "down")
    await JournalFixtures.until(() => view.calls.some((call) => call.path.endsWith("/note-1")))
    await view.app.mockMouse.click(10, 7)
    await view.key("\r")
    const initial = await view.frame()
    expect(initial).toContain("Line 0 日本語")
    for (let index = 0; index < 15; index++) await view.key("\u001b[6~")
    expect(await view.frame()).toContain("Line 199 日本語")
    expect(view.calls.every((call) => !call.method || call.method === "GET")).toBe(true)
  } finally {
    view.app.renderer.destroy()
  }
})
