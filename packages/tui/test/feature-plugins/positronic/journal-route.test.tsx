/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import { createDefaultOpenTuiKeymap } from "@opentui/keymap/opentui"
import { testRender, useRenderer } from "@opentui/solid"
import type { TuiPluginApi, TuiPluginMeta, TuiRouteCurrent } from "@opencode-ai/plugin/tui"
import { createSignal, onCleanup, Show, type JSX } from "solid-js"
import { Fixtures } from "./__fixtures__"
import { JournalFixtures } from "./journal-fixtures"
import { stubPluginApi } from "./plugin-api-fixtures"
import { OpencodeKeymapProvider, useCommandSlashes } from "../../../src/keymap"
import { createCommandShim } from "../../../src/plugin/command-shim"
import plugin from "../../../src/feature-plugins/positronic/routes"

test("journal belongs once to the palette and legacy shim, leaving conversational slashes to the server", async () => {
  await using fixture = stubPluginApi()
  const navigations: { name: string; params?: Record<string, unknown> }[] = []
  const routes: string[] = []
  let current: TuiRouteCurrent = { name: "session", params: { sessionID: "ses_journal" } }
  let api: TuiPluginApi | undefined
  let slashes: ReturnType<typeof useCommandSlashes> | undefined
  let cleared = 0
  function Slashes() {
    slashes = useCommandSlashes()
    return <box />
  }
  function Harness() {
    const keymap = createDefaultOpenTuiKeymap(useRenderer())
    const layers: (() => void)[] = []
    api = Object.assign(fixture.api, {
      route: {
        get current() {
          return current
        },
        register(value: { name: string }[]) {
          routes.push(...value.map((route) => route.name))
        },
        navigate(name: string, params?: Record<string, unknown>) {
          navigations.push({ name, params })
        },
      },
      keymap: {
        registerLayer(layer: Parameters<typeof keymap.registerLayer>[0]) {
          const off = keymap.registerLayer(layer)
          layers.push(off)
          return off
        },
        dispatchCommand: (name: string) => keymap.dispatchCommand(name),
      },
      tuiConfig: { keybinds: { gather: () => [] } },
      ui: {
        dialog: {
          clear() {
            cleared++
          },
        },
      },
    })
    onCleanup(() => layers.toReversed().forEach((off) => off()))
    return (
      <OpencodeKeymapProvider keymap={keymap}>
        <Slashes />
      </OpencodeKeymapProvider>
    )
  }
  const app = await testRender(() => <Harness />)
  try {
    if (!api) throw new Error("TUI fixture was not mounted")
    await plugin.tui(api, undefined, {} as TuiPluginMeta)
    await app.renderOnce()
    const entries = slashes?.() ?? []
    const journal = entries.filter((entry) => entry.display === "/journal-navigator")
    expect(journal).toHaveLength(1)
    expect(journal[0].aliases).toEqual(["/journal"])
    expect(
      entries.some((entry) => ["/journal-read", "/journal-add"].includes(entry.display)),
    ).toBe(false)
    expect(routes).toContain("journal-navigator")
    expect(routes).not.toContain("journal")
    journal[0].onSelect()
    current = navigations[0]
    const shim = createCommandShim(api.keymap, api.ui.dialog, api.tuiConfig.keybinds)
    if (!shim?.trigger) throw new Error("Legacy command trigger is missing")
    shim.trigger("positronic.journal.open")
    expect(navigations).toEqual(
      Array.from({ length: 2 }, () => ({
        name: "journal-navigator",
        params: { sessionID: "ses_journal", returnRoute: { name: "session", params: { sessionID: "ses_journal" } } },
      })),
    )
    expect(cleared).toBe(2)
  } finally {
    app.renderer.destroy()
  }
})

test("journal route renders note endpoints and surfaces an API failure without the legacy adapter", async () => {
  await using fixture = stubPluginApi()
  const routes: { name: string; render: () => JSX.Element }[] = []
  const [view, setView] = createSignal<() => JSX.Element>()
  const requests: string[] = []
  let api: TuiPluginApi | undefined
  let denied = false
  function Harness() {
    const keymap = createDefaultOpenTuiKeymap(useRenderer())
    api = Object.assign(fixture.api, {
      ...Fixtures.api,
      ui: { dialog: { open: false } },
      route: {
        current: { name: "journal-navigator", params: { projectKey: "demo" } },
        register: (items: typeof routes) => routes.push(...items),
        navigate() {},
      },
      keymap: { registerLayer: (layer: Parameters<typeof keymap.registerLayer>[0]) => keymap.registerLayer(layer) },
      tuiConfig: { keybinds: { gather: () => [] } },
      async request(path: string) {
        requests.push(path)
        if (path === "/experimental/positronic/projects/opened") return Response.json({ projects: [] })
        if (denied) return new Response(null, { status: 404, statusText: "Not Found" })
        return Response.json(path.includes("?") ? JournalFixtures.page() : JournalFixtures.detail())
      },
    })
    return (
      <OpencodeKeymapProvider keymap={keymap}>
        <Show when={view()}>{(render) => render()()}</Show>
      </OpencodeKeymapProvider>
    )
  }
  const app = await testRender(() => <Harness />, { width: 120, height: 36 })
  const loadedFrame = async () => {
    for (let attempt = 0; attempt < 100; attempt++) {
      await new Promise<void>((resolve) => setImmediate(resolve))
      await app.renderOnce()
      if (app.captureCharFrame().includes(denied ? "Journal resource unavailable" : "Journal body"))
        return app.captureCharFrame()
    }
    throw new Error("Journal preview did not settle")
  }
  try {
    if (!api) throw new Error("TUI fixture was not mounted")
    await plugin.tui(api, undefined, {} as TuiPluginMeta)
    const journal = routes.find((route) => route.name === "journal-navigator")
    if (!journal) throw new Error("Journal route was not registered")
    setView(() => journal.render)
    expect(await loadedFrame()).toContain("Journal body")
    expect(requests).toEqual([
      "/experimental/positronic/projects/opened",
      "/experimental/positronic/journal/demo/notes?limit=50&lifecycle=active&archive=false",
      "/experimental/positronic/journal/demo/notes/note-0",
    ])
    setView(undefined)
    await app.renderOnce()
    denied = true
    setView(() => journal.render)
    expect(await loadedFrame()).toContain("Journal resource unavailable")
    expect(app.captureCharFrame()).not.toContain("Journal body")
  } finally {
    app.renderer.destroy()
  }
})
