/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createDefaultOpenTuiKeymap } from "@opentui/keymap/opentui"
import type { ScrollBoxRenderable } from "@opentui/core"
import { testRender, useRenderer } from "@opentui/solid"
import { onCleanup } from "solid-js"
import { registerOpencodeKeymap, OpencodeKeymapProvider } from "../../../src/keymap"
import {
  createHarnessController,
  HarnessScreen,
  useHarnessCommands,
} from "../../../src/feature-plugins/positronic/agent-harness/layout"
import { createHarnessReader } from "../../../src/feature-plugins/positronic/agent-harness/reader"
import { api } from "./__fixtures__"

async function mount(content: string, width = 80, height = 24) {
  const calls = { edits: 0, puts: 0, exits: 0, edited: "" }
  const requestApi = {
    ...api,
    route: {
      current: { name: "agent" },
      navigate() {
        calls.exits++
      },
    },
    request: async (path: string, init?: RequestInit) => {
      if (init?.method === "PUT") calls.puts++
      return Response.json({
        id: path.endsWith("soul") ? "soul" : path.endsWith("user") ? "user" : "agents",
        filename: "AGENTS.md",
        path: "/fixture/AGENTS.md",
        content,
        exists: true,
        editable: true,
        revision: "a".repeat(64),
        writeLimit: 8000,
        runtimeLimit: 8000,
      })
    },
  } as unknown as TuiPluginApi
  const state = createHarnessController(requestApi, async (options) => {
    calls.edits++
    calls.edited = options.value
    return { _tag: "ok", value: options.value, tmpfile: "/already-removed" }
  })
  await state.load("agents")
  let reader!: ReturnType<typeof createHarnessReader>
  let scroll!: ScrollBoxRenderable
  function Harness() {
    const renderer = useRenderer()
    const keymap = createDefaultOpenTuiKeymap(renderer)
    const dispose = registerOpencodeKeymap(keymap, renderer, {
      keybinds: { get: () => [], gather: () => [] },
      leader_timeout: 1000,
    })
    onCleanup(dispose)
    function Screen() {
      reader = createHarnessReader(state)
      useHarnessCommands(requestApi, state, reader)
      return (
        <HarnessScreen
          api={requestApi}
          state={state}
          reader={reader}
          select={reader.select}
          scrollRef={(box) => {
            scroll = box
          }}
        />
      )
    }
    return (
      <OpencodeKeymapProvider keymap={keymap}>
        <Screen />
      </OpencodeKeymapProvider>
    )
  }
  const app = await testRender(() => <Harness />, { width, height })
  async function render() {
    for (let index = 0; index < 3; index++) await app.renderOnce()
  }
  await render()
  return {
    app,
    state,
    reader,
    calls,
    render,
    scroll,
    dispose() {
      app.renderer.destroy()
      state.dispose()
    },
  }
}

const longDocument =
  "# Regras\n\n<!-- private installation -->\n\n" +
  Array.from(
    { length: 12 },
    (_, index) =>
      `## Seção ${index}\n\n${"Conteúdo explicativo. ".repeat(18)}${index === 2 || index === 9 ? " ALVO único." : ""}\n\n`,
  ).join("")

test("search typing cannot edit, switch tabs/source or leave; results navigate real blocks", async () => {
  const view = await mount(longDocument)
  try {
    view.app.mockInput.pressKey("/")
    await view.render()
    await view.app.mockInput.typeText("eqv123")
    await view.render()
    expect(view.state.mode()).toBe("search")
    expect(view.reader.text()).toBe("eqv123")
    expect(view.calls).toMatchObject({ edits: 0, puts: 0, exits: 0 })
    expect(view.state.active()).toBe("agents")
    expect(view.reader.source()).toBe(false)
    expect(view.app.captureCharFrame()).toContain("No matches")
    view.app.mockInput.pressKey("u", { ctrl: true })
    await view.render()
    expect(view.reader.text()).toBe("")
    await view.app.mockInput.typeText("ALVO")
    await view.render()
    expect(view.reader.matches()).toHaveLength(2)
    expect(view.app.captureCharFrame()).toContain("ALVO")
    expect(view.app.captureCharFrame()).toContain("único")
    const first = view.scroll.scrollTop
    expect(first).toBeGreaterThan(0)
    view.app.mockInput.pressEscape()
    await Bun.sleep(50)
    await view.render()
    expect(view.state.mode()).toBe("browse")
    expect(view.calls.exits).toBe(0)
    view.app.mockInput.pressKey("n")
    await view.render()
    expect(view.scroll.scrollTop).toBeGreaterThan(first)
    expect(view.app.captureCharFrame()).toContain("ALVO")
    expect(view.app.captureCharFrame()).toContain("único")
    expect(view.reader.matchLabel()).toContain("2/2")
    view.app.mockInput.pressKey("n", { shift: true })
    await view.render()
    expect(view.reader.matchLabel()).toContain("1/2")
  } finally {
    view.dispose()
  }
})

