/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createDefaultOpenTuiKeymap } from "@opentui/keymap/opentui"
import { testRender, useRenderer } from "@opentui/solid"
import { createSignal, Show, type JSX } from "solid-js"
import { SDKProvider, useSDK } from "../../../src/context/sdk"
import { OpencodeKeymapProvider } from "../../../src/keymap"
import { MemoryWorkspace } from "../../../src/feature-plugins/positronic/memory/workspace"
import type { NavigatorStatus } from "../../../src/feature-plugins/positronic/memory/types"
import { eventSource } from "../../fixture/tui-sdk"
import { Fixtures } from "./__fixtures__"
const navigator: NavigatorStatus = {
  version: 3,
  target: "global",
  sourceFingerprint: "sources-r1",
  backend: "sqlite",
  graphState: "published",
  graphRevision: "global-r1",
  settingsRevision: "settings-r1",
  dreamEnabled: false,
  viewFilters: { projectKeys: ["A", "B"], withoutProject: true },
  coordinatorActive: false,
  running: false,
  eligibility: { state: "none", pending: 0, recent: 0, active: 0, limited: false },
  budget: { maxBatches: 2, maxAnalysisCalls: 2, maxDurationMs: 1000, maxInputChars: 1000, maxOutputTokens: 1000 },
}
async function captureFrame(app: Awaited<ReturnType<typeof testRender>>) {
  await app.renderOnce()
  return app.captureCharFrame()
}

async function until(predicate: () => boolean | Promise<boolean>) {
  for (let i = 0; i < 200; i++) {
    if (await predicate()) return
    await Bun.sleep(1)
  }
  throw new Error("observable condition not reached")
}
function deferred() {
  let resolve!: (response: Response) => void
  const promise = new Promise<Response>((done) => {
    resolve = done
  })
  return { promise, resolve }
}
async function setup(override?: (url: URL, init?: RequestInit) => Promise<Response> | undefined) {
  const calls: { url: URL; init?: RequestInit; body?: Record<string, unknown> }[] = []
  let prompt: Parameters<TuiPluginApi["ui"]["DialogPrompt"]>[0] | undefined
  const fetcher = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ url, init, body })
    const overridden = override?.(url, init)
    if (overridden) return overridden
    if (url.pathname.endsWith("/status")) return Response.json(navigator)
    if (url.pathname.endsWith("/explorer"))
      return Response.json({
        nodes: [
          {
            id: body?.filter?.projectKeys?.[0] ?? "all",
            content: body?.filter?.projectKeys?.[0] ?? "All authorized origins",
            scope: "global",
            kind: "fact",
            createdAt: "now",
            updatedAt: "now",
            revision: "r1",
          },
        ],
        edges: [],
        revision: "r1",
        truncated: false,
      })
    throw new Error(`Unexpected request: ${url}`)
  }) as typeof fetch
  function Harness() {
    const sdk = useSDK()
    const renderer = useRenderer()
    const [dialog, setDialog] = createSignal<() => JSX.Element>()
    const api = {
      ...Fixtures.api,
      renderer,
      request: sdk.request,
      route: { current: { name: "memory-navigator" }, navigate() {} },
      ui: {
        ...Fixtures.api.ui,
        dialog: {
          get open() {
            return !!dialog()
          },
          get depth() {
            return dialog() ? 1 : 0
          },
          clear: () => {
            prompt = undefined
            setDialog(undefined)
          },
          replace: (render: () => JSX.Element) => setDialog(() => render),
        },
        DialogPrompt: (props: Parameters<TuiPluginApi["ui"]["DialogPrompt"]>[0]) => {
          prompt = props
          return <text>{props.title}</text>
        },
      },
    } as unknown as TuiPluginApi
    return (
      <OpencodeKeymapProvider keymap={createDefaultOpenTuiKeymap(renderer)}>
        <MemoryWorkspace api={api} />
        <Show when={dialog()}>{(render) => <box position="absolute" top={0} left={0} width="100%">{render()()}</box>}</Show>
      </OpencodeKeymapProvider>
    )
  }
  const app = await testRender(
    () => (
      <SDKProvider
        url="http://server"
        directory="/home/operator"
        fetch={fetcher}
        headers={{ authorization: "Bearer test" }}
        events={eventSource()}
      >
        <Harness />
      </SDKProvider>
    ),
    { width: 120, height: 40 },
  )
  return {
    app,
    calls,
    async filter(key: string) {
      app.mockInput.pressKey("p")
      await until(async () => (await captureFrame(app)).includes("Filter global memory"))
      if (key === "A") {
        app.mockInput.pressKey("j")
        app.mockInput.pressKey("j")
      }
      if (key === "B") app.mockInput.pressKey("j")
      app.mockInput.pressEnter()
      await app.renderOnce()
      await Bun.sleep(5)
    },
  }
}
test("Navigator opens globally with an empty registry and retains SDK headers without discovering projects", async () => {
  const view = await setup()
  await until(async () => (await captureFrame(view.app)).includes("All authorized origins"))
  expect(view.calls.some((call) => call.url.pathname.endsWith("/projects"))).toBeFalse()
  expect(view.calls.find((call) => call.url.pathname.endsWith("/explorer"))?.body?.context).toEqual({ scope: "global" })
  expect(view.calls.every((call) => new Headers(call.init?.headers).get("authorization") === "Bearer test")).toBeTrue()
  expect(view.calls.every((call) => call.url.searchParams.get("directory") === "/home/operator")).toBeTrue()
  view.app.renderer.destroy()
  expect(view.calls.every((call) => call.init?.signal?.aborted)).toBeTrue()
})
test("project selection filters the global view and late responses cannot replace the latest filter", async () => {
  const previous = deferred()
  const view = await setup((url, init) => {
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    if (url.pathname.endsWith("/explorer") && body?.filter?.projectKeys?.[0] === "A") return previous.promise
  })
  await until(async () => (await captureFrame(view.app)).includes("All authorized origins"))
  await view.filter("A")
  await until(async () =>
    view.calls.some((call) => JSON.stringify(call.body?.filter) === JSON.stringify({ projectKeys: ["A"] })),
  )
  await view.filter("B")
  await until(async () =>
    view.calls.some((call) => JSON.stringify(call.body?.filter) === JSON.stringify({ projectKeys: ["B"] })),
  )
  previous.resolve(
    Response.json({
      nodes: [{ id: "stale", content: "STALE A", scope: "global", kind: "fact", createdAt: "now", updatedAt: "now" }],
      edges: [],
      revision: "old",
      truncated: false,
    }),
  )
  await view.app.renderOnce()
  expect((await captureFrame(view.app))).not.toContain("STALE A")
  expect(
    view.calls.filter((call) => JSON.stringify(call.body?.filter) === JSON.stringify({ projectKeys: ["A"] }))[0]?.init
      ?.signal?.aborted,
  ).toBeTrue()
  expect(view.calls.every((call) => call.url.searchParams.get("directory") === "/home/operator")).toBeTrue()
  view.app.renderer.destroy()
})
test("closing the global Navigator aborts an outstanding status read", async () => {
  const response = deferred()
  const view = await setup((url) => (url.pathname.endsWith("/status") ? response.promise : undefined))
  await until(async () => view.calls.some((call) => call.url.pathname.endsWith("/status")))
  view.app.renderer.destroy()
  expect(view.calls.every((call) => call.init?.signal?.aborted)).toBeTrue()
  response.resolve(Response.json(navigator))
})
