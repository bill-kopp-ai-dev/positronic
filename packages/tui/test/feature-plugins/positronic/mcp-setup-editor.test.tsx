/** @jsxImportSource @opentui/solid */
import { InputRenderable } from "@opentui/core"
import { createDefaultOpenTuiKeymap } from "@opentui/keymap/opentui"
import { testRender, useRenderer } from "@opentui/solid"
import { expect, test } from "bun:test"
import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import { onCleanup, onMount } from "solid-js"
import { tmpdir } from "../../fixture/fixture"
import { createTuiResolvedConfig } from "../../fixture/tui-runtime"
import { TestTuiContexts } from "../../fixture/tui-environment"
import { api } from "./__fixtures__"

test("tool descriptions stay one line in the setup list", async () => {
  const { toolDescriptionPreview } = await import("../../../src/feature-plugins/positronic/mcp/manage")
  expect(toolDescriptionPreview("\u001b[31mRead notes\u001b[0m\n\nArgs:\npath: a long explanation")).toBe("Read notes…")
  expect(toolDescriptionPreview("x".repeat(200))).toBe(`${"x".repeat(68)}…`)
  expect(toolDescriptionPreview("\n ")).toBeUndefined()
})

test("current directory resolves only to an allowed project root", async () => {
  const { projectForDirectory, allowedProjectForContext, resolveMcpSessionDirectory } = await import("../../../src/feature-plugins/positronic/mcp/manage")
  const projects = [
    { projectKey: "one", projectRoot: "/projects/one" },
    { projectKey: "two", projectRoot: "/projects/two" },
  ]
  expect(projectForDirectory(projects, "/projects/one/src")?.projectKey).toBe("one")
  expect(projectForDirectory(projects, "/projects/one-sibling")).toBeUndefined()
  expect(projectForDirectory(projects, "/home/bill")).toBeUndefined()
  expect(allowedProjectForContext(projects, ["/home/bill"], "/projects/two")?.projectKey).toBe("two")
  expect(allowedProjectForContext(projects, ["/projects/one"], "/projects/two")?.projectKey).toBe("one")
  expect(allowedProjectForContext(projects, ["/home/bill"], "/projects/three")).toBeUndefined()
  expect(resolveMcpSessionDirectory("/projects/one", "/home/bill", "/home/bill")).toBe("/projects/one")
  expect(resolveMcpSessionDirectory(undefined, "/projects/two", "/home/bill")).toBe("/projects/two")
})