test("sections, source, tab positions and help survive actual keyboard navigation", async () => {
  const view = await mount(longDocument, 120, 40)
  try {
    expect(view.app.captureCharFrame()).toContain("SECTIONS")
    expect(view.app.captureCharFrame()).not.toContain("private installation")
    view.app.mockInput.pressKey("]")
    await view.render()
    view.app.mockInput.pressKey("]")
    await view.render()
    expect(view.scroll.scrollTop).toBeGreaterThan(0)
    const position = view.scroll.scrollTop
    view.app.mockInput.pressKey("v")
    await view.render()
    expect(view.reader.source()).toBe(true)
    expect(view.app.captureCharFrame()).toContain("<!-- private installation -->")
    view.app.mockInput.pressKey("v")
    await view.render()
    expect(view.scroll.scrollTop).toBe(position)
    view.app.mockInput.pressKey("2")
    await view.render()
    expect(view.state.active()).toBe("soul")
    view.app.mockInput.pressKey("1")
    await view.render()
    expect(view.scroll.scrollTop).toBe(position)
    view.app.mockInput.pressKey("?")
    await view.render()
    expect(view.app.captureCharFrame()).toContain("Help · Agent Harness")
    view.app.mockInput.pressEscape()
    await Bun.sleep(50)
    await view.render()
    expect(view.scroll.scrollTop).toBe(position)
    expect(view.calls.puts).toBe(0)
  } finally {
    view.dispose()
  }
})

test("reading never changes the full source passed to the editor", async () => {
  const content = "# Rules\r\n<!-- preserve this -->\r\n\r\ntext\r\nwraps\r\n"
  const view = await mount(content)
  try {
    view.app.mockInput.pressKey("e")
    await view.render()
    expect(view.calls.edited).toBe(content)
    expect(view.calls.edits).toBe(1)
    expect(view.calls.puts).toBe(0)
  } finally {
    view.dispose()
  }
})

test("mouse can select a section, edit and switch tabs; resize keeps navigation usable", async () => {
  const view = await mount(longDocument, 120, 40)
  async function click(label: string) {
    const lines = view.app.captureCharFrame().split("\n")
    const row = lines.findIndex((line) => line.includes(label))
    expect(row).toBeGreaterThanOrEqual(0)
    await view.app.mockMouse.click(lines[row]!.indexOf(label) + 1, row)
    await view.render()
  }
  try {
    await click("Seção 7")
    expect(view.scroll.scrollTop).toBeGreaterThan(0)
    expect(view.reader.section()).toBe(view.reader.sections().find((section) => section.heading === "Seção 7")?.id)
    await click("e Edit in editor")
    expect(view.calls.edited).toBe(longDocument)
    expect(view.calls.edits).toBe(1)
    await click("2 Identity")
    expect(view.state.active()).toBe("soul")
    view.app.resize(60, 20)
    await view.render()
    expect(view.app.captureCharFrame()).not.toContain("SECTIONS")
    view.app.mockInput.pressKey("]")
    await view.render()
    expect(view.scroll.scrollTop).toBeGreaterThan(0)
    expect(view.app.captureCharFrame()).toContain("R Refresh")
    view.app.mockInput.pressKey("?")
    await view.render()
    view.app.mockInput.pressKey("END")
    await view.render()
    expect(view.app.captureCharFrame()).toContain("Server path")
    expect(view.calls.puts).toBe(0)
  } finally {
    view.dispose()
  }
})
