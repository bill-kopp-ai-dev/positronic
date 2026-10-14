/** @jsxImportSource @opentui/solid */
import type { MemoryEvidence } from "@positronic/memory-graphify/evidence"
import type { BoxRenderable, InputRenderable, ScrollBoxRenderable, TextRenderable } from "@opentui/core"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { useTerminalDimensions } from "@opentui/solid"
import { createEffect, createMemo, createResource, createSignal, For, onCleanup, Show, untrack, batch } from "solid-js"
import { useBindings } from "../../../keymap"
import { Frame, navigateToReturnRoute } from "../projects/frame"
import { RequestError, memoryApi } from "./api"
import { confirm, prompt } from "./dialogs"
import { layout } from "./layout"
import { Diagram } from "./diagram"
import type { GraphOperation, MemoryNode, Subgraph } from "./types"
import { pickProject } from "./projects"
import { singleFlight } from "./requests"
import { clip, date, duration } from "./presentation"
import { NodeDetail } from "./detail"

type OperationAction = "create" | "update" | "delete" | "recreate"

export function graphComponents(graph: Subgraph | undefined) {
  if (!graph) return []
  const byID = new Map(graph.nodes.map((node) => [node.id, node]))
  const neighbors = new Map(graph.nodes.map((node) => [node.id, new Set<string>()]))
  for (const edge of graph.edges) {
    neighbors.get(edge.sourceID)?.add(edge.targetID)
    neighbors.get(edge.targetID)?.add(edge.sourceID)
  }
  const seen = new Set<string>()
  const result: { nodes: MemoryNode[]; edges: Subgraph["edges"] }[] = []
  for (const node of graph.nodes) {
    if (seen.has(node.id)) continue
    const queue = [node.id]
    const ids: string[] = []
    seen.add(node.id)
    while (queue.length) {
      const id = queue.shift()!
      ids.push(id)
      for (const neighbor of neighbors.get(id) ?? []) {
        if (!byID.has(neighbor) || seen.has(neighbor)) continue
        seen.add(neighbor)
        queue.push(neighbor)
      }
    }
    const idSet = new Set(ids)
    result.push({
      nodes: ids.map((id) => byID.get(id)!).filter(Boolean),
      edges: graph.edges.filter((edge) => idSet.has(edge.sourceID) && idSet.has(edge.targetID)),
    })
  }
  return result
}

function describeOperation(operation: GraphOperation | undefined) {
  if (!operation) return ""
  const action =
    operation.action === "recreate" ? "Rebuild" : operation.action[0].toUpperCase() + operation.action.slice(1)
  return `${action} · ${operation.state} · ${operation.processed}/${operation.totalSources} sources${operation.resumable ? " · can resume" : ""}${operation.result ? ` · ${operation.result}` : ""}`
}

