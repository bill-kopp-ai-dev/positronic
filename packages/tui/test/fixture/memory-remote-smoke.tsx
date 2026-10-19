/** @jsxImportSource @opentui/solid */
// Spawned by the memory HTTP suite against its real listener and isolated HOME.
import assert from "node:assert/strict"
import { createDefaultOpenTuiKeymap } from "@opentui/keymap/opentui"
import { testRender, useRenderer } from "@opentui/solid"
import { createSignal, Show, type JSX } from "solid-js"
import { SDKProvider, useSDK } from "../../src/context/sdk"
import { OpencodeKeymapProvider } from "../../src/keymap"
import { MemoryWorkspace } from "../../src/feature-plugins/positronic/memory/workspace"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { Fixtures } from "../feature-plugins/positronic/__fixtures__"
import { eventSource } from "./tui-sdk"

const calls: { path: string; signal?: AbortSignal | null; body?: unknown }[] = []
const navigations: string[] = []
function Harness() {
  const sdk = useSDK()
  const renderer = useRenderer()
  const [dialog, setDialog] = createSignal<() => JSX.Element>()
  let onClose: (() => void) | undefined
  const api = {
    ...Fixtures.api,
    renderer,
    route: {
      current: { name: "memory-navigator" },
      navigate(name: string) {
        navigations.push(name)
      },
    },
    ui: {
      ...Fixtures.api.ui,
      dialog: {
        get open() {
          return !!dialog()
        },
        get depth() {
          return dialog() ? 1 : 0
        },
        replace(render: () => JSX.Element, close: () => void) {
          onClose = close
          setDialog(() => render)
        },
        clear() {
          setDialog(undefined)
          const close = onClose
          onClose = undefined
          close?.()
        },
      },
    },
    request(path: string, init?: RequestInit) {
      calls.push({ path, signal: init?.signal, body: init?.body ? JSON.parse(String(init.body)) : undefined })
      return sdk.request(path, init)
    },
  } as TuiPluginApi
  return (
    <OpencodeKeymapProvider keymap={createDefaultOpenTuiKeymap(renderer)}>
      <MemoryWorkspace api={api} />
      <Show when={dialog()}>{(render) => render()()}</Show>
    </OpencodeKeymapProvider>
  )
}
const app = await testRender(
  () => (
    <SDKProvider
      url={process.env.MEMORY_SMOKE_URL!}
      directory={process.env.MEMORY_SMOKE_DIRECTORY!}
      headers={{ authorization: `Bearer ${process.env.MEMORY_SMOKE_TOKEN}` }}
      events={eventSource()}
    >
      <Harness />
    </SDKProvider>
  ),
  { width: 140, height: 48 },
)
async function until(predicate: () => boolean) {
  for (let i = 0; i < 500; i++) {
    await app.renderOnce()
    if (predicate()) return
    await Bun.sleep(10)
  }
  throw new Error(`Remote Navigator condition not reached:\n${app.captureCharFrame()}`)
}
await (async () => {
  await until(() => app.captureCharFrame().includes("deploy"))
  assert(app.captureCharFrame().includes("Memory Navigator · Global"))
  assert(app.captureCharFrame().includes("Filter: All projects"))
  assert(app.captureCharFrame().includes("[List]"))
  await Bun.write(`${process.env.MEMORY_SMOKE_ARTIFACTS}/wide.txt`, app.captureCharFrame())
  app.mockInput.pressKey("i")
  await until(() => app.captureCharFrame().includes("Authorized nodes:"))
  await Bun.write(`${process.env.MEMORY_SMOKE_ARTIFACTS}/info.txt`, app.captureCharFrame())
  app.mockInput.pressEscape()
  await until(() => app.captureCharFrame().includes("[List]"))
  assert(!calls.some((call) => call.path.endsWith("/projects") || call.path.endsWith("/operate")))
  app.mockInput.pressKey("p")
  await until(() => app.captureCharFrame().includes("Filter global memory"))
  assert(app.captureCharFrame().includes(process.env.MEMORY_SMOKE_PROJECT!))
  assert(app.captureCharFrame().includes("Without project"))
  app.mockInput.pressKey("j")
  app.mockInput.pressEnter()
  await until(() => app.captureCharFrame().includes("Filter: Without project"))
  assert(navigations.length === 0)
  app.mockInput.pressKey("/")
  await until(() => app.captureCharFrame().includes("Search:"))
  for (const key of "deploy") app.mockInput.pressKey(key)
  await until(() => app.captureCharFrame().includes("search: deploy"))
  app.mockInput.pressEscape()
  await until(() => !app.captureCharFrame().includes("Search:"))
  app.mockInput.pressKey("p")
  await until(() => app.captureCharFrame().includes("Filter global memory"))
  app.mockInput.pressKey("k")
  app.mockInput.pressEnter()
  await until(
    () => app.captureCharFrame().includes("Filter: All projects") && app.captureCharFrame().includes("deploy"),
  )
  app.resize(80, 24)
  app.mockInput.pressKey("v")
  await until(() => app.captureCharFrame().includes("Compact view") && app.captureCharFrame().includes("deploy"))
  await Bun.write(`${process.env.MEMORY_SMOKE_ARTIFACTS}/narrow.txt`, app.captureCharFrame())
  app.mockInput.pressKey("v")
  await until(() => app.captureCharFrame().includes("[List]"))
  app.mockInput.pressKey("R", { shift: true })
  await until(() => calls.filter((call) => call.path.endsWith("/status")).length >= 2)
  assert(!calls.some((call) => call.path.endsWith("/operate") || call.path.endsWith("/settings")))
})().finally(() => app.renderer.destroy())
assert(calls.every((call) => call.signal?.aborted))
console.log(
  JSON.stringify({ remote: true, authenticated: true, narrow: "80x24", artifacts: process.env.MEMORY_SMOKE_ARTIFACTS }),
)
