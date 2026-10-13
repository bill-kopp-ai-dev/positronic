/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createDefaultOpenTuiKeymap } from "@opentui/keymap/opentui"
import { testRender, useRenderer } from "@opentui/solid"
import { createSignal, Show, type JSX } from "solid-js"
import { OpencodeKeymapProvider } from "../../../src/keymap"
import { MemoryWorkspace } from "../../../src/feature-plugins/positronic/memory/workspace"
import { layout } from "../../../src/feature-plugins/positronic/memory/layout"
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
  scope: "project",
  projectKey,
  kind: "fact",
  createdAt: "2026-10-12T00:00:00Z",
  updatedAt: "2026-10-12T00:00:00Z",
  revision: "r1",
  metadata: { source: "operator" },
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
  truncated: false,
}

async function until(predicate: () => boolean | Promise<boolean>) {
  for (let i = 0; i < 100; i++) {
    if (await predicate()) return
    await Bun.sleep(0)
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
  function Harness() {
    const renderer = useRenderer()
    const [dialog, setDialog] = createSignal<(() => JSX.Element) | undefined>()
    const close = () => {
      setDialog(undefined)
      promptProps = undefined
      confirmProps = undefined
    }
    const api = {
      ...Fixtures.api,
      renderer,
      route: { current: { name: "memory-navigator", params: { projectKey: "server-project" } }, navigate() {} },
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
          replace: (render: () => JSX.Element) => setDialog(() => render),
        },
        DialogPrompt: (props: PromptProps) => {
          promptProps = props
          return <text>{props.title}</text>
        },
        DialogConfirm: (props: ConfirmProps) => {
          confirmProps = props
          return <text>{props.title}</text>
        },
      },
      request: async (path: string, init?: RequestInit) => {
        const url = new URL(path, "http://navigator")
        path = url.pathname
        const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined
        calls.push({ path, directory: url.searchParams.get("directory"), body, signal: init?.signal })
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
          return Response.json(options.emptyCreate ? { ...graph, nodes: [], edges: [] } : graph)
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
        <Show when={dialog()}>{(render) => render()()}</Show>
      </OpencodeKeymapProvider>
    )
  }
  const app = await testRender(
    () => <Harness />,
    options.narrow ? { width: 80, height: 24 } : { width: 120, height: 40 },
  )
  await until(() => calls.some((call) => call.path.endsWith("memory/navigator/status")))
  await until(() => app.captureCharFrame().includes(options.absent ? "No published global graph" : "Global memory"))
  await app.renderOnce()
  return {
    app,
    calls,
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
  expect(view.app.captureCharFrame()).toContain("2 components in visible subgraph")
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
  expect(view.app.captureCharFrame()).toContain("Use Create to start one.")
  view.app.mockInput.pressKey("c")
  await view.answer(true)
  await until(() => view.calls.some((call) => call.path.endsWith("memory/explorer")))
  await until(async () => {
    await view.app.renderOnce()
    return view.app.captureCharFrame().includes("Published graph has no visible nodes.")
  })
  const frame = view.app.captureCharFrame()
  expect(frame).toContain("graph published")
  expect(frame).not.toContain("Use Create to start one.")
  expect(frame).toContain("Published graph has no visible nodes.")
  expect(frame).toContain("0 sources")
  expect(frame).toContain("published")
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
  expect(view.app.captureCharFrame()).toContain("Compact view")
  expect(view.app.captureCharFrame()).toContain("Alpha")
  view.app.renderer.destroy()
})
