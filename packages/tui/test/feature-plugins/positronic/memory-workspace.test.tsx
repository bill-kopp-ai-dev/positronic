/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createDefaultOpenTuiKeymap } from "@opentui/keymap/opentui"
import { testRender, useRenderer } from "@opentui/solid"
import { createSignal, Show, type JSX } from "solid-js"
import { OpencodeKeymapProvider } from "../../../src/keymap"
import { MemoryWorkspace } from "../../../src/feature-plugins/positronic/memory/workspace"
import { layout } from "../../../src/feature-plugins/positronic/memory/layout"
import { clip } from "../../../src/feature-plugins/positronic/memory/presentation"
import type {
  MemoryNode,
  MemoryEdge,
  NavigatorStatus,
  Subgraph,
} from "../../../src/feature-plugins/positronic/memory/types"
import { Fixtures } from "./__fixtures__"

type PromptProps = Parameters<TuiPluginApi["ui"]["DialogPrompt"]>[0]
type ConfirmProps = Parameters<TuiPluginApi["ui"]["DialogConfirm"]>[0]
const node = (id: string, content = id, projectKey = "server-project"): MemoryNode => ({
  id,
  content,
  scope: "global",
  contributions: [],
  kind: "fact",
  createdAt: "2026-10-12T00:00:00Z",
  updatedAt: "2026-10-12T00:00:00Z",
  revision: "r1",
})
const status = (graphState: "published" | "absent" = "published"): NavigatorStatus => ({
  version: 3,
  target: "global",
  sourceFingerprint: "sources-r1",
  backend: "sqlite",
  graphState,
  graphRevision: "graph-r1",
  dreamEnabled: true,
  settingsRevision: "settings-r1",
  viewFilters: { projectKeys: ["server-project"], withoutProject: true },
  sourceSelection: { version: 1, excludeProjectKeys: [], includeGlobal: true },
  coverage: {
    version: 1,
    sources: 7,
    pending: 2,
    recent: 1,
    active: 0,
    unavailable: 1,
    empty: 1,
    consolidated: 2,
    limited: false,
  },
  coordinatorActive: false,
  running: false,
  nextAutomaticCheckAt: "later",
  lastCheckedAt: "now",
  lastSuccessfulUpdateAt: "yesterday",
  eligibility: { state: "pending", pending: 2, recent: 1, active: 0, limited: false },
  budget: { maxBatches: 4, maxAnalysisCalls: 5, maxDurationMs: 60000, maxInputChars: 1000, maxOutputTokens: 1000 },
})
const graph: Subgraph = {
  nodes: [node("a", "Alpha"), node("b", "Beta"), node("isolated", "Isolated")],
  edges: [{ sourceID: "a", targetID: "b", relation: "mentions" } satisfies MemoryEdge],
  revision: "graph-r1",
  authorizedTotal: 3,
  filteredTotal: 3,
  truncated: false,
}

async function until(predicate: () => boolean | Promise<boolean>) {
  for (let i = 0; i < 2000; i++) {
    if (await predicate()) return
    await Bun.sleep(1)
  }
  throw new Error("observable condition not reached")
}

