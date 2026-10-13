/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createDefaultOpenTuiKeymap } from "@opentui/keymap/opentui"
import { testRender, useRenderer } from "@opentui/solid"
import { createSignal, Show, type JSX } from "solid-js"
import { SDKProvider, useSDK } from "../../../src/context/sdk"
import { OpencodeKeymapProvider } from "../../../src/keymap"
import { MemoryWorkspace } from "../../../src/feature-plugins/positronic/memory/workspace"
import type { NavigatorStatus, GraphOperation } from "../../../src/feature-plugins/positronic/memory/types"
import { eventSource } from "../../fixture/tui-sdk"
import { Fixtures } from "./__fixtures__"

const roots = ["/tmp/projeto São Paulo", "/tmp/project-b"]
const navigator = (index: number): NavigatorStatus => ({
  projectKey: `project-${index}`,
  projectRoot: roots[index],
  backend: "sqlite",
  graphState: "published",
  graphRevision: `graph-${index}`,
  settingsRevision: `settings-${index}`,
  dreamEnabled: false,
  coordinatorActive: false,
  running: false,
  eligibility: { state: "pending", pending: index + 1, recent: 0, active: 0, limited: false },
  budget: { maxBatches: 2, maxAnalysisCalls: 2, maxDurationMs: 1000 },
})
const operation = (index: number): GraphOperation => ({
  operationID: `operation-${index}`,
  projectKey: `project-${index}`,
  action: "update",
  base: { version: 1, revision: `graph-${index}` },
  state: "running",
  phase: "processing",
  totalSources: 3,
  processed: index + 1,
  batches: 0,
  analysisCalls: 0,
  tokens: 0,
  cost: 0,
  unmeteredAnalyses: 0,
  degraded: false,
  budget: navigator(index).budget,
  maxInputChars: 1000,
  maxOutputTokens: 1000,
  createdAt: "now",
  resumable: false,
  discarded: false,
  auditFailed: false,
  cleanupPending: false,
})
async function until(predicate: () => boolean) {
  for (let i = 0; i < 200; i++) {
    if (predicate()) return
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

async function setup(
  options: {
    directory?: string
    failure?: { status: number; message: string }
    override?: (url: URL, init?: RequestInit) => Promise<Response> | undefined
    polling?: boolean
  } = {},
) {
  const calls: { url: URL; init?: RequestInit }[] = []
  let confirm: Parameters<TuiPluginApi["ui"]["DialogConfirm"]>[0] | undefined
  const fetcher = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    calls.push({ url, init })
    const overridden = options.override?.(url, init)
    if (overridden) return overridden
    if (url.pathname.endsWith("/projects"))
      return Response.json({
        items: Fixtures.makeItems(
          roots.map((root, index) => ({
            displayName: `Project ${index}`,
            projectKey: `project-${index}`,
            projectRoot: root,
            open: index === 1,
          })),
        ),
      })
    const index = roots.indexOf(url.searchParams.get("directory") ?? "")
    if (index < 0 || options.failure)
      return Response.json(
        { message: options.failure?.message ?? "Memory requires a registered project capsule" },
        {
          status: options.failure?.status ?? 400,
        },
      )
    if (url.pathname.endsWith("/status"))
      return Response.json({
        ...navigator(index),
        ...(options.polling ? { running: true, operation: operation(index) } : {}),
      })
    if (url.pathname.endsWith("/explorer"))
      return Response.json({
        nodes: [
          {
            id: `node-${index}`,
            content: `Only project ${index}`,
            kind: "fact",
            scope: "project",
            projectKey: `project-${index}`,
            revision: `node-r${index}`,
            createdAt: "now",
            updatedAt: "now",
          },
        ],
        edges: [],
        revision: `graph-${index}`,
        truncated: false,
      })
    if (url.pathname.includes("/operations/")) return Response.json(operation(index))
    if (url.pathname.endsWith("/settings")) return Response.json({ projectKey: `project-${index}`, auditFailed: false })
    if (url.pathname.endsWith("/operate")) return Response.json({ operationID: `operation-${index}` })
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
        dialog: {
          get open() {
            return !!dialog()
          },
          get depth() {
            return dialog() ? 1 : 0
          },
          clear: () => setDialog(undefined),
          replace: (render: () => JSX.Element) => setDialog(() => render),
        },
        DialogConfirm: (props: Parameters<TuiPluginApi["ui"]["DialogConfirm"]>[0]) => {
          confirm = props
          return <text>{props.title}</text>
        },
      },
    } as unknown as TuiPluginApi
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
        url="http://server"
        directory={options.directory ?? "/home/operator"}
        fetch={fetcher}
        headers={{ authorization: "Bearer test" }}
        events={eventSource()}
      >
        <Harness />
      </SDKProvider>
    ),
    { width: 120, height: 40 },
  )
  async function choose(index: number) {
    app.mockInput.pressKey("p")
    await until(() => app.captureCharFrame().includes("Project 0"))
    if (index === 1) app.mockInput.pressKey("j")
    app.mockInput.pressEnter()
  }
  return {
    app,
    calls,
    choose,
    get confirm() {
      return confirm
    },
  }
}

