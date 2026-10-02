/** @jsxImportSource @opentui/solid */
import { InputRenderable } from "@opentui/core"
import { createDefaultOpenTuiKeymap } from "@opentui/keymap/opentui"
import { testRender, useRenderer } from "@opentui/solid"
import { expect, test } from "bun:test"
import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import { onCleanup } from "solid-js"
import { tmpdir } from "../../fixture/fixture"
import { createTuiResolvedConfig } from "../../fixture/tui-runtime"
import { TestTuiContexts } from "../../fixture/tui-environment"
import { api } from "./__fixtures__"

test("MCP setup editor saves network, writable mounts and tools from one dialog", async () => {
  await using tmp = await tmpdir()
  const state = join(tmp.path, "state")
  await mkdir(state, { recursive: true })
  await Bun.write(join(state, "kv.json"), "{}")
  const [
    { DialogProvider },
    { SetupEditor },
    { KVProvider },
    { ThemeProvider },
    { TuiConfigProvider },
    { ToastProvider },
    { OpencodeKeymapProvider, registerOpencodeKeymap },
  ] = await Promise.all([
    import("../../../src/ui/dialog"),
    import("../../../src/feature-plugins/positronic/mcp/manage"),
    import("../../../src/context/kv"),
    import("../../../src/context/theme"),
    import("../../../src/config"),
    import("../../../src/ui/toast"),
    import("../../../src/keymap"),
  ])
  const saved: unknown[] = []
  function Harness() {
    const renderer = useRenderer()
    const keymap = createDefaultOpenTuiKeymap(renderer)
    const config = createTuiResolvedConfig({ leader_timeout: 1000 })
    onCleanup(registerOpencodeKeymap(keymap, renderer, config))
    return <TestTuiContexts directory={tmp.path} paths={{ home: tmp.path, state, worktree: tmp.path }}>
      <OpencodeKeymapProvider keymap={keymap}>
        <TuiConfigProvider config={config}>
          <KVProvider>
            <ThemeProvider mode="dark">
              <ToastProvider>
                <DialogProvider>
                  <SetupEditor api={api} roots={["/projects/one", "/projects/two"]} initial={{ schemaVersion: 2, serverId: "notes", revision: 1,
                    network: "none", mounts: [{ source: "/vault", target: "/data", readonly: false }], allowedTools: ["notes_read", "notes_write"] }} onDone={(value) => saved.push(value)} />
                </DialogProvider>
              </ToastProvider>
            </ThemeProvider>
          </KVProvider>
        </TuiConfigProvider>
      </OpencodeKeymapProvider>
    </TestTuiContexts>
  }
  const app = await testRender(() => <Harness />, { kittyKeyboard: true })
  try {
    const started = Date.now()
    while (!(app.renderer.currentFocusedEditor instanceof InputRenderable)) {
      if (Date.now() - started > 2000) throw new Error("setup editor did not focus its first field")
      await Bun.sleep(10)
    }
    const first = app.renderer.currentFocusedEditor
    app.mockInput.pressTab()
    const moved = Date.now()
    while (app.renderer.currentFocusedEditor === first && Date.now() - moved < 1000) await Bun.sleep(10)
    expect(app.renderer.currentFocusedEditor).toBeInstanceOf(InputRenderable)
    expect(app.renderer.currentFocusedEditor).not.toBe(first)
    app.mockInput.pressEnter()
    expect(saved).toEqual([{ network: "none", mounts: [{ source: "/vault", target: "/data", readonly: false }], allowedTools: ["notes_read", "notes_write"] }])
  } finally {
    app.renderer.destroy()
  }
})