async function setup(
  options: {
    absent?: boolean
    deferredOperation?: boolean
    resumable?: boolean
    narrow?: boolean
    emptyCreate?: boolean
    unavailable?: boolean
    size?: { width: number; height: number }
    renderDialogs?: boolean
    graph?: Subgraph
    request?: (path: string, body?: Record<string, unknown>) => Promise<Response> | undefined
    /** Permite trocar o status retornado por chamadas apos o setup inicial. */
    swapStatus?: (target: NavigatorStatus) => void
  } = {},
) {
  const calls: {
    path: string
    directory: string | null
    body?: Record<string, unknown>
    signal?: AbortSignal | null
  }[] = []
  let currentStatus = status(options.absent ? "absent" : "published")
  if (options.emptyCreate)
    currentStatus.eligibility = { state: "none", pending: 0, recent: 0, active: 0, limited: false }
  if (options.resumable) {
    currentStatus = {
      ...currentStatus,
      operation: {
        operationID: "previous-operation",
        version: 3,
        target: "global",
        action: "recreate",
        base: {
          version: 2,
          target: "global",
          schemaVersion: 3,
          backend: "sqlite",
          revision: currentStatus.graphRevision,
        },
        state: "partial",
        phase: "processing",
        totalSources: 4,
        processed: 2,
        batches: 1,
        analysisCalls: 1,
        budget: currentStatus.budget,
        createdAt: "now",
        resumable: true,
        auditFailed: false,
      },
    }
  }
  let operationState: "running" | "success" | "partial" = options.deferredOperation ? "running" : "success"
  let promptProps: PromptProps | undefined
  let confirmProps: ConfirmProps | undefined
  const values = new Map<string, unknown>()
  const navigations: string[] = []
  let onClose: (() => void) | undefined
  function Harness() {
    const renderer = useRenderer()
    const [dialog, setDialog] = createSignal<(() => JSX.Element) | undefined>()
    const close = () => {
      setDialog(undefined)
      promptProps = undefined
      confirmProps = undefined
      const callback = onClose
      onClose = undefined
      callback?.()
    }
    const api = {
      ...Fixtures.api,
      renderer,
      route: {
        current: { name: "memory-navigator", params: { projectKey: "server-project" } },
        navigate(name: string) {
          navigations.push(name)
        },
      },
      kv: { get: (key: string) => values.get(key), set: (key: string, value: unknown) => values.set(key, value) },
      ui: {
        ...Fixtures.api.ui,
        dialog: {
          get open() {
            return !!dialog()
          },
          get depth() {
            return dialog() ? 1 : 0
          },
          clear: close,
          replace: (render: () => JSX.Element, onDismiss: () => void) => {
            onClose = onDismiss
            setDialog(() => render)
          },
        },
        DialogPrompt: (props: PromptProps) => {
          promptProps = props
          return options.renderDialogs ? (
            <box flexDirection="column">
              <text>{props.title}</text>
              {props.description?.()}
              <text>Confirmation input</text>
            </box>
          ) : (
            <text>{props.title}</text>
          )
        },
        DialogConfirm: (props: ConfirmProps) => {
          confirmProps = props
          return options.renderDialogs ? (
            <box flexDirection="column">
              <text>{props.title}</text>
              <text>{props.message}</text>
              <text>Cancel · Confirm</text>
            </box>
          ) : (
            <text>{props.title}</text>
          )
        },
      },
      request: async (path: string, init?: RequestInit) => {
        const url = new URL(path, "http://navigator")
        path = url.pathname
        const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined
        calls.push({ path, directory: url.searchParams.get("directory"), body, signal: init?.signal })
        const overridden = options.request?.(path, body)
        if (overridden) return overridden
        if (path.endsWith("/projects"))
          return Response.json({
            items: Fixtures.makeItems([
              {
                displayName: "Server project",
                projectKey: "server-project",
                projectRoot: "/tmp/server-project",
                open: true,
              },
            ]),
          })
        if (path.endsWith("memory/navigator/status")) return Response.json(currentStatus)
        if (path.endsWith("memory/explorer"))
          return Response.json(
            options.emptyCreate
              ? { ...graph, nodes: [], edges: [], authorizedTotal: 0, filteredTotal: 0 }
              : (options.graph ?? graph),
          )
        if (path.endsWith("memory/graph/operate")) return Response.json({ operationID: "operation-1" })
        if (path.endsWith("memory/graph/operations/operation-1")) {
          if (options.emptyCreate && operationState === "success")
            currentStatus = { ...currentStatus, graphState: "published", graphRevision: "empty-r1" }
          return Response.json({
            operationID: "operation-1",
            projectKey: "server-project",
            action: "create",
            base: { version: 1, revision: "graph-r1" },
            state: operationState,
            phase: operationState === "success" ? "complete" : "processing",
            totalSources: options.emptyCreate ? 0 : 3,
            processed: options.emptyCreate ? 0 : operationState === "success" ? 3 : 1,
            batches: options.emptyCreate ? 0 : 1,
            analysisCalls: options.emptyCreate ? 0 : 1,
            budget: currentStatus.budget,
            createdAt: "now",
            resumable: operationState === "partial",
            result: operationState === "success" ? "published" : undefined,
            auditFailed: false,
          })
        }
        if (path.endsWith("dream/global/settings")) {
          currentStatus = {
            ...currentStatus,
            dreamEnabled: body?.dreamEnabled as boolean,
            settingsRevision: "settings-r2",
          }
          return Response.json({
            projectKey: "server-project",
            dreamEnabled: currentStatus.dreamEnabled,
            settingsRevision: "settings-r2",
            auditFailed: false,
          })
        }
        throw new Error(`Unexpected request: ${url}`)
      },
    } as unknown as TuiPluginApi
    return (
      <OpencodeKeymapProvider keymap={createDefaultOpenTuiKeymap(renderer)}>
        <MemoryWorkspace api={api} />
        <Show when={dialog()}>
          {(render) =>
            options.renderDialogs ? (
              <box
                position="absolute"
                top={Math.floor((options.size?.height ?? 24) / 4)}
                left={1}
                width={(options.size?.width ?? 80) - 2}
                backgroundColor={Fixtures.api.theme.current.backgroundPanel}
              >
                {render()()}
              </box>
            ) : (
              render()()
            )
          }
        </Show>
      </OpencodeKeymapProvider>
    )
  }
  const app = await testRender(
    () => <Harness />,
    options.size ?? (options.narrow ? { width: 80, height: 24 } : { width: 120, height: 40 }),
  )
  await until(() => calls.some((call) => call.path.endsWith("memory/navigator/status")))
  await until(() =>
    app
      .captureCharFrame()
      .includes(
        options.unavailable
          ? "storage unavailable/incompatible"
          : options.absent
            ? "No published global graph"
            : "Global memory",
      ),
  )
  await app.renderOnce()
  return {
    app,
    calls,
    navigations,
    async filter(index: number) {
      app.mockInput.pressKey("p")
      await until(() => app.captureCharFrame().includes("Filter global memory"))
      for (let i = 0; i < index; i++) app.mockInput.pressKey("j")
      app.mockInput.pressEnter()
      await until(() => !app.captureCharFrame().includes("Filter global memory"))
      await Bun.sleep(5)
    },
    setOperationState(value: typeof operationState) {
      operationState = value
    },
    swapStatus(target: NavigatorStatus) {
      options.swapStatus?.(target)
      currentStatus = target
    },
    get prompt() {
      return promptProps
    },
    get confirm() {
      return confirmProps
    },
    async answer(value: string | boolean) {
      await until(() => !!promptProps || !!confirmProps)
      if (typeof value === "string") promptProps?.onConfirm?.(value)
      else if (value) confirmProps?.onConfirm?.()
      else {
        promptProps?.onCancel?.()
        confirmProps?.onCancel?.()
      }
      await app.renderOnce()
    },
  }
}