test("MCP setup editor discovers, selects and saves tools with its mounts", async () => {
  await using tmp = await tmpdir()
  const state = join(tmp.path, "state")
  await mkdir(state, { recursive: true })
  await Bun.write(join(state, "kv.json"), "{}")
  const [
    { DialogProvider, useDialog }, { SetupEditor }, { KVProvider }, { ThemeProvider }, { TuiConfigProvider },
    { ToastProvider }, { OpencodeKeymapProvider, registerOpencodeKeymap },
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
  const discovered: unknown[] = []
  function OpenEditor() {
    const dialog = useDialog()
    onMount(() => dialog.replace(() => <SetupEditor api={api} serverId="notes" roots={["/projects/one", "/projects/two"]} initial={{
      schemaVersion: 2, serverId: "notes", revision: 1, network: "none",
      mounts: [{ source: "/vault", target: "/data", readonly: false }], allowedTools: ["notes_read", "notes_write"],
    }} discover={async (draft) => { discovered.push(draft); return [{ name: "notes_read", description: "Read notes" }, { name: "notes_write", description: "Write notes" }] }}
      browse={async (directory) => ({ directory, entries: [] })} onDone={(value) => saved.push(value)} />))
    return <box />
  }
  function Harness() {
    const renderer = useRenderer()
    const keymap = createDefaultOpenTuiKeymap(renderer)
    const config = createTuiResolvedConfig({ leader_timeout: 1000 })
    onCleanup(registerOpencodeKeymap(keymap, renderer, config))
    return <TestTuiContexts directory={tmp.path} paths={{ home: tmp.path, state, worktree: tmp.path }}>
      <OpencodeKeymapProvider keymap={keymap}>
        <TuiConfigProvider config={config}>
          <KVProvider><ThemeProvider mode="dark"><ToastProvider><DialogProvider><OpenEditor /></DialogProvider></ToastProvider></ThemeProvider></KVProvider>
        </TuiConfigProvider>
      </OpencodeKeymapProvider>
    </TestTuiContexts>
  }
  const app = await testRender(() => <Harness />, { kittyKeyboard: true })
  try {
    const started = Date.now()
    while (!(app.renderer.currentFocusedEditor instanceof InputRenderable)) {
      if (Date.now() - started > 2000) throw new Error("setup editor did not focus mount source")
      await Bun.sleep(10)
    }
    await app.renderOnce()
    const frame = app.captureCharFrame()
    expect(frame).toContain("No network")
    expect(frame).not.toContain("Host network")
    for (let index = 0; index < 6; index++) app.mockInput.pressTab()
    await Bun.sleep(50)
    await app.renderOnce()
    expect(app.captureCharFrame()).toContain("Allowed tools")
    app.mockInput.pressEnter()
    await Bun.sleep(20)
    expect(discovered).toEqual([{ network: "none", mounts: [{ source: "/vault", target: "/data", readonly: false }] }])
    app.mockInput.pressTab()
    app.mockInput.pressEnter()
    app.mockInput.pressTab()
    app.mockInput.pressEnter()
    app.mockInput.pressTab()
    app.mockInput.pressTab()
    app.mockInput.pressEnter()
    expect(saved).toEqual([{ network: "none", mounts: [{ source: "/vault", target: "/data", readonly: false }], allowedTools: ["notes_read"] }])
  } finally { app.renderer.destroy() }
})

test("new MCP setup can discover tools before any profile is saved", async () => {
  await using tmp = await tmpdir()
  const state = join(tmp.path, "state")
  await mkdir(state, { recursive: true })
  await Bun.write(join(state, "kv.json"), "{}")
  const [
    { DialogProvider }, { SetupEditor }, { KVProvider }, { ThemeProvider }, { TuiConfigProvider },
    { ToastProvider }, { OpencodeKeymapProvider, registerOpencodeKeymap },
  ] = await Promise.all([
    import("../../../src/ui/dialog"),
    import("../../../src/feature-plugins/positronic/mcp/manage"),
    import("../../../src/context/kv"),
    import("../../../src/context/theme"),
    import("../../../src/config"),
    import("../../../src/ui/toast"),
    import("../../../src/keymap"),
  ])
  const discovered: unknown[] = []
  const saved: unknown[] = []
  function Harness() {
    const renderer = useRenderer()
    const keymap = createDefaultOpenTuiKeymap(renderer)
    const config = createTuiResolvedConfig({ leader_timeout: 1000 })
    onCleanup(registerOpencodeKeymap(keymap, renderer, config))
    return <TestTuiContexts directory={tmp.path} paths={{ home: tmp.path, state, worktree: tmp.path }}>
      <OpencodeKeymapProvider keymap={keymap}><TuiConfigProvider config={config}>
        <KVProvider><ThemeProvider mode="dark"><ToastProvider><DialogProvider>
          <SetupEditor api={api} serverId="other" roots={["/projects/one"]}
            discover={async (draft) => { discovered.push(draft); return [{ name: "read", description: "Read data" }, { name: "write", description: "Write data" }] }}
            browse={async (directory) => ({ directory, entries: [] })} onDone={(value) => saved.push(value)} />
        </DialogProvider></ToastProvider></ThemeProvider></KVProvider>
      </TuiConfigProvider></OpencodeKeymapProvider>
    </TestTuiContexts>
  }
  const app = await testRender(() => <Harness />, { kittyKeyboard: true, width: 92, height: 24 })
  try {
    await Bun.sleep(80)
    await app.renderOnce()
    expect(app.captureCharFrame()).toContain("MCP setup")
    expect(app.captureCharFrame()).toContain("No network")
    app.mockInput.pressTab()
    await app.renderOnce()
    app.mockInput.pressEnter()
    for (let index = 0; index < 2; index++) { app.mockInput.pressTab(); await app.renderOnce() }
    app.mockInput.pressEnter()
    await Bun.sleep(60)
    expect(discovered).toEqual([{ network: "bridge", mounts: [] }])
    await app.renderOnce()
    expect(app.captureCharFrame()).toContain("Select all tools")
    app.mockInput.pressTab()
    app.mockInput.pressEnter()
    app.mockInput.pressTab()
    app.mockInput.pressTab()
    app.mockInput.pressTab()
    app.mockInput.pressEnter()
    expect(saved).toEqual([{ network: "bridge", mounts: [], allowedTools: ["read", "write"] }])
  } finally { app.renderer.destroy() }
})