export function MemoryWorkspace(props: { api: TuiPluginApi }) {
  const requests = new AbortController()
  const api: TuiPluginApi = {
    ...props.api,
    request: (path, init) => {
      requests.signal.throwIfAborted()
      return props.api.request(path, {
        ...init,
        signal: init?.signal ? AbortSignal.any([requests.signal, init.signal]) : requests.signal,
      })
    },
  }
  onCleanup(() => {
    requests.abort()
    if (busy() && api.ui.dialog.open) api.ui.dialog.clear()
  })

  const [filter, setFilter] = createSignal<MemoryEvidence.ViewFilter>({})
  const [cursors, setCursors] = createSignal<(string | undefined)[]>([undefined])
  const [view, setView] = createSignal<"graph" | "list">("list")
  const [panel, setPanel] = createSignal<"browse" | "detail" | "info" | "help">("browse")
  const [section, setSection] = createSignal<"content" | "sources" | "technical">("content")
  const [searching, setSearching] = createSignal(false)
  const [search, setSearch] = createSignal("")
  const [viewport, setViewport] = createSignal({ width: 0, height: 0 })
  const [rowWidth, setRowWidth] = createSignal(0)
  const [selection, setSelection] = createSignal(0)
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal<Error>()
  const [viewError, setViewError] = createSignal<Error>()
  const [archiveResult, setArchiveResult] = createSignal<
    { archive: string; renamed: readonly string[]; error?: string } | undefined
  >()
  const [operationID, setOperationID] = createSignal<string>()
  const [operation, setOperation] = createSignal<GraphOperation>()
  const [graph, setGraph] = createSignal<Subgraph>()
  const [graphLoading, setGraphLoading] = createSignal(false)
  let detailScroll: ScrollBoxRenderable | undefined
  let nodeScroll: ScrollBoxRenderable | undefined
  const nodeRows = new Map<string, TextRenderable>()
  let input: InputRenderable | undefined
  const dimensions = useTerminalDimensions()
  const terminalOperations = new Set<string>()

  const recover = <T,>(work: Promise<T>): Promise<T | undefined> =>
    work.catch((cause: unknown) => {
      if (!requests.signal.aborted) setError(cause instanceof Error ? cause : new Error(String(cause)))
      return undefined
    })
  const readStatus = singleFlight(() => memoryApi.navigator(api))
  const [status, { refetch: refreshStatus }] = createResource(() => recover(readStatus()))
  const components = createMemo(() => graphComponents(graph()))
  const nodes = createMemo(() => graph()?.nodes ?? [])
  const selected = createMemo(() => nodes()[Math.min(selection(), Math.max(0, nodes().length - 1))])
  const operationView = createMemo(() => operation() ?? status()?.operation)
  const currentOperationID = createMemo(() => {
    const id = operationID() ?? status()?.operation?.operationID
    return id &&
      !terminalOperations.has(id) &&
      (operationID() || ["queued", "running"].includes(status()?.operation?.state ?? ""))
      ? id
      : undefined
  })
  const contentWidth = createMemo(() => Math.max(1, viewport().width || dimensions().width - 6))
  const compact = createMemo(() => dimensions().width < 100 || dimensions().height < 30)
  const diagram = createMemo(() =>
    layout(
      nodes(),
      graph()?.edges ?? [],
      selected()?.id ?? "",
      Math.max(0, contentWidth() - 2),
      Math.max(0, viewport().height - 8),
      false,
      selected()?.id,
    ),
  )
  const relations = createMemo(() =>
    (graph()?.edges ?? []).filter((edge) => edge.sourceID === selected()?.id || edge.targetID === selected()?.id),
  )
  const filterLabel = createMemo(() =>
    filter().withoutProject ? "Without project" : (filter().projectKeys?.join(", ") ?? "All projects"),
  )
  const hasFilter = createMemo(() => !!(filter().projectKeys?.length || filter().withoutProject || filter().text))

  let viewRequest: { controller: AbortController; promise: Promise<void>; key: string } | undefined
  const loadGraph = () => {
    if (requests.signal.aborted || status()?.graphState !== "published") return Promise.resolve()
    const query = { filter: filter(), cursor: cursors().at(-1), view: view() }
    const key = JSON.stringify([status()?.generation, status()?.graphRevision, query])
    if (viewRequest?.key === key) return viewRequest.promise
    viewRequest?.controller.abort()
    const controller = new AbortController()
    setGraphLoading(true)
    setViewError(undefined)
    const transport: TuiPluginApi = {
      ...api,
      request: (path, init) => api.request(path, { ...init, signal: controller.signal }),
    }
    const promise = memoryApi
      .graph(transport, { scope: "global" }, query.filter, query)
      .then(
        (value) => {
          if (controller.signal.aborted || requests.signal.aborted) return
          setGraph(value)
        },
        (cause: unknown) => {
          if (controller.signal.aborted || requests.signal.aborted) return
          // A failed read must not leave old, potentially revoked evidence visible.
          setGraph(undefined)
          setViewError(cause instanceof Error ? cause : new Error(String(cause)))
        },
      )
      .finally(() => {
        if (controller.signal.aborted || requests.signal.aborted) return
        viewRequest = undefined
        setGraphLoading(false)
      })
    viewRequest = { controller, promise, key }
    return promise
  }
  const viewKey = createMemo(() =>
    JSON.stringify([status()?.graphState, status()?.generation, status()?.graphRevision, filter(), cursors(), view()]),
  )
  createEffect((previous: string | undefined) => {
    viewKey()
    const boundary = JSON.stringify([
      status()?.graphState,
      status()?.generation,
      status()?.graphRevision,
      filter(),
      cursors(),
    ])
    untrack(() => {
      viewRequest?.controller.abort()
      viewRequest = undefined
      setGraph(undefined)
      setViewError(undefined)
      setGraphLoading(false)
      if (boundary !== previous) {
        setSelection(0)
        if (panel() === "detail") setPanel("browse")
      }
      nodeRows.clear()
      if (status()?.graphState === "published") void loadGraph()
    })
    return boundary
  })
  // Debounce only the view; global operation polling is independent of the input.
  createEffect(() => {
    const text = search().trim().slice(0, 1000)
    const timer = setTimeout(() => {
      if (requests.signal.aborted || text === filter().text || (!text && !filter().text)) return
      batch(() => {
        setCursors([undefined])
        setFilter((value) => ({ ...value, text: text || undefined }))
      })
    }, 250)
    onCleanup(() => clearTimeout(timer))
  })
  onCleanup(() => viewRequest?.controller.abort())

  const refresh = singleFlight(async () => {
    if (requests.signal.aborted) return
    setError(undefined)
    await refreshStatus()
    if (requests.signal.aborted) return
    // Refresh starts from page one because a cursor binds to the old projection.
    if (cursors().length > 1) {
      setCursors([undefined])
      return
    }
    await loadGraph()
  })

  createEffect(() => {
    const id = currentOperationID()
    if (!id) return
    const controller = new AbortController()
    const transport: TuiPluginApi = {
      ...api,
      request: (path, init) => api.request(path, { ...init, signal: controller.signal }),
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    const poll = async () => {
      const value = await memoryApi.operation(transport, id).catch((cause: unknown) => {
        if (!controller.signal.aborted && !requests.signal.aborted)
          setError(cause instanceof Error ? cause : new Error(String(cause)))
        return undefined
      })
      if (controller.signal.aborted || requests.signal.aborted) return
      if (value) setOperation(value)
      const terminal = value && !["queued", "running"].includes(value.state)
      if (terminal) {
        terminalOperations.add(id)
        await refresh()
        if (requests.signal.aborted) return
        if (operationID() === id) setOperationID(undefined)
        if (value.auditFailed)
          setError(new Error("Global operation completed, but its audit record could not be written."))
        return
      }
      await refreshStatus()
      if (controller.signal.aborted || requests.signal.aborted) return
      timer = setTimeout(() => void poll(), 1000)
    }
    void poll()
    onCleanup(() => {
      controller.abort()
      clearTimeout(timer)
    })
  })

  const run = (work: () => Promise<void>) => {
    if (busy() || searching() || api.ui.dialog.open || requests.signal.aborted) return
    setBusy(true)
    setError(undefined)
    void work()
      .catch((cause: unknown) => {
        if (!requests.signal.aborted) setError(cause instanceof Error ? cause : new Error(String(cause)))
      })
      .finally(() => {
        if (!requests.signal.aborted) setBusy(false)
      })
  }

  const perform = (action: OperationAction) => {
    run(async () => {
      // Freeze the global action, revision, sources and budget shown in the dialog.
      const current = await readStatus()
      if (requests.signal.aborted) return
      if (current.running) throw new Error("A global graph operation is already running.")

      let resumeOperationID: string | undefined
      const previous = current.operation
      if (previous?.action === action && previous.resumable && previous.state === "partial") {
        const choice = await prompt(
          api,
          `${action} was interrupted`,
          "continue",
          "Type continue to resume this operation, restart to begin from the existing published graph, or cancel.",
        )
        if (
          choice === "cancel" ||
          choice === undefined ||
          !["continue", "restart"].includes(choice.trim().toLowerCase())
        )
          return
        if (choice.trim().toLowerCase() === "continue") resumeOperationID = previous.operationID
      }

      const resolved = current
      if (requests.signal.aborted) return

      const target = "global agent memory"
      const sources = resolved.sourceSelection
      if (!sources)
        throw new Error(
          "Global source selection unavailable or not authorized; refresh and review access before submitting.",
        )
      const universe = `Global source selection\nProjects: ${sources.includeProjectKeys == null ? "all authorized projects" : sources.includeProjectKeys.join(", ") || "none"}${sources.excludeProjectKeys.length ? `\nExcluded: ${sources.excludeProjectKeys.join(", ")}` : ""}\nWithout project: ${sources.includeGlobal ? "included" : "excluded"}\nAuthorized sources: ${resolved.coverage?.sources ?? "unavailable"}${resolved.coverage?.limited ? " (partial)" : ""}\n\nThe view filter does not limit this global action. Sessions are sources; files are not imported.`
      const budget = `Up to ${resolved.budget.maxBatches} batches · ${resolved.budget.maxAnalysisCalls} analysis calls · ${duration(resolved.budget.maxDurationMs)}\nPer analysis: ${resolved.budget.maxInputChars} input chars · ${resolved.budget.maxOutputTokens} output tokens`
      const revision = resolved.graphRevision
      let confirmationText: string
      if (action === "delete") {
        confirmationText = `Delete the published graph for ${target}? This removes its graph nodes, including manually written ones. Global Dream settings and source sessions remain. Dream ${resolved.dreamEnabled ? "is enabled and may create a new graph later" : "is disabled"}. Type DELETE GLOBAL MEMORY to confirm.`
        const typed = await prompt(api, `Confirm graph deletion · ${target}`, "", `${confirmationText}\n\n${universe}`)
        if (typed !== "DELETE GLOBAL MEMORY") return
      } else if (action === "recreate") {
        confirmationText = `Rebuild ${target}. Manual evidence is preserved; the existing graph stays readable until publication.\n\nMay use the configured LLM.\n${budget}`
        const typed = await prompt(
          api,
          "Rebuild global memory",
          "",
          `${confirmationText}\n\n${universe}\n\nType RECREATE GLOBAL MEMORY to confirm.`,
        )
        if (typed !== "RECREATE GLOBAL MEMORY") return
      } else {
        confirmationText = `${action === "create" ? "Create" : "Update"} ${target}.\n\nMay use the configured LLM.\n${budget}`
        if (
          !(await confirm(
            api,
            `${action === "create" ? "Create" : "Update"} global graph`,
            `${confirmationText}\n\n${universe}`,
          ))
        )
          return
      }

      if (requests.signal.aborted) return
      const fresh = await readStatus()
      if (requests.signal.aborted) return
      if (fresh.running) throw new Error("A global graph operation is already running.")
      if (
        fresh.graphRevision !== resolved.graphRevision ||
        fresh.sourceFingerprint !== resolved.sourceFingerprint ||
        fresh.settingsRevision !== resolved.settingsRevision ||
        JSON.stringify(fresh.budget) !== JSON.stringify(resolved.budget)
      )
        throw new Error("Global memory snapshot changed; review the operation again.")
      const response = await memoryApi.operate(api, {
        action,
        version: 3,
        target: "global",
        budget: resolved.budget,
        sourceFingerprint: resolved.sourceFingerprint,
        idempotencyKey: crypto.randomUUID(),
        expectedRevision: revision,
        confirmation:
          action === "delete" || action === "recreate"
            ? {
                action,
                revision,
                acknowledgement: action === "delete" ? "DELETE GLOBAL MEMORY" : "RECREATE GLOBAL MEMORY",
              }
            : undefined,
        resumeOperationID,
      })
      if (requests.signal.aborted) return
      setOperationID(response.operationID)
      setOperation(undefined)
      setError(undefined)
    })
  }

  const toggleDream = () => {
    if (!status()) return
    run(async () => {
      const current = status()
      if (!current || requests.signal.aborted) return
      const saved = await memoryApi.settings(api, !current.dreamEnabled, current.settingsRevision)
      if (requests.signal.aborted) return
      await refreshStatus()
      if (requests.signal.aborted) return
      if (saved.auditFailed) setError(new Error("Dream setting was saved, but its audit record could not be written."))
    })
  }

  function move(amount: number) {
    if (api.ui.dialog.open || searching()) return
    if (panel() !== "browse") {
      detailScroll?.scrollBy(amount)
      return
    }
    if (nodes().length === 0) return
    setSelection((value) => Math.max(0, Math.min(nodes().length - 1, value + amount)))
    if (view() === "graph") {
      nodeScroll?.scrollTo(0)
      return
    }
    const row = view() === "list" ? nodeRows.get(selected()?.id ?? "") : undefined
    if (row && nodeScroll) nodeScroll.scrollTo(Math.max(0, row.y - nodeScroll.y + nodeScroll.scrollTop - 2))
  }

  const guard = (work: () => void) => () => {
    if (api.ui.dialog.open || searching() || requests.signal.aborted) return
    work()
  }
  useBindings(() => ({
    commands: [
      {
        name: "memory-navigator.close",
        title: "Close Memory Navigator",
        run: () => {
          if (api.ui.dialog.open) {
            api.ui.dialog.clear()
            return
          }
          if (searching()) {
            input?.blur()
            setSearching(false)
            return
          }
          if (panel() !== "browse") {
            setPanel("browse")
            return
          }
          navigateToReturnRoute(api)
        },
      },
      { name: "memory-navigator.next", title: "Next graph node", run: () => move(1) },
      { name: "memory-navigator.previous", title: "Previous graph node", run: () => move(-1) },
      {
        name: "memory-navigator.scroll-next",
        title: "Next content page",
        run: guard(() =>
          (panel() === "browse" ? nodeScroll : detailScroll)?.scrollBy(Math.max(1, viewport().height - 6)),
        ),
      },
      {
        name: "memory-navigator.scroll-previous",
        title: "Previous content page",
        run: guard(() =>
          (panel() === "browse" ? nodeScroll : detailScroll)?.scrollBy(-Math.max(1, viewport().height - 6)),
        ),
      },
      {
        name: "memory-navigator.focus",
        title: "Inspect selection / next detail tab",
        run: guard(() => {
          if (panel() === "detail") {
            if (!selected()) {
              setPanel("browse")
              return
            }
            setSection(section() === "content" ? "sources" : section() === "sources" ? "technical" : "content")
            detailScroll?.scrollTo(0)
            return
          }
          if (!selected()) {
            setError(new Error("Nothing selected to inspect; load memory or wait for Dream to publish."))
            return
          }
          setSection("content")
          setPanel("detail")
        }),
      },
      {
        name: "memory-navigator.info",
        title: "Memory status and limits",
        run: guard(() => setPanel(panel() === "info" ? "browse" : "info")),
      },
      { name: "memory-navigator.create", title: "Create global graph", run: () => perform("create") },
      { name: "memory-navigator.update", title: "Update global graph", run: () => perform("update") },
      { name: "memory-navigator.delete", title: "Delete global graph", run: () => perform("delete") },
      { name: "memory-navigator.recreate", title: "Rebuild global memory", run: () => perform("recreate") },
      { name: "memory-navigator.dream", title: "Toggle global Dream", run: toggleDream },
      { name: "memory-navigator.refresh", title: "Refresh Navigator", run: guard(() => void refresh()) },
      {
        name: "memory-navigator.archive",
        title: "Archive legacy memory and free storage",
        run: () =>
          run(async () => {
            const ok = await confirm(
              api,
              "Archive legacy memory",
              "Move legacy/non-canonical entries to $POSITRONIC_HOME/memory.<timestamp>.bak? Original files are preserved. This does not create a graph; after recovery press c to create one.",
            )
            if (!ok || requests.signal.aborted) return
            try {
              const result = await memoryApi.adminArchive(api)
              if (requests.signal.aborted) return
              setArchiveResult(result)
            } catch (cause) {
              if (requests.signal.aborted) return
              setArchiveResult({
                archive: "",
                renamed: [],
                error: cause instanceof Error ? cause.message : String(cause),
              })
            }
            await refresh()
            if (requests.signal.aborted) return
            // Clear after refresh so a successful recovery does not keep the hint pinned to the footer.
            const current = archiveResult()
            if (current && !current.error) setArchiveResult(undefined)
          }),
      },
      {
        name: "memory-navigator.project",
        title: "Filter global memory by origin",
        run: () =>
          run(async () => {
            const current = await readStatus()
            if (requests.signal.aborted) return
            const filters = current.viewFilters
            if (!filters) {
              setError(new Error("Authorized origin list unavailable; refresh Navigator to retry."))
              return
            }
            const chosen = await pickProject(api, filters, filter())
            if (!chosen || requests.signal.aborted) return
            batch(() => {
              setCursors([undefined])
              setFilter((value) => ({
                ...value,
                projectKeys: chosen.projectKeys,
                withoutProject: chosen.withoutProject,
              }))
            })
          }),
      },
      {
        name: "memory-navigator.search",
        title: "Search authorized memory",
        run: guard(() => {
          setPanel("browse")
          setSearching(true)
        }),
      },
      {
        name: "memory-navigator.clear-filter",
        title: "Clear view filters",
        run: guard(() =>
          batch(() => {
            setSearch("")
            setFilter({})
            setCursors([undefined])
            setPanel("browse")
          }),
        ),
      },
      {
        name: "memory-navigator.end-search",
        title: "Keep search and return to graph",
        run: () => {
          input?.blur()
          setSearching(false)
        },
      },
      {
        name: "memory-navigator.view",
        title: "Toggle graph/list",
        run: guard(() => {
          setPanel("browse")
          setView(view() === "graph" ? "list" : "graph")
        }),
      },
      {
        name: "memory-navigator.page-next",
        title: "Next bounded page",
        run: guard(() => {
          const cursor = graph()?.nextCursor
          if (cursor && !graphLoading()) setCursors((value) => [...value, cursor])
        }),
      },
      {
        name: "memory-navigator.page-previous",
        title: "Previous bounded page",
        run: guard(() => {
          if (cursors().length > 1 && !graphLoading()) setCursors((value) => value.slice(0, -1))
        }),
      },
      {
        name: "memory-navigator.help",
        title: "Memory Navigator help",
        run: guard(() => setPanel(panel() === "help" ? "browse" : "help")),
      },
    ].map((command) => ({ ...command, category: "Positronic" })),
    bindings: api.ui.dialog.open
      ? [{ key: "escape", cmd: "memory-navigator.close" }]
      : searching()
        ? [
            { key: "escape", cmd: "memory-navigator.close" },
            { key: "return", cmd: "memory-navigator.end-search" },
          ]
        : panel() === "info" || panel() === "help"
          ? [
              { key: "q,escape", cmd: "memory-navigator.close" },
              { key: "j,down", cmd: "memory-navigator.next" },
              { key: "k,up", cmd: "memory-navigator.previous" },
              { key: "pagedown", cmd: "memory-navigator.scroll-next" },
              { key: "pageup", cmd: "memory-navigator.scroll-previous" },
              { key: "shift+r", cmd: "memory-navigator.refresh" },
              ...(panel() === "info" ? [{ key: "space", cmd: "memory-navigator.dream" }] : []),
              { key: "i", cmd: "memory-navigator.info" },
              { key: "?", cmd: "memory-navigator.help" },
            ].flatMap((binding) => binding.key.split(",").map((key) => ({ ...binding, key })))
          : [
              { key: "q,escape", cmd: "memory-navigator.close" },
              { key: "j,down", cmd: "memory-navigator.next" },
              { key: "k,up", cmd: "memory-navigator.previous" },
              { key: "pagedown", cmd: "memory-navigator.scroll-next" },
              { key: "pageup", cmd: "memory-navigator.scroll-previous" },
              { key: "return,tab", cmd: "memory-navigator.focus" },
              { key: "i", cmd: "memory-navigator.info" },
              { key: "c", cmd: "memory-navigator.create" },
              { key: "u", cmd: "memory-navigator.update" },
              { key: "d", cmd: "memory-navigator.delete" },
              { key: "r", cmd: "memory-navigator.recreate" },
              { key: "space", cmd: "memory-navigator.dream" },
              { key: "shift+r", cmd: "memory-navigator.refresh" },
              { key: "shift+a", cmd: "memory-navigator.archive" },
              { key: "p", cmd: "memory-navigator.project" },
              { key: "/", cmd: "memory-navigator.search" },
              { key: "x", cmd: "memory-navigator.clear-filter" },
              { key: "v", cmd: "memory-navigator.view" },
              { key: "]", cmd: "memory-navigator.page-next" },
              { key: "[", cmd: "memory-navigator.page-previous" },
              { key: "?", cmd: "memory-navigator.help" },
            ].flatMap((binding) => binding.key.split(",").map((key) => ({ ...binding, key }))),
  }))

  return (
    <Frame
      api={api}
      title="Memory Navigator · Global"
      headerHint={panel() === "browse" ? "? help · esc close" : "esc back"}
      status={busy() ? "Reviewing…" : currentOperationID() ? "Processing…" : ""}
      keymap={
        searching()
          ? "Enter apply · Esc return"
          : panel() === "detail"
            ? "Tab section · ↑↓ scroll · Esc back"
            : panel() === "info" || panel() === "help"
              ? "↑↓ scroll · Esc back"
              : !status()
                ? "c create · r rebuild · Shift+R retry · ? help"
                : status()?.graphState === "absent"
                  ? "c create · r rebuild · i info · ? help"
                  : compact()
                    ? "u update · r rebuild · Enter inspect · ? help"
                    : "u update · r rebuild · Enter inspect · v view · / search · p filter · i info · ? help"
      }
    >
      <box
        flexDirection="column"
        flexGrow={1}
        minHeight={0}
        onSizeChange={function (this: BoxRenderable) {
          setViewport({ width: this.width, height: this.height })
        }}
      >
        <Show when={status()}>
          {(value) => (
            <text flexShrink={0} wrapMode="none">
              {clip(
                `Global memory · ${value().graphState === "published" ? "graph published" : "graph absent"} · Dream ${value().dreamEnabled ? "on" : "off"} · ${value().eligibility.pending ?? "?"} pending`,
                contentWidth(),
              )}
            </text>
          )}
        </Show>
        <Show when={panel() === "browse"}>
          <text flexShrink={0} fg={api.theme.current.textMuted} wrapMode="none">
            {clip(
              `Filter: ${filterLabel()} · search: ${filter().text ?? "none"}${hasFilter() ? " · x clear" : ""}`,
              contentWidth(),
            )}
          </text>
        </Show>
        <Show when={searching()}>
          <box flexDirection="row" flexShrink={0}>
            <text>Search: </text>
            <input
              ref={(value) => {
                input = value
                value.focus()
              }}
              value={search()}
              onInput={(value) => setSearch(value.slice(0, 1000))}
              flexGrow={1}
              focusedTextColor={api.theme.current.text}
              cursorColor={api.theme.current.primary}
            />
          </box>
        </Show>
        <Show when={error() || viewError() || status.error || status()?.diagnostic}>
          <text flexShrink={0} fg={api.theme.current.error} wrapMode="word">
            {describeError(error() ?? viewError()) ?? status()?.diagnostic ?? String(status.error)}
          </text>
          <text flexShrink={0} fg={api.theme.current.textMuted}>
            Shift+R retry
            {(error() ?? viewError()) instanceof RequestError &&
            ((error() ?? viewError()) as RequestError).status === 503
              ? " · Shift+A archive legacy storage"
              : ""}
          </text>
        </Show>
        <Show when={archiveResult()}>
          <text flexShrink={0} fg={archiveResult()?.error ? api.theme.current.error : api.theme.current.success}>
            {archiveResult()?.error
              ? `Archive failed: ${archiveResult()!.error}`
              : `Archived ${archiveResult()!.renamed.length} entries. Original files preserved.`}
          </text>
        </Show>
        <Show when={status.loading}>
          <text flexShrink={0}>Loading memory status…</text>
        </Show>
        <Show when={graphLoading()}>
          <text flexShrink={0}>Loading memory…</text>
        </Show>
        <Show when={panel() === "info" || panel() === "help"}>
          <scrollbox ref={(value) => (detailScroll = value)} flexGrow={1} minHeight={0} marginTop={1}>
            <box flexDirection="column" gap={1}>
              <Show when={panel() === "info"}>
                <text fg={api.theme.current.primary}>Memory status and limits</text>
                <Show when={status()} fallback={<text>Status unavailable. Shift+R retries the read.</text>}>
                  {(value) => (
                    <>
                      <text>Backend: {value().backend} · storage: server HOME / memory</text>
                      <text>Dream: {value().dreamEnabled ? "on" : "off"} · Space toggles automatic consolidation</text>
                      <text>
                        Next check:{" "}
                        {value().dreamEnabled ? date(value().nextAutomaticCheckAt) : "not scheduled (Dream off)"}
                      </text>
                      <text>Last checked: {date(value().lastCheckedAt)}</text>
                      <text>Last successful automatic update: {date(value().lastSuccessfulUpdateAt)}</text>
                      <text fg={api.theme.current.primary}>Authorized source coverage</text>
                      <text>
                        {value().coverage?.sources ?? "unavailable"} sources
                        {value().coverage?.limited ? " · partial" : ""}
                      </text>
                      <text>
                        Consolidated: {value().coverage?.consolidated ?? "?"} · empty: {value().coverage?.empty ?? "?"}{" "}
                        · unavailable: {value().coverage?.unavailable ?? "?"}
                      </text>
                      <text>
                        Pending: {value().eligibility.pending ?? "?"} · recent: {value().eligibility.recent ?? "?"} ·
                        active: {value().eligibility.active ?? "?"}
                      </text>
                      <text fg={api.theme.current.primary}>Visible graph</text>
                      <text>
                        Authorized nodes: {count(graph()?.authorizedTotal)} · filtered: {count(graph()?.filteredTotal)}
                      </text>
                      <text>
                        {nodes().length} visible nodes · {graph()?.edges.length ?? 0} relations · {components().length}{" "}
                        connected groups · page {cursors().length}
                      </text>
                      <text>
                        Partial page: {graph()?.truncated ? "yes" : "no"}
                        {graph()?.nextCursor ? " · ] next page" : ""}
                      </text>
                      <text fg={api.theme.current.primary}>Limits per operation</text>
                      <text>
                        {value().budget.maxBatches} batches · {value().budget.maxAnalysisCalls} analysis calls ·{" "}
                        {duration(value().budget.maxDurationMs)}
                      </text>
                      <text>
                        Per analysis: {value().budget.maxInputChars} input chars · {value().budget.maxOutputTokens}{" "}
                        output tokens
                      </text>
                      <Show when={value().sourceSelection}>
                        {(sources) => (
                          <text>
                            Source selection: {sources().includeProjectKeys?.join(", ") ?? "all authorized projects"} ·
                            excluded: {sources().excludeProjectKeys.join(", ") || "none"} · without project:{" "}
                            {sources().includeGlobal ? "included" : "excluded"}
                          </text>
                        )}
                      </Show>
                      <text>
                        View filters limit reads. Create, update, rebuild and delete always target global memory.
                        Sessions and manual evidence are sources; files are not imported.
                      </text>
                      <Show when={operationView()}>
                        {(operation) => (
                          <>
                            <text fg={api.theme.current.primary}>Latest operation</text>
                            <text>
                              {describeOperation(operation())} · phase: {operation().phase}
                            </text>
                            <text>
                              {operation().batches} batches · {operation().analysisCalls} analysis calls · audit:{" "}
                              {operation().auditFailed ? "failed" : "recorded"}
                            </text>
                            <Show when={operation().error}>
                              <text fg={api.theme.current.error}>{operation().error}</text>
                            </Show>
                          </>
                        )}
                      </Show>
                    </>
                  )}
                </Show>
              </Show>
              <Show when={panel() === "help"}>
                <text fg={api.theme.current.primary}>Memory Navigator help</text>
                <text>Browse</text>
                <text>↑↓ or j/k select a node · v switches List / Graph</text>
                <text>Enter or Tab inspects the selected node · Tab cycles Content / Sources / Technical</text>
                <text>In Graph, ↑↓ changes the center node; compact terminals show textual relations.</text>
                <text>Search and filter</text>
                <text>/ searches (up to 1000 characters) · Enter or Esc keeps the search and returns</text>
                <text>p filters authorized origins · x clears search and origin filters · [ / ] change page</text>
                <text>Global actions</text>
                <text>c create · u update · r rebuild (preserves manual evidence) · d delete</text>
                <text>Create/update may use the configured LLM. Review sources and limits before confirming.</text>
                <text>Rebuild requires RECREATE GLOBAL MEMORY; delete requires DELETE GLOBAL MEMORY.</text>
                <text>
                  View filters never limit the scope of these global actions. Opening this screen starts no operation.
                </text>
                <text>Space toggles global Dream · i opens status and limits · Shift+R refreshes reads</text>
                <text>Recovery</text>
                <text>
                  Shift+A archives legacy storage after confirmation; original files are preserved. Archive does not
                  create memory.
                </text>
                <text>
                  Esc closes a dialog, search or inspection before closing the Navigator. q closes the current view.
                </text>
              </Show>
            </box>
          </scrollbox>
        </Show>
        <Show when={panel() === "browse"}>
          <Show when={status()?.graphState === "absent" && !graphLoading()}>
            <box flexGrow={1} minHeight={0} justifyContent="center" alignItems="center" flexDirection="column" gap={1}>
              <text fg={api.theme.current.primary}>Create your global memory</text>
              <text>No published global graph yet.</text>
              <text>Build memory from authorized sessions.</text>
              <text>Review sources and LLM limits before starting.</text>
              <text fg={api.theme.current.primary} onMouseUp={() => perform("create")}>
                [c] Create memory
              </text>
            </box>
          </Show>
          <Show when={status()?.graphState === "published" && graph() && nodes().length}>
            <text flexShrink={0} wrapMode="none" fg={api.theme.current.primary}>
              {clip(
                `${view() === "list" ? "[List]  Graph" : "List  [Graph]"} · ${nodes().length} nodes · ${graph()?.edges.length ?? 0} relations · page ${cursors().length}${graph()?.truncated ? " · limited" : ""}${graph()?.nextCursor ? " · ] next" : ""}${cursors().length > 1 ? " · [ previous" : ""}`,
                contentWidth(),
              )}
            </text>
            <scrollbox ref={(value) => (nodeScroll = value)} flexGrow={1} minHeight={0} marginTop={1}>
              <Show when={view() === "list"}>
                <For each={nodes()}>
                  {(node, index) => (
                    <box
                      height={1}
                      flexShrink={0}
                      onSizeChange={function (this: BoxRenderable) {
                        setRowWidth(this.width)
                      }}
                      backgroundColor={index() === selection() ? api.theme.current.backgroundPanel : undefined}
                      onMouseUp={() => setSelection(index())}
                    >
                      <text
                        ref={(value) => {
                          nodeRows.set(node.id, value)
                        }}
                        height={1}
                        wrapMode="none"
                        fg={index() === selection() ? api.theme.current.primary : api.theme.current.text}
                      >
                        {`${index() === selection() ? "▶" : " "} ${node.kind.padEnd(11)} ${clip(node.content, (rowWidth() || contentWidth() - 2) - 14)}`}
                      </text>
                    </box>
                  )}
                </For>
              </Show>
              <Show when={view() === "graph"}>
                <text fg={api.theme.current.textMuted}>
                  Node {selection() + 1} / {nodes().length} · {components().length} connected groups · ↑↓ changes center
                </text>
                <Show
                  when={!compact() && !diagram().compact}
                  fallback={
                    <box flexDirection="column" gap={1}>
                      <text fg={api.theme.current.textMuted}>Compact view · relations for selected node</text>
                      <text fg={api.theme.current.primary}>{clip(selected()?.content ?? "", contentWidth())}</text>
                      <For each={relations()} fallback={<text>No relations on this page.</text>}>
                        {(edge) => (
                          <text>
                            {clip(
                              `${edge.sourceID === selected()?.id ? "→" : "←"} ${edge.relation} · ${nodes().find((node) => node.id === (edge.sourceID === selected()?.id ? edge.targetID : edge.sourceID))?.content ?? "Unavailable node"}`,
                              contentWidth(),
                            )}
                          </text>
                        )}
                      </For>
                    </box>
                  }
                >
                  <Diagram api={api} layout={diagram()} truncated={!!graph()?.truncated} />
                </Show>
              </Show>
            </scrollbox>
            <Show when={selected()}>
              {(node) => (
                <box
                  flexDirection="column"
                  flexShrink={0}
                  border={["top"]}
                  borderColor={api.theme.current.border}
                  paddingTop={compact() ? 0 : 1}
                >
                  <text wrapMode="none">{clip(`Selection: ${node().content}`, contentWidth())}</text>
                  <text fg={api.theme.current.textMuted} wrapMode="none">
                    {clip(
                      `${node().contributions?.length ?? 0} authorized sources · ${relations().length} relations on page · Enter inspect`,
                      contentWidth(),
                    )}
                  </text>
                </box>
              )}
            </Show>
          </Show>
          <Show when={status()?.graphState === "published" && graph() && !nodes().length && !graphLoading()}>
            <box flexGrow={1} minHeight={0} justifyContent="center" alignItems="center" flexDirection="column" gap={1}>
              <text fg={api.theme.current.primary}>
                {hasFilter() ? "No results in this filter" : "Your memory is ready to receive evidence"}
              </text>
              <text>
                {hasFilter()
                  ? "Global memory remains published."
                  : graph()?.authorizedTotal === 0
                    ? "Graph initialized, no authorized evidence."
                    : "No visible nodes on this page."}
              </text>
              <text
                fg={api.theme.current.primary}
                onMouseUp={
                  hasFilter()
                    ? guard(() =>
                        batch(() => {
                          setSearch("")
                          setFilter({})
                          setCursors([undefined])
                        }),
                      )
                    : () => perform("update")
                }
              >
                {hasFilter() ? "[x] Clear filters" : "[u] Update memory"}
              </text>
            </box>
          </Show>
          <Show when={!status.loading && !status()}>
            <box flexGrow={1} justifyContent="center">
              <text>Status unavailable. Shift+R retries.</text>
            </box>
          </Show>
        </Show>
        <Show when={panel() === "detail" && selected() && graph()}>
          <text flexShrink={0} fg={api.theme.current.primary} wrapMode="none">
            {clip(`Inspect · ${selected()!.kind} · ${selected()!.content}`, contentWidth())}
          </text>
          <box flexDirection="row" flexShrink={0} gap={2}>
            <For each={["content", "sources", "technical"] as const}>
              {(tab) => (
                <text
                  fg={section() === tab ? api.theme.current.primary : api.theme.current.textMuted}
                  onMouseUp={() => {
                    setSection(tab)
                    detailScroll?.scrollTo(0)
                  }}
                >
                  {`${section() === tab ? "[" : ""}${tab[0].toUpperCase()}${tab.slice(1)}${section() === tab ? "]" : ""}`}
                </text>
              )}
            </For>
          </box>
          <scrollbox ref={(value) => (detailScroll = value)} flexGrow={1} minHeight={0} marginTop={1}>
            <NodeDetail api={api} node={selected()!} graph={graph()!} section={section()} width={contentWidth()} />
          </scrollbox>
        </Show>
        <Show when={operationView()}>
          {(operation) => (
            <text
              flexShrink={0}
              wrapMode="none"
              fg={
                operation().state === "success"
                  ? api.theme.current.success
                  : operation().error
                    ? api.theme.current.error
                    : api.theme.current.textMuted
              }
            >
              {clip(
                `${describeOperation(operation())}${operation().error ? ` · ${operation().error}` : ""}`,
                contentWidth(),
              )}
            </text>
          )}
        </Show>
      </box>
    </Frame>
  )
}

function count(value: number | undefined) {
  return value !== undefined && Number.isFinite(value) ? String(value) : "unavailable"
}
function describeError(error: Error | undefined) {
  if (!error) return undefined
  if (!(error instanceof RequestError)) return error.message
  const explanation =
    error.code === "cursor-invalidated"
      ? "Page changed; refresh from the first page"
      : error.status === 403
        ? "Memory access denied"
        : error.status === 503
          ? "Memory configuration, backend or storage unavailable/incompatible. Original files preserved."
          : error.message
  return `${explanation}${error.code ? ` · ${error.code}` : ""}${error.reason ? ` · ${error.reason}` : ""}`
}