test("opening Navigator reads status and the published graph without starting an operation", async () => {
  const view = await setup()
  const paths = view.calls.map((call) => call.path)
  expect(paths).toContain("/experimental/positronic/memory/navigator/status")
  expect(paths).toContain("/experimental/positronic/memory/explorer")
  expect(paths.some((path) => path.endsWith("memory/graph/operate"))).toBeFalse()
  expect(paths.some((path) => path.includes("dream/run") || path.includes("suggestions"))).toBeFalse()
  expect(view.app.captureCharFrame()).toContain("[List]")
  expect(view.app.captureCharFrame()).toContain("Isolated")
  expect(
    view.calls.filter((call) => !call.path.endsWith("/projects")).every((call) => call.directory === null),
  ).toBeTrue()
  view.app.renderer.destroy()
  expect(view.calls.every((call) => call.signal?.aborted)).toBeTrue()
})

test("absent graph stays read-only and Dream toggle uses settings revision CAS", async () => {
  const view = await setup({ absent: true })
  expect(view.calls.some((call) => call.path.endsWith("memory/explorer"))).toBeFalse()
  expect(view.app.captureCharFrame()).toContain("No published global graph")
  view.app.mockInput.pressKey(" ")
  await until(() => view.calls.some((call) => call.path.endsWith("dream/global/settings")))
  expect(view.calls.find((call) => call.path.endsWith("dream/global/settings"))?.body).toEqual({
    version: 3,
    target: "global",
    dreamEnabled: false,
    expectedRevision: "settings-r1",
  })
  view.app.renderer.destroy()
})

test("create action confirms project and budget then polls operation progress", async () => {
  const view = await setup()
  view.app.mockInput.pressKey("c")
  await until(() => !!view.confirm)
  expect(view.confirm?.message).toContain("global agent memory")
  expect(view.confirm?.message).toContain("5 analysis calls")
  await view.answer(true)
  await until(() => view.calls.some((call) => call.path.endsWith("memory/graph/operate")))
  const request = view.calls.find((call) => call.path.endsWith("memory/graph/operate"))
  expect(request?.body).toMatchObject({
    action: "create",
    version: 3,
    target: "global",
    sourceFingerprint: "sources-r1",
    expectedRevision: "graph-r1",
  })
  await until(() => view.calls.some((call) => call.path.endsWith("memory/graph/operations/operation-1")))
  view.app.renderer.destroy()
})

test("create without sources refreshes the absent graph to a published empty graph", async () => {
  const view = await setup({ absent: true, emptyCreate: true })
  expect(view.app.captureCharFrame()).toContain("graph absent")
  expect(view.app.captureCharFrame()).toContain("[c] Create memory")
  view.app.mockInput.pressKey("c")
  await view.answer(true)
  await until(() => view.calls.some((call) => call.path.endsWith("memory/explorer")))
  await until(async () => {
    await view.app.renderOnce()
    return view.app.captureCharFrame().includes("Graph initialized, no authorized evidence")
  })
  const frame = view.app.captureCharFrame()
  expect(frame).toContain("graph published")
  expect(frame).not.toContain("[c] Create memory")
  expect(frame).toContain("Graph initialized, no authorized evidence")
  expect(frame).toContain("0 sources")
  expect(frame).toContain("published")
  view.app.renderer.destroy()
})

test("archive recovers unavailable status and exposes manual creation without automatic writes", async () => {
  let unavailable = true
  const view = await setup({
    absent: true,
    emptyCreate: true,
    unavailable: true,
    request: (path) => {
      if (path.endsWith("/status") && unavailable)
        return Promise.resolve(Response.json({ message: "legacy storage", reason: "io" }, { status: 503 }))
      if (path.endsWith("/admin/archive")) {
        unavailable = false
        return Promise.resolve(Response.json({ archive: "/server/memory.test.bak", renamed: ["graph.json"] }))
      }
      return undefined
    },
  })
  expect(view.app.captureCharFrame()).toContain("Shift+A archive legacy storage")
  view.app.mockInput.pressKey("A", { shift: true })
  await until(() => !!view.confirm)
  expect(view.confirm?.message).toContain("does not create a graph")
  await view.answer(true)
  await until(() => view.app.captureCharFrame().includes("No published global graph"))
  expect(view.calls.some((call) => call.path.endsWith("/operate"))).toBeFalse()
  // Archive banner must not be pinned to the footer once status recovers.
  expect(view.app.captureCharFrame()).not.toContain("Archived 1 entries")
  view.app.mockInput.pressKey("c")
  await view.answer(true)
  await until(() => view.app.captureCharFrame().includes("graph published"))
  expect(view.calls.find((call) => call.path.endsWith("/operate"))?.body?.action).toBe("create")
  view.app.renderer.destroy()
})

