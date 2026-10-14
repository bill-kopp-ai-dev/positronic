/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import { createDefaultOpenTuiKeymap } from "@opentui/keymap/opentui"
import { testRender, useRenderer } from "@opentui/solid"
import type { TuiPluginApi, TuiPluginMeta } from "@opencode-ai/plugin/tui"
import { onCleanup } from "solid-js"
import { OpencodeKeymapProvider, useCommandSlashes } from "../../../src/keymap"
import { createCommandShim } from "../../../src/plugin/command-shim"
import plugin from "../../../src/feature-plugins/positronic/routes"

test("journal belongs once to the palette and legacy shim, leaving conversational slashes to the server", async () => {
  const navigations: { name: string; params?: Record<string, unknown> }[] = []
  const routes: string[] = []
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
    api = {
      route: {
        current: { name: "session", params: { sessionID: "ses_journal" } },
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
    } as unknown as TuiPluginApi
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
    const journal = entries.filter((entry) => entry.display === "/journal")
    expect(journal).toHaveLength(1)
    expect(
      entries.some((entry) => ["/journal-read", "/journal-add", "/jornal-navigator"].includes(entry.display)),
    ).toBe(false)
    expect(routes).toContain("journal")
    journal[0].onSelect()
    const shim = createCommandShim(api.keymap, api.ui.dialog, api.tuiConfig.keybinds)
    if (!shim?.trigger) throw new Error("Legacy command trigger is missing")
    shim.trigger("positronic.journal.open")
    expect(navigations).toEqual(
      Array.from({ length: 2 }, () => ({
        name: "journal",
        params: { sessionID: "ses_journal", returnRoute: { name: "session", params: { sessionID: "ses_journal" } } },
      })),
    )
    expect(cleared).toBe(2)
  } finally {
    app.renderer.destroy()
  }
})
