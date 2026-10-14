/** @jsxImportSource @opentui/solid */
import type { MemoryEvidence } from "@positronic/memory-graphify/evidence"
import type { BoxRenderable, InputRenderable, ScrollBoxRenderable, TextRenderable } from "@opentui/core"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { useTerminalDimensions } from "@opentui/solid"
import { createEffect, createMemo, createResource, createSignal, For, onCleanup, Show, untrack, batch } from "solid-js"
import { clean } from "@positronic/memory-graphify/presentation"
import { useBindings } from "../../../keymap"
import { Frame, navigateToReturnRoute } from "../projects/frame"
import { RequestError, memoryApi } from "./api"
import { confirm, prompt } from "./dialogs"
import { layout } from "./layout"
import { Diagram } from "./diagram"
import type { GraphOperation, MemoryNode, Subgraph } from "./types"
import { pickProject } from "./projects"
import { singleFlight } from "./requests"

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

function describeOperation(operation: GraphOperation | undefined, compact = false) {
  if (!operation) return "No graph operation yet"
  if (compact)
    return `Global ${operation.action} ${operation.state} · ${operation.phase} · ${operation.processed}/${operation.totalSources} sources · ${operation.batches} batches / ${operation.analysisCalls} calls`
  const progress = operation.totalSources
    ? `${operation.processed}/${operation.totalSources} sources`
    : `${operation.processed} sources`
  return `Global operation: ${operation.action} · ${operation.state} · ${operation.phase} · ${progress} · ${operation.batches} batches · ${operation.analysisCalls} analysis calls`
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
  const [view, setView] = createSignal<"graph" | "list">("graph")
  const [searching, setSearching] = createSignal(false)
  const [search, setSearch] = createSignal("")
  const [viewport, setViewport] = createSignal({ width: 0, height: 0 })
  const [selection, setSelection] = createSignal(0)
  const [focus, setFocus] = createSignal<"graph" | "detail">("graph")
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
  const diagramHeight = createMemo(() =>
    Math.max(8, Math.floor((viewport().height || dimensions().height - 12) / Math.min(components().length || 1, 3))),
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
  createEffect(() => {
    viewKey()
    untrack(() => {
      viewRequest?.controller.abort()
      viewRequest = undefined
      setGraph(undefined)
      setViewError(undefined)
      setGraphLoading(false)
      setSelection(0)
      nodeRows.clear()
      if (status()?.graphState === "published") void loadGraph()
    })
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
      const universe = `Global source selection: ${sources.includeProjectKeys == null ? "all authorized projects" : sources.includeProjectKeys.join(", ") || "none"}; excluded ${sources.excludeProjectKeys.join(", ") || "none"}; without project ${sources.includeGlobal ? "included" : "excluded"}. Sessions only; files are not sources. Authorized coverage ${resolved.coverage?.sources ?? "unavailable"}${resolved.coverage?.limited ? " (partial)" : ""}. View filter ${filterLabel()} does not limit this action. Source fingerprint ${resolved.sourceFingerprint}.`
      const budget = `${resolved.budget.maxBatches} batches, ${resolved.budget.maxAnalysisCalls} analysis calls, ${resolved.budget.maxDurationMs} ms, ${resolved.budget.maxInputChars} input chars, ${resolved.budget.maxOutputTokens} output tokens`
      const revision = resolved.graphRevision
      let confirmationText: string
      if (action === "delete") {
        confirmationText = `Delete the published graph for ${target}? This removes its graph nodes, including manually written ones. Global Dream settings and source sessions remain. Dream ${resolved.dreamEnabled ? "is enabled and may create a new graph later" : "is disabled"}. Type DELETE GLOBAL MEMORY to confirm.`
        const typed = await prompt(api, `Confirm graph deletion · ${target}`, "", `${confirmationText} ${universe}`)
        if (typed !== "DELETE GLOBAL MEMORY") return
      } else if (action === "recreate") {
        confirmationText = `Recreate the graph for ${target}. Manual evidence supports are preserved. The existing graph stays readable until a new graph is published. This may call the configured LLM within ${budget}.`
        const typed = await prompt(
          api,
          "Confirm global recreation",
          "",
          `${confirmationText} ${universe} Type RECREATE GLOBAL MEMORY to confirm.`,
        )
        if (typed !== "RECREATE GLOBAL MEMORY") return
      } else {
        confirmationText = `${action === "create" ? "Create" : "Update"} the graph for ${target}. This may call the configured LLM within ${budget}. Opening the Navigator itself never starts this work.`
        if (
          !(await confirm(
            api,
            `${action === "create" ? "Create" : "Update"} global graph`,
            `${confirmationText} ${universe}`,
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
    if (focus() === "detail") {
      detailScroll?.scrollBy(amount)
      return
    }
    setSelection((value) => Math.max(0, Math.min(nodes().length - 1, value + amount)))
    const row = nodeRows.get(selected()?.id ?? "")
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
          navigateToReturnRoute(api)
        },
      },
      { name: "memory-navigator.next", title: "Next graph node", run: () => move(1) },
      { name: "memory-navigator.previous", title: "Previous graph node", run: () => move(-1) },
      {
        name: "memory-navigator.focus",
        title: "Focus graph or detail",
        run: guard(() => setFocus(focus() === "graph" ? "detail" : "graph")),
      },
      { name: "memory-navigator.create", title: "Create global graph", run: () => perform("create") },
      { name: "memory-navigator.update", title: "Update global graph", run: () => perform("update") },
      { name: "memory-navigator.delete", title: "Delete global graph", run: () => perform("delete") },
      { name: "memory-navigator.recreate", title: "Recreate global graph", run: () => perform("recreate") },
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
          }),
      },
      {
        name: "memory-navigator.project",
        title: "Filter global memory by origin",
        run: () =>
          run(async () => {
            const chosen = await pickProject(api, status()?.viewFilters, filter())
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
      { name: "memory-navigator.search", title: "Search authorized memory", run: guard(() => setSearching(true)) },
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
        run: guard(() => setView(view() === "graph" ? "list" : "graph")),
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
        run: () =>
          run(async () => {
            await confirm(
              api,
              "Memory Navigator actions",
              "p filters All projects / authorized projects / Without project; / searches with debounce (1000 chars), Enter or Esc returns to navigation. v toggles Graph/List; ] next page, [ previous page. j/k or arrows select nodes; Tab focuses detail. Shift+R refreshes reads. c/u create/update GLOBAL memory with source selection and budget; d requires DELETE GLOBAL MEMORY; r preserves manual supports and requires RECREATE GLOBAL MEMORY. Space toggles GLOBAL Dream via CAS. View filters never change operation scope. Esc closes a dialog before the route. Files are not sources.",
            )
          }),
      },
    ].map((command) => ({ ...command, category: "Positronic" })),
    bindings: api.ui.dialog.open
      ? [{ key: "escape", cmd: "memory-navigator.close" }]
      : searching()
        ? [
            { key: "escape", cmd: "memory-navigator.close" },
            { key: "return", cmd: "memory-navigator.end-search" },
          ]
        : [
            { key: "q,escape", cmd: "memory-navigator.close" },
            { key: "j,down", cmd: "memory-navigator.next" },
            { key: "k,up", cmd: "memory-navigator.previous" },
            { key: "tab", cmd: "memory-navigator.focus" },
            { key: "c", cmd: "memory-navigator.create" },
            { key: "u", cmd: "memory-navigator.update" },
            { key: "d", cmd: "memory-navigator.delete" },
            { key: "r", cmd: "memory-navigator.recreate" },
            { key: "space", cmd: "memory-navigator.dream" },
            { key: "shift+r", cmd: "memory-navigator.refresh" },
            { key: "shift+a", cmd: "memory-navigator.archive" },
            { key: "p", cmd: "memory-navigator.project" },
            { key: "/", cmd: "memory-navigator.search" },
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
      headerHint="? shortcuts · esc close"
      status={
        busy() ? "Working…" : status() ? status()!.backend : status.loading ? "Loading global memory…" : "Global memory"
      }
      keymap={
        dimensions().width < 100
          ? "c create · r rebuild · ? help"
          : "c create · u update · r rebuild · p filter · / search · ? help · Shift+R refresh · Shift+A archive"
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
            <box flexDirection="column" flexShrink={0}>
              <text>
                Global memory · Dream {value().dreamEnabled ? "enabled" : "disabled"} · next check{" "}
                {value().nextAutomaticCheckAt ?? "not scheduled"}
              </text>
              <Show when={dimensions().width >= 100}>
                <text fg={api.theme.current.textMuted}>Server HOME · global graph · files are not sources</text>
              </Show>
              <Show when={value().coverage}>
                {(coverage) => (
                  <text>
                    Authorized source coverage: {coverage().sources}
                    {coverage().limited ? " (partial)" : ""} · consolidated {coverage().consolidated} · empty{" "}
                    {coverage().empty} · unavailable {coverage().unavailable}
                  </text>
                )}
              </Show>
              <Show
                when={value().eligibility.state !== "unavailable"}
                fallback={<text>Source coverage unavailable · graph {value().graphState}</text>}
              >
                <text>
                  {value().eligibility.pending ?? "unavailable"} pending changes ·{" "}
                  {value().eligibility.recent ?? "unavailable"} recent · {value().eligibility.active ?? "unavailable"}{" "}
                  active sources · graph {value().graphState}
                  {value().eligibility.limited ? " · coverage partial" : ""}
                </text>
              </Show>
              <Show when={dimensions().width >= 100}>
                <text>
                  Last checked {value().lastCheckedAt ?? "never"} · last successful update{" "}
                  {value().lastSuccessfulUpdateAt ?? "never"}
                </text>
              </Show>
            </box>
          )}
        </Show>
        <text flexShrink={0}>
          Filter: {filterLabel()} · sources: sessions / manual · search: {filter().text ?? "none"}
        </text>
        <text flexShrink={0} fg={api.theme.current.primary}>
          Manual graph actions: c Create · u Update · r Force rebuild (preserves manual evidence)
        </text>
        <Show when={searching()}>
          <box flexDirection="row" flexShrink={0}>
            <text>Search (Enter/Esc keeps filter): </text>
            <input
              ref={(value) => {
                input = value
                value.focus()
              }}
              value={search()}
              onInput={(value) => setSearch(value.slice(0, 1000))}
              width="50%"
              focusedTextColor={api.theme.current.text}
              cursorColor={api.theme.current.primary}
            />
          </box>
        </Show>
        <Show when={error() || viewError() || status.error || status()?.diagnostic}>
          <text flexShrink={0} fg={api.theme.current.error}>
            {describeError(error() ?? viewError()) ?? status()?.diagnostic ?? String(status.error)} · Shift+R to retry ·
            Shift+A archive legacy
          </text>
        </Show>
        <Show when={archiveResult()}>
          <text flexShrink={0} fg={archiveResult()?.error ? api.theme.current.error : api.theme.current.success}>
            {archiveResult()?.error
              ? `admin archive failed: ${archiveResult()!.error}`
              : `admin archived ${archiveResult()!.renamed.length} entries to ${archiveResult()!.archive}`}
          </text>
        </Show>
        <Show when={status.loading}>
          <text flexShrink={0}>Loading global Navigator status…</text>
        </Show>
        <Show when={!status.loading && !status() && !status.error && !error() && !viewError()}>
          <text flexShrink={0}>Global status unavailable.</text>
        </Show>
        <Show when={status()?.graphState === "absent"}>
          <text flexShrink={0}>
            Global memory not created yet. No published global graph. Use Create to start one. Press c.
          </text>
        </Show>
        <Show when={graphLoading()}>
          <text flexShrink={0}>Loading graph…</text>
        </Show>
        <Show when={status()?.graphState === "published" && graph()}>
          <box flexDirection="column" flexGrow={1} minHeight={0}>
            <text flexShrink={0}>
              {view() === "graph" ? "Graph" : "List"} · {nodes().length} visible nodes / {graph()?.edges.length ?? 0}{" "}
              edges · page {cursors().length}
            </text>
            <text flexShrink={0}>
              Authorized nodes: {count(graph()?.authorizedTotal)} · filtered: {count(graph()?.filteredTotal)} · partial:{" "}
              {graph()?.truncated ? "yes" : "no"}
            </text>
            <text flexShrink={0}>
              {components().length} components in visible subgraph
              {view() === "graph" && dimensions().width < 100 ? " · Compact view" : ""}
              {graph()?.nextCursor ? " · ] next page" : graph()?.truncated ? " · edge limit reached" : ""}
              {cursors().length > 1 ? " · [ previous page" : ""}
            </text>
            <scrollbox
              ref={(value) => (nodeScroll = value)}
              flexGrow={1}
              minHeight={0}
              verticalScrollbarOptions={{ visible: false }}
            >
              <Show when={view() === "graph" && dimensions().width >= 100 && viewport().height >= 16}>
                <For each={components().slice(0, 3)}>
                  {(component, index) => {
                    const center = component.nodes[0]?.id ?? ""
                    return (
                      <box flexDirection="column">
                        <text fg={api.theme.current.textMuted}>
                          Component {index() + 1} · {component.nodes.length} nodes
                        </text>
                        <Diagram
                          api={api}
                          layout={layout(
                            component.nodes,
                            component.edges,
                            center,
                            Math.max(0, viewport().width || dimensions().width - 4),
                            diagramHeight(),
                            false,
                            selected()?.id,
                          )}
                          truncated={!!graph()?.truncated}
                        />
                      </box>
                    )
                  }}
                </For>
                <Show when={components().length > 3}>
                  <text fg={api.theme.current.textMuted}>
                    {components().length - 3} more disconnected components appear in the node list.
                  </text>
                </Show>
              </Show>
              <For each={nodes()}>
                {(node, index) => (
                  <text
                    ref={(value) => nodeRows.set(node.id, value)}
                    wrapMode="none"
                    fg={
                      index() === selection() && focus() === "graph"
                        ? api.theme.current.primary
                        : api.theme.current.text
                    }
                  >
                    {index() === selection() && focus() === "graph" ? "▶ " : "  "}[{node.kind}]{" "}
                    {clean(node.content).replace(/\s+/g, " ").slice(0, 140)}
                  </text>
                )}
              </For>
            </scrollbox>
            <Show when={selected()}>
              {(node) => (
                <scrollbox
                  ref={(value) => (detailScroll = value)}
                  flexGrow={1}
                  minHeight={0}
                  border={["top"]}
                  borderColor={focus() === "detail" ? api.theme.current.primary : api.theme.current.border}
                >
                  <box flexDirection="column">
                    <text wrapMode="none">Selection: {clean(node().content).replace(/\s+/g, " ").slice(0, 120)}</text>
                    <text>
                      {node().id} · projection revision {node().revision} · {node().updatedAt}
                    </text>
                    <text>{clean(node().content)}</text>
                    <text fg={api.theme.current.textMuted}>Authorized contributions (reference data)</text>
                    <For each={node().contributions}>
                      {(contribution) => (
                        <box flexDirection="column" marginTop={1}>
                          <Show when={contribution.evidence} fallback={<text>Provenance unavailable</text>}>
                            {(evidence) => (
                              <>
                                <text>
                                  Origin: {clean(evidence().origin.projectKey ?? "Without project")} ·{" "}
                                  {evidence().origin.kind} · {evidence().origin.resolution}
                                </text>
                                <text>
                                  Session: {clean(evidence().origin.sessionID ?? "unavailable")} · message:{" "}
                                  {clean(evidence().origin.messageID ?? "unavailable")}
                                </text>
                                <text>
                                  Source revision: {clean(evidence().sourceRevision)} · observed:{" "}
                                  {evidence().observedAt} · validity: {evidence().validity}
                                </text>
                                <text>
                                  Evidence: {clean(evidence().id)} · revision: {clean(evidence().revision)} · extractor:{" "}
                                  {clean(evidence().extractorVersion)}
                                </text>
                              </>
                            )}
                          </Show>
                          <Show when={contribution.label}>
                            <text>{clean(contribution.label ?? "")}</text>
                          </Show>
                          <text>{clean(contribution.content)}</text>
                          <For each={Object.entries(contribution.metadata ?? {})}>
                            {([key, value]) => (
                              <text>
                                {clean(key)}: {clean(value)}
                              </text>
                            )}
                          </For>
                        </box>
                      )}
                    </For>
                    <For
                      each={(graph()?.edges ?? []).filter(
                        (edge) => edge.sourceID === node().id || edge.targetID === node().id,
                      )}
                    >
                      {(edge) => (
                        <text>
                          {edge.sourceID} --{clean(edge.relation)}--&gt; {edge.targetID}
                        </text>
                      )}
                    </For>
                  </box>
                </scrollbox>
              )}
            </Show>
          </box>
        </Show>
        <Show when={status()?.graphState === "published" && graph() && !nodes().length && !graphLoading()}>
          <text>
            {hasFilter()
              ? "No results in this filter. Global memory remains published."
              : graph()?.authorizedTotal === 0
                ? "Graph initialized, no authorized evidence; files are not sources."
                : "Published graph has no visible nodes in this page."}
          </text>
        </Show>
        <text flexShrink={0} wrapMode={dimensions().width < 100 ? "none" : "word"}>
          {describeOperation(operationView(), dimensions().width < 100)} · {operationView()?.result ?? ""}
          {operationView()?.error ? ` · ${operationView()?.error}` : ""}
        </text>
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
          ? "Memory configuration, backend or storage unavailable/incompatible; run `positronic memory admin archive` then Shift+R to retry; original files preserved"
          : error.message
  return `${explanation}${error.code ? ` · ${error.code}` : ""}${error.reason ? ` · ${error.reason}` : ""}`
}
