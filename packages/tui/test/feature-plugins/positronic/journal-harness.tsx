/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createDefaultOpenTuiKeymap } from "@opentui/keymap/opentui"
import { testRender, useRenderer } from "@opentui/solid"
import { OpencodeKeymapProvider } from "../../../src/keymap"
import { JournalWorkspace } from "../../../src/feature-plugins/positronic/journal/workspace"
import { JournalFixtures } from "./journal-fixtures"
import { Fixtures } from "./__fixtures__"

export async function mount(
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

export * as JournalHarness from "./journal-harness"