test("Enter without a visible selection explains the gap instead of silently failing", async () => {
  const view = await setup({ graph: { ...graph, nodes: [], edges: [], authorizedTotal: 0, filteredTotal: 0 } })
  view.app.mockInput.pressEnter()
  await until(() => view.app.captureCharFrame().includes("Nothing selected to inspect"))
  expect(view.calls.some((call) => call.path.endsWith("/operate"))).toBeFalse()
  view.app.renderer.destroy()
})

test("p without an available origin list reports that the picker is unavailable", async () => {
  const view = await setup({
    request: (path) =>
      path.endsWith("memory/navigator/status")
        ? Promise.resolve(Response.json({ ...status(), viewFilters: undefined }))
        : undefined,
  })
  view.app.mockInput.pressKey("p")
  await until(() => view.app.captureCharFrame().includes("Authorized origin list unavailable"))
  expect(view.app.captureCharFrame()).not.toContain("Filter global memory")
  view.app.renderer.destroy()
})

test("navigation shortcuts stay silent when no nodes are visible", async () => {
  const view = await setup({ graph: { ...graph, nodes: [], edges: [], authorizedTotal: 0, filteredTotal: 0 } })
  const statusBefore = view.calls.filter((call) => call.path.endsWith("memory/navigator/status")).length
  view.app.mockInput.pressKey("j")
  view.app.mockInput.pressKey("k")
  view.app.mockInput.pressKey("]")
  view.app.mockInput.pressKey("[")
  await Bun.sleep(20)
  expect(view.calls.filter((call) => call.path.endsWith("memory/navigator/status")).length).toBe(statusBefore)
  expect(view.app.captureCharFrame()).not.toContain("page 2")
  view.app.renderer.destroy()
})

test("r manually forces a full reconstruction with confirmation even without pending changes", async () => {
  const view = await setup({ narrow: true })
  view.swapStatus({ ...status(), eligibility: { state: "none", pending: 0, recent: 0, active: 0, limited: false } })
  expect(view.app.captureCharFrame()).toContain("r rebuild")
  view.app.mockInput.pressKey("r")
  await until(() => !!view.prompt)
  expect(view.prompt?.title).toBe("Rebuild global memory")
  expect(view.prompt?.description).toBeDefined()
  await view.answer("RECREATE GLOBAL MEMORY")
  await until(() => view.calls.some((call) => call.path.endsWith("/operate")))
  expect(view.calls.find((call) => call.path.endsWith("/operate"))?.body).toMatchObject({
    action: "recreate",
    target: "global",
    confirmation: { action: "recreate", acknowledgement: "RECREATE GLOBAL MEMORY", revision: "graph-r1" },
  })
  expect(view.calls.find((call) => call.path.endsWith("/operate"))?.body?.resumeOperationID).toBeUndefined()
  view.app.renderer.destroy()
})

test("delete requires the exact global acknowledgement and sends a graph revision confirmation", async () => {
  const view = await setup()
  view.app.mockInput.pressKey("d")
  await until(() => !!view.prompt)
  await view.answer("wrong-project")
  expect(view.calls.some((call) => call.path.endsWith("memory/graph/operate"))).toBeFalse()
  view.app.mockInput.pressKey("d")
  await until(() => !!view.prompt)
  await view.answer("DELETE GLOBAL MEMORY")
  await until(() => view.calls.some((call) => call.path.endsWith("memory/graph/operate")))
  expect(view.calls.find((call) => call.path.endsWith("memory/graph/operate"))?.body).toMatchObject({
    action: "delete",
    confirmation: { action: "delete", acknowledgement: "DELETE GLOBAL MEMORY", revision: "graph-r1" },
  })
  view.app.renderer.destroy()
})

test("recreate offers contextual continuation of a resumable partial operation", async () => {
  const view = await setup({ resumable: true })
  view.app.mockInput.pressKey("r")
  await until(() => !!view.prompt)
  expect(view.prompt?.title).toContain("recreate was interrupted")
  await view.answer("continue")
  await until(() => !!view.prompt)
  await view.answer("RECREATE GLOBAL MEMORY")
  await until(() => view.calls.some((call) => call.path.endsWith("memory/graph/operate")))
  expect(view.calls.find((call) => call.path.endsWith("memory/graph/operate"))?.body).toMatchObject({
    action: "recreate",
    resumeOperationID: "previous-operation",
  })
  view.app.renderer.destroy()
})

test("a changed global snapshot after confirmation rejects submission", async () => {
  const view = await setup()
  view.app.mockInput.pressKey("c")
  await until(() => !!view.confirm)
  view.swapStatus({ ...status(), graphRevision: "graph-r2" })
  await view.answer(true)
  await until(async () => {
    await view.app.renderOnce()
    return view.app.captureCharFrame().includes("snapshot changed")
  })
  expect(view.calls.some((call) => call.path.endsWith("memory/graph/operate"))).toBeFalse()
  view.app.renderer.destroy()
})

test("Shift+R refreshes Navigator state even while another action is in flight", async () => {
  const view = await setup({ deferredOperation: true })
  // Inicia um c que ficara aguardando o polling terminar; enquanto isso
  // o operador pressiona R para inspecionar o status mais recente.
  view.app.mockInput.pressKey("c")
  await until(() => !!view.confirm)
  await view.answer(true)
  await until(() => view.calls.some((call) => call.path.endsWith("memory/graph/operate")))
  const beforeRefresh = view.calls.filter((call) => call.path.endsWith("memory/navigator/status")).length
  view.app.mockInput.pressKey("R", { shift: true })
  // O R precisa disparar um novo fetch em /status, sem esperar a operacao terminar.
  await until(() => view.calls.filter((call) => call.path.endsWith("memory/navigator/status")).length > beforeRefresh)
  view.app.renderer.destroy()
})

