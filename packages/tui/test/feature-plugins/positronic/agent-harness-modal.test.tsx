/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import { testRender, useRenderer } from "@opentui/solid"
import { createDefaultOpenTuiKeymap } from "@opentui/keymap/opentui"
import { onCleanup } from "solid-js"
import { createOpencodeModeStack, OpencodeKeymapProvider } from "../../../src/keymap"
import { useHarnessBindings } from "../../../src/feature-plugins/positronic/agent-harness/bindings"

test("palette/modal typing cannot trigger harness edit, tabs or close underneath", async () => {
  const calls: string[] = []
  let modes!: ReturnType<typeof createOpencodeModeStack>
  function Bindings() {
    useHarnessBindings(() => "browse", {
      edit: () => {
        calls.push("edit")
      },
      close: () => {
        calls.push("close")
      },
      tab1: () => {
        calls.push("tab1")
      },
      tab2: () => {
        calls.push("tab2")
      },
      tab3: () => {
        calls.push("tab3")
      },
      refresh() {},
      help() {},
      confirm() {},
      cancel() {},
      source() {},
      search() {},
      nextMatch() {},
      previousMatch() {},
      nextSection() {},
      previousSection() {},
      clearSearch() {},
    })
    return <box />
  }
  function Harness() {
    const renderer = useRenderer()
    const keymap = createDefaultOpenTuiKeymap(renderer)
    modes = createOpencodeModeStack(keymap)
    onCleanup(() => {
      modes.dispose()
    })
    return (
      <OpencodeKeymapProvider keymap={keymap}>
        <Bindings />
      </OpencodeKeymapProvider>
    )
  }
  const app = await testRender(() => <Harness />, { width: 60, height: 20 })
  try {
    await app.renderOnce()
    app.mockInput.pressKey("e")
    await app.renderOnce()
    expect(calls).toEqual(["edit"])
    const pop = modes.push("modal")
    app.mockInput.pressKey("e")
    app.mockInput.pressKey("q")
    app.mockInput.pressKey("2")
    await app.renderOnce()
    expect(calls).toEqual(["edit"])
    pop()
    app.mockInput.pressKey("e")
    await app.renderOnce()
    expect(calls).toEqual(["edit", "edit"])
  } finally {
    app.renderer.destroy()
  }
})