test("global TUI selects registered memory explicitly; open registry state does not choose a project", async () => {
  const view = await setup()
  try {
    await until(() => view.app.captureCharFrame().includes("registered project capsule"))
    expect(view.calls).toHaveLength(1)
    view.app.mockInput.pressKey("c")
    view.app.mockInput.pressKey(" ")
    await view.app.renderOnce()
    expect(view.app.captureCharFrame()).toContain("registered project capsule")
    expect(view.calls).toHaveLength(1)
    await view.choose(0)
    await until(() => view.app.captureCharFrame().includes("Only project 0"))
    expect(view.app.captureCharFrame()).toContain(roots[0])
    expect(
      view.calls.some((call) => call.url.pathname.endsWith("/operate") || call.url.pathname.endsWith("/settings")),
    ).toBeFalse()
    view.app.mockInput.pressKey(" ")
    await until(() => view.calls.some((call) => call.url.pathname.endsWith("/settings")))
    await view.app.renderOnce()
    await until(() => !view.app.captureCharFrame().includes("Working…"))
    view.app.mockInput.pressKey("u")
    await until(() => !!view.confirm)
    view.confirm?.onConfirm?.()
    await until(() => view.calls.some((call) => call.url.pathname.includes("/operations/")))
    const memory = view.calls.filter((call) => !call.url.pathname.endsWith("/projects")).slice(1)
    expect(memory.every((call) => call.url.searchParams.get("directory") === roots[0])).toBeTrue()
    expect(
      view.calls.every((call) => new Headers(call.init?.headers).get("authorization") === "Bearer test"),
    ).toBeTrue()
    const settings = memory.find((call) => call.url.pathname.endsWith("/settings"))!
    expect(JSON.parse(String(settings.init?.body))).toMatchObject({
      projectKey: "project-0",
      expectedRevision: "settings-0",
    })
    const operate = memory.find((call) => call.url.pathname.endsWith("/operate"))!
    expect(JSON.parse(String(operate.init?.body))).toMatchObject({
      projectKey: "project-0",
      confirmation: { projectKey: "project-0", revision: "graph-0" },
    })
  } finally {
    view.app.renderer.destroy()
  }
})

test("late graph and polling responses from the previous project cannot replace the selected project", async () => {
  const graph = deferred()
  const poll = deferred()
  const view = await setup({
    directory: roots[0],
    polling: true,
    override: (url) => {
      if (url.searchParams.get("directory") !== roots[0]) return
      if (url.pathname.endsWith("/explorer")) return graph.promise
      if (url.pathname.includes("/operations/")) return poll.promise
    },
  })
  try {
    await until(() => view.calls.some((call) => call.url.pathname.includes("/operations/")))
    const previous = view.calls.slice()
    await view.choose(1)
    await until(() => view.app.captureCharFrame().includes("Only project 1"))
    const count = view.calls.length
    graph.resolve(
      Response.json({ nodes: [{ id: "late", content: "Stale graph" }], edges: [], revision: "old", truncated: false }),
    )
    poll.resolve(Response.json({ ...operation(0), state: "success", phase: "Stale operation" }))
    await Bun.sleep(10)
    await view.app.renderOnce()
    const screen = view.app.captureCharFrame()
    expect(screen).toContain("Project project-1")
    expect(screen).toContain("Only project 1")
    expect(screen).not.toContain("Stale")
    expect(previous.every((call) => call.init?.signal?.aborted)).toBeTrue()
    expect(view.calls.slice(count).every((call) => call.url.searchParams.get("directory") === roots[1])).toBeTrue()
    expect(
      view.calls.some((call) => call.url.pathname.endsWith("/operate") || call.url.pathname.endsWith("/settings")),
    ).toBeFalse()
  } finally {
    view.app.renderer.destroy()
  }
})

test("late status errors after switching cannot overwrite current project diagnostics", async () => {
  const pending = deferred()
  const view = await setup({
    directory: roots[0],
    override: (url) =>
      url.pathname.endsWith("/status") && url.searchParams.get("directory") === roots[0] ? pending.promise : undefined,
  })
  try {
    await until(() => view.calls.length === 1)
    await view.choose(1)
    await until(() => view.app.captureCharFrame().includes("Only project 1"))
    pending.resolve(Response.json({ message: "Stale status error" }, { status: 503 }))
    await Bun.sleep(10)
    await view.app.renderOnce()
    expect(view.app.captureCharFrame()).toContain("Only project 1")
    expect(view.app.captureCharFrame()).not.toContain("Stale status error")
  } finally {
    view.app.renderer.destroy()
  }
})

test("missing status keeps distinct server and network errors visible when actions are attempted", async () => {
  for (const failure of [
    { status: 403, message: "memory_retrieve denied" },
    { status: 400, message: "Project is not registered" },
    { status: 503, message: "Storage unavailable" },
  ]) {
    const view = await setup({ directory: roots[0], failure })
    try {
      await until(() => view.app.captureCharFrame().includes(failure.message))
      for (const key of ["c", "u", "d", "r", " "]) view.app.mockInput.pressKey(key)
      await view.app.renderOnce()
      expect(view.app.captureCharFrame()).toContain(`${failure.status}: ${failure.message}`)
      expect(view.app.captureCharFrame()).not.toContain("Retry after reconnecting")
      expect(view.calls).toHaveLength(1)
    } finally {
      view.app.renderer.destroy()
    }
  }
  const view = await setup({ override: () => Promise.reject(new Error("Connection refused")) })
  try {
    await until(() => view.app.captureCharFrame().includes("Connection refused"))
    view.app.mockInput.pressKey("c")
    await view.app.renderOnce()
    expect(view.app.captureCharFrame()).toContain("Connection refused")
  } finally {
    view.app.renderer.destroy()
  }
})