test("operation polling keeps status in sync after the operation reaches a terminal state", async () => {
  const view = await setup({ deferredOperation: true })
  view.app.mockInput.pressKey("c")
  await until(() => !!view.confirm)
  await view.answer(true)
  await until(() => view.calls.some((call) => call.path.endsWith("memory/graph/operate")))
  const beforeTerminal = view.calls.filter((call) => call.path.endsWith("memory/navigator/status")).length
  // O polling ainda esta em "running"; forca o termino com sucesso e garante
  // que o /status foi lido pelo menos mais uma vez apos o termino.
  view.setOperationState("success")
  await until(() => view.calls.filter((call) => call.path.endsWith("memory/navigator/status")).length > beforeTerminal)
  view.app.renderer.destroy()
})

test("graph layout remains bounded in narrow terminals", () => {
  const result = layout(graph.nodes, graph.edges, "a", 72, 12)
  expect(result.compact).toBeTrue()
})

test("published graph stays navigable on a narrow terminal", async () => {
  const view = await setup({ narrow: true })
  view.app.mockInput.pressKey("v")
  await until(() => view.app.captureCharFrame().includes("Compact view"))
  expect(view.app.captureCharFrame()).toContain("Compact view")
  expect(view.app.captureCharFrame()).toContain("Alpha")
  view.app.renderer.destroy()
})

function deferred() {
  let resolve!: (value: Response) => void
  const promise = new Promise<Response>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

test("authorized origin picker filters reads while destructive actions keep a global target", async () => {
  const view = await setup()
  await view.filter(2)
  await until(() =>
    view.calls.some(
      (call) => JSON.stringify(call.body?.filter) === JSON.stringify({ projectKeys: ["server-project"] }),
    ),
  )
  expect(view.calls.some((call) => call.path.endsWith("/projects") || call.path.endsWith("/open"))).toBeFalse()
  view.app.mockInput.pressKey("d")
  await until(() => !!view.prompt)
  expect(view.prompt?.title).toContain("global agent memory")
  view.app.mockInput.pressKey("r")
  view.app.mockInput.pressKey(" ")
  expect(view.calls.some((call) => call.path.endsWith("/settings"))).toBeFalse()
  await view.answer("DELETE GLOBAL MEMORY")
  await until(() => view.calls.some((call) => call.path.endsWith("/operate")))
  expect(view.calls.find((call) => call.path.endsWith("/operate"))?.body).toMatchObject({
    target: "global",
    action: "delete",
  })
  expect(view.calls.find((call) => call.path.endsWith("/operate"))?.body).not.toHaveProperty("filter")
  view.app.renderer.destroy()
})

test("Escape closes the dialog before the route and releases a cancelled action", async () => {
  const view = await setup()
  view.app.mockInput.pressKey("d")
  await until(() => !!view.prompt)
  view.app.mockInput.pressEscape()
  await until(() => !view.prompt)
  expect(view.navigations).toEqual([])
  view.app.mockInput.pressKey("c")
  await until(() => !!view.confirm)
  await view.answer(false)
  expect(view.calls.some((call) => call.path.endsWith("/operate"))).toBeFalse()
  view.app.mockInput.pressEscape()
  await until(() => view.navigations.length === 1)
  expect(view.navigations).toEqual(["home"])
  view.app.renderer.destroy()
})

test("bounded pages keep filter and totals separate from visible counts", async () => {
  const view = await setup({
    request: (path, body) =>
      path.endsWith("/explorer")
        ? Promise.resolve(
            Response.json({
              ...graph,
              nodes: [node(body?.cursor ? "second" : "first")],
              edges: [],
              authorizedTotal: 40,
              filteredTotal: 24,
              truncated: !body?.cursor,
              nextCursor: body?.cursor ? undefined : "page-two",
            }),
          )
        : undefined,
  })
  await until(() => view.app.captureCharFrame().includes("1 nodes · 0 relations"))
  expect(view.app.captureCharFrame()).toContain("limited")
  view.app.mockInput.pressKey("i")
  await until(() => view.app.captureCharFrame().includes("filtered: 24"))
  expect(view.app.captureCharFrame()).toContain("1 visible nodes · 0 relations")
  expect(view.app.captureCharFrame()).toContain("7 sources")
  expect(view.app.captureCharFrame()).toContain("Partial page: yes")
  view.app.mockInput.pressEscape()
  await until(() => view.app.captureCharFrame().includes("[List]"))
  view.app.mockInput.pressKey("]")
  await until(() => view.app.captureCharFrame().includes("second"))
  const next = view.calls.find((call) => call.body?.cursor === "page-two")
  expect(next?.body).toMatchObject({ context: { scope: "global" }, filter: {}, nodeLimit: 15, edgeLimit: 20 })
  view.app.mockInput.pressKey("[")
  await until(() => view.app.captureCharFrame().includes("Selection: first"))
  view.app.renderer.destroy()
})

test("search debounces server reads, persists in the view and blocks graph shortcuts while typing", async () => {
  const view = await setup()
  const before = view.calls.filter((call) => call.path.endsWith("/explorer")).length
  view.app.mockInput.pressKey("/")
  await until(() => view.app.captureCharFrame().includes("Search:"))
  for (const key of "deploy") view.app.mockInput.pressKey(key)
  await Bun.sleep(100)
  expect(view.calls.filter((call) => call.path.endsWith("/explorer"))).toHaveLength(before)
  await until(() => view.calls.some((call) => JSON.stringify(call.body?.filter) === JSON.stringify({ text: "deploy" })))
  expect(view.calls.filter((call) => call.path.endsWith("/explorer"))).toHaveLength(before + 1)
  expect(view.calls.some((call) => call.path.endsWith("/operate"))).toBeFalse()
  view.app.mockInput.pressEnter()
  await until(() => !view.app.captureCharFrame().includes("Search:"))
  expect(view.app.captureCharFrame()).toContain("search: deploy")
  await view.filter(1)
  await until(() =>
    view.calls.some(
      (call) => JSON.stringify(call.body?.filter) === JSON.stringify({ text: "deploy", withoutProject: true }),
    ),
  )
  view.app.renderer.destroy()
})

test("slow polling stays single flight across filter changes and route cleanup", async () => {
  const response = deferred()
  const view = await setup({ request: (path) => (path.includes("/operations/") ? response.promise : undefined) })
  view.app.mockInput.pressKey("c")
  await view.answer(true)
  await until(() => view.calls.some((call) => call.path.includes("/operations/")))
  await view.filter(2)
  await Bun.sleep(1100)
  const polls = view.calls.filter((call) => call.path.includes("/operations/"))
  expect(polls).toHaveLength(1)
  expect(polls[0].signal?.aborted).toBeFalse()
  view.app.renderer.destroy()
  expect(polls[0].signal?.aborted).toBeTrue()
  const before = view.calls.length
  response.resolve(Response.json({ state: "success" }))
  await Bun.sleep(5)
  expect(view.calls).toHaveLength(before)
  expect(view.calls.some((call) => call.path.includes("/cancel"))).toBeFalse()
})

test("repeated refresh coalesces outstanding status and graph reads", async () => {
  const response = deferred()
  let slow = false
  const view = await setup({ request: (path) => (slow && path.endsWith("/status") ? response.promise : undefined) })
  slow = true
  const before = view.calls.filter((call) => call.path.endsWith("/status")).length
  for (let i = 0; i < 3; i++) view.app.mockInput.pressKey("R", { shift: true })
  await until(() => view.calls.filter((call) => call.path.endsWith("/status")).length > before)
  await Bun.sleep(10)
  expect(view.calls.filter((call) => call.path.endsWith("/status"))).toHaveLength(before + 1)
  response.resolve(Response.json(status()))
  await view.app.renderOnce()
  view.app.renderer.destroy()
})

test("filtered empty, initialized empty and incompatible storage have distinct explanations", async () => {
  const view = await setup({ graph: { ...graph, nodes: [], edges: [], authorizedTotal: 8, filteredTotal: 0 } })
  await view.filter(1)
  await until(() => view.app.captureCharFrame().includes("No results in this filter"))
  expect(view.app.captureCharFrame()).not.toContain("Graph initialized, no authorized evidence")
  view.app.renderer.destroy()
  const incompatible = await setup({
    request: (path) =>
      path.endsWith("/explorer")
        ? Promise.resolve(
            Response.json({ message: "preserved", reason: "io", code: "storage-incompatible" }, { status: 503 }),
          )
        : undefined,
  })
  await until(() => incompatible.app.captureCharFrame().includes("storage unavailable/incompatible"))
  expect(incompatible.app.captureCharFrame()).not.toContain("Alpha")
  incompatible.app.renderer.destroy()
})

test("authorized evidence details retain origin, source revision and contribution content", async () => {
  const supported: MemoryNode = {
    ...node("supported", "Shared concept"),
    contributions: [
      {
        content: "Authorized source statement",
        label: "Verified origin",
        evidence: {
          version: 1,
          id: "evidence-a",
          revision: "evidence-r1",
          sourceRevision: "transcript-r1",
          fingerprint: "f1",
          extractorVersion: "extractor-v1",
          observedAt: "2026-10-13T12:00:00Z",
          validity: "valid",
          access: { visibility: "project" },
          origin: {
            version: 1,
            kind: "session",
            id: "origin-a",
            projectKey: "project-a",
            sessionID: "session-a",
            resolution: "verified",
          },
        },
      },
    ],
  }
  const view = await setup({ graph: { ...graph, nodes: [supported], edges: [] }, size: { width: 140, height: 60 } })
  expect(view.app.captureCharFrame()).not.toContain("transcript-r1")
  view.app.mockInput.pressEnter()
  await until(() => view.app.captureCharFrame().includes("[Content]"))
  view.app.mockInput.pressTab()
  await until(() => view.app.captureCharFrame().includes("[Sources]"))
  expect(view.app.captureCharFrame()).toContain("Authorized source statement")
  expect(view.app.captureCharFrame()).not.toContain("transcript-r1")
  if (process.env.MEMORY_UX_CAPTURE_DIR)
    await Bun.write(`${process.env.MEMORY_UX_CAPTURE_DIR}/sources-140x60.txt`, view.app.captureCharFrame())
  view.app.mockInput.pressTab()
  await until(() => view.app.captureCharFrame().includes("Session: session-a"))
  expect(view.app.captureCharFrame()).toContain("Origin: project-a")
  expect(view.app.captureCharFrame()).toContain("transcript-r1")
  if (process.env.MEMORY_UX_CAPTURE_DIR)
    await Bun.write(`${process.env.MEMORY_UX_CAPTURE_DIR}/technical-140x60.txt`, view.app.captureCharFrame())
  view.app.renderer.destroy()
})

test("refresh shares a pending graph read and preserves the selected node", async () => {
  const response = deferred()
  let slow = false
  const view = await setup({ request: (path) => (slow && path.endsWith("/explorer") ? response.promise : undefined) })
  view.app.mockInput.pressKey("j")
  await until(() => view.app.captureCharFrame().includes("Selection: Beta"))
  slow = true
  const before = view.calls.filter((call) => call.path.endsWith("/explorer")).length
  view.app.mockInput.pressKey("R", { shift: true })
  await until(() => view.calls.filter((call) => call.path.endsWith("/explorer")).length > before)
  for (let i = 0; i < 3; i++) view.app.mockInput.pressKey("R", { shift: true })
  await Bun.sleep(10)
  expect(view.calls.filter((call) => call.path.endsWith("/explorer"))).toHaveLength(before + 1)
  response.resolve(Response.json(graph))
  await until(() => view.app.captureCharFrame().includes("Selection: Beta"))
  view.app.renderer.destroy()
})

test("changed source selection or budget invalidates a confirmed global action", async () => {
  for (const changed of [
    { ...status(), sourceFingerprint: "sources-r2" },
    { ...status(), budget: { ...status().budget, maxBatches: 1 } },
    { ...status(), settingsRevision: "settings-r2" },
  ]) {
    const view = await setup()
    view.app.mockInput.pressKey("c")
    await until(() => !!view.confirm)
    expect(view.confirm?.message).toContain("Global source selection")
    expect(view.confirm?.message).toContain("1000 input chars")
    view.swapStatus(changed)
    await view.answer(true)
    await until(() => view.app.captureCharFrame().includes("snapshot changed"))
    expect(view.calls.some((call) => call.path.endsWith("/operate"))).toBeFalse()
    view.app.renderer.destroy()
  }
})

test("List, Graph and inspection preserve selection and Escape returns before closing the route", async () => {
  const view = await setup()
  view.app.mockInput.pressKey("j")
  await until(() => view.app.captureCharFrame().includes("Selection: Beta"))
  view.app.mockInput.pressKey("v")
  await until(() => view.app.captureCharFrame().includes("[Graph]"))
  expect(view.app.captureCharFrame()).toContain("Selection: Beta")
  expect(view.app.captureCharFrame()).toContain("▶ Beta")
  expect(view.app.captureCharFrame()).not.toContain("fact        Isolated")
  view.app.mockInput.pressEnter()
  await until(() => view.app.captureCharFrame().includes("[Content]"))
  expect(view.app.captureCharFrame()).toContain("Alpha —mentions→ Beta")
  expect(view.app.captureCharFrame()).not.toContain("Projection revision")
  view.app.mockInput.pressEscape()
  await until(() => view.app.captureCharFrame().includes("[Graph]"))
  expect(view.navigations).toEqual([])
  expect(view.app.captureCharFrame()).toContain("Selection: Beta")
  view.app.mockInput.pressEscape()
  await until(() => view.navigations.length === 1)
  view.app.renderer.destroy()
})

test("help is readable without confirmation and info retains Dream and refresh controls", async () => {
  const view = await setup()
  const before = view.calls.length
  view.app.mockInput.pressKey("?")
  await until(() => view.app.captureCharFrame().includes("Memory Navigator help"))
  if (process.env.MEMORY_UX_CAPTURE_DIR)
    await Bun.write(`${process.env.MEMORY_UX_CAPTURE_DIR}/help-120x40.txt`, view.app.captureCharFrame())
  view.app.mockInput.pressKey("d")
  view.app.mockInput.pressKey("c")
  expect(view.prompt).toBeUndefined()
  expect(view.confirm).toBeUndefined()
  expect(view.calls).toHaveLength(before)
  view.app.mockInput.pressKey("i")
  await until(() => view.app.captureCharFrame().includes("Memory status and limits"))
  if (process.env.MEMORY_UX_CAPTURE_DIR)
    await Bun.write(`${process.env.MEMORY_UX_CAPTURE_DIR}/info-120x40.txt`, view.app.captureCharFrame())
  view.app.mockInput.pressKey(" ")
  await until(() => view.calls.some((call) => call.path.endsWith("dream/global/settings")))
  expect(view.calls.find((call) => call.path.endsWith("dream/global/settings"))?.body?.dreamEnabled).toBeFalse()
  await until(() => view.app.captureCharFrame().includes("Dream off"))
  const beforeRefresh = view.calls.filter((call) => call.path.endsWith("/status")).length
  view.app.mockInput.pressKey("R", { shift: true })
  await until(() => view.calls.filter((call) => call.path.endsWith("/status")).length > beforeRefresh)
  view.app.renderer.destroy()
})

test("clearing search and origin filters starts a new read without a global operation", async () => {
  const view = await setup()
  await view.filter(2)
  view.app.mockInput.pressKey("/")
  await until(() => view.app.captureCharFrame().includes("Search:"))
  view.app.mockInput.pressKey("a")
  await until(() =>
    view.calls.some((call) => call.body?.filter && JSON.stringify(call.body.filter).includes('"text":"a"')),
  )
  view.app.mockInput.pressEnter()
  await until(() => !view.app.captureCharFrame().includes("Search:"))
  view.app.mockInput.pressKey("x")
  await until(() => view.app.captureCharFrame().includes("Filter: All projects · search: none"))
  expect(view.calls.at(-1)?.body?.filter).toEqual({})
  expect(view.calls.some((call) => call.path.endsWith("/operate"))).toBeFalse()
  view.app.renderer.destroy()
})

test("confirmation remains scrollable in 80x24 and keeps fingerprints out of the review", async () => {
  const view = await setup({ absent: true, renderDialogs: true, size: { width: 80, height: 24 } })
  view.app.mockInput.pressKey("c")
  await until(() => !!view.confirm)
  expect(view.confirm?.message).toContain("1 min")
  expect(view.confirm?.message).not.toContain("sources-r1")
  await until(() => view.app.captureCharFrame().includes("PgUp/PgDn scroll"))
  if (process.env.MEMORY_UX_CAPTURE_DIR)
    await Bun.write(`${process.env.MEMORY_UX_CAPTURE_DIR}/create-review-80x24.txt`, view.app.captureCharFrame())
  view.app.mockInput.pressKey("\u001b[6~")
  await view.app.renderOnce()
  expect(view.app.captureCharFrame()).toContain("Cancel · Confirm")
  expect(view.calls.some((call) => call.path.endsWith("/operate"))).toBeFalse()
  await view.answer(false)
  view.app.mockInput.pressKey("r")
  await until(() => !!view.prompt)
  await until(() => view.app.captureCharFrame().includes("Confirmation input"))
  for (let i = 0; i < 6; i++) view.app.mockInput.pressKey("\u001b[6~")
  await view.app.renderOnce()
  expect(view.app.captureCharFrame()).toContain("Type RECREATE GLOBAL MEMORY")
  expect(view.app.captureCharFrame()).toContain("Confirmation input")
  if (process.env.MEMORY_UX_CAPTURE_DIR)
    await Bun.write(`${process.env.MEMORY_UX_CAPTURE_DIR}/rebuild-review-80x24.txt`, view.app.captureCharFrame())
  await view.answer("cancel")
  view.app.renderer.destroy()
})

test("terminal labels use cell widths, ellipsis and intact Unicode graphemes", () => {
  expect(clip("漢字漢字", 5)).toBe("漢字…")
  expect(clip("A 👩‍💻 B", 4)).toBe("A …")
  expect(clip("line\n\u001b[31mred", 12)).toContain("line")
  expect(clip("long", 0)).toBe("")
  expect(clip("long", 1)).toBe("…")
})

for (const size of [
  { width: 80, height: 24 },
  { width: 120, height: 24 },
  { width: 120, height: 40 },
  { width: 140, height: 60 },
]) {
  test(`UX render and keyboard navigation ${size.width}x${size.height}`, async () => {
    const view = await setup({
      size,
      graph: {
        ...graph,
        nodes: [node("long", "Session evidence: " + "漢字 about an authorized observation ".repeat(8)), ...graph.nodes],
      },
    })
    const save = async (name: string) => {
      if (process.env.MEMORY_UX_CAPTURE_DIR)
        await Bun.write(
          `${process.env.MEMORY_UX_CAPTURE_DIR}/${name}-${size.width}x${size.height}.txt`,
          view.app.captureCharFrame(),
        )
    }
    expect(view.app.captureCharFrame()).toContain("…")
    expect(
      view.app
        .captureCharFrame()
        .split("\n")
        .find((line) => line.includes("▶ fact")),
    ).toContain("…")
    expect(view.app.captureCharFrame()).not.toContain("Projection revision")
    await save("list")
    view.app.mockInput.pressEnter()
    await until(() => view.app.captureCharFrame().includes("[Content]"))
    expect(view.app.captureCharFrame()).toContain("漢字 about an authorized observation")
    await save("content")
    view.app.mockInput.pressEscape()
    await until(() => view.app.captureCharFrame().includes("[List]"))
    view.app.mockInput.pressKey("j")
    await until(() => view.app.captureCharFrame().includes("Selection: Alpha"))
    view.app.mockInput.pressKey("v")
    await until(() => view.app.captureCharFrame().includes("[Graph]"))
    expect(view.app.captureCharFrame()).toContain("Alpha")
    expect(view.app.captureCharFrame().includes("Compact view")).toBe(size.width < 100 || size.height < 30)
    await save("graph")
    expect(view.calls.some((call) => call.path.endsWith("/operate"))).toBeFalse()
    view.app.renderer.destroy()
    const empty = await setup({ absent: true, size })
    expect(empty.app.captureCharFrame()).toContain("[c] Create memory")
    if (process.env.MEMORY_UX_CAPTURE_DIR)
      await Bun.write(
        `${process.env.MEMORY_UX_CAPTURE_DIR}/absent-${size.width}x${size.height}.txt`,
        empty.app.captureCharFrame(),
      )
    expect(empty.calls.some((call) => call.path.endsWith("/operate"))).toBeFalse()
    empty.app.renderer.destroy()
  })
}
