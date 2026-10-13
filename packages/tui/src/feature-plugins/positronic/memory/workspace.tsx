import type { MemoryEvidence } from "@positronic/memory-graphify/evidence"
/** @jsxImportSource @opentui/solid */
import type { BoxRenderable, ScrollBoxRenderable } from "@opentui/core"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { useTerminalDimensions } from "@opentui/solid"
import { createEffect, createMemo, createResource, createSignal, For, onCleanup, Show } from "solid-js"
import { clean } from "@positronic/memory-graphify/presentation"
import { useBindings } from "../../../keymap"
import { Frame, useCloseRoute } from "../projects/frame"
import { RequestError, memoryApi } from "./api"
import { confirm, prompt } from "./dialogs"
import { layout } from "./layout"
import { Diagram } from "./diagram"
import type { GraphOperation, MemoryContext, MemoryNode, Subgraph } from "./types"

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
  if (!operation) return "No graph operation yet"
  const progress = operation.totalSources
    ? `${operation.processed}/${operation.totalSources} sources`
    : `${operation.processed} sources`
  return `${operation.action} · ${operation.state} · ${operation.phase} · ${progress} · ${operation.batches} batches`
}

export function MemoryWorkspace(props: { api: TuiPluginApi }) {
  return <ProjectWorkspace api={props.api} />
}

function ProjectWorkspace(props: { api: TuiPluginApi }) {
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
  onCleanup(() => requests.abort())
  useCloseRoute(api)

  const [filter, setFilter] = createSignal<MemoryEvidence.ViewFilter>({})
  const [viewport, setViewport] = createSignal({ width: 0, height: 0 })
  const [selection, setSelection] = createSignal(0)
  const [focus, setFocus] = createSignal<"graph" | "detail">("graph")
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal<Error>()
  const [operationID, setOperationID] = createSignal<string>()
  const [operation, setOperation] = createSignal<GraphOperation>()
  let detailScroll: ScrollBoxRenderable | undefined
  const dimensions = useTerminalDimensions()

  const recover = <T,>(work: Promise<T>): Promise<T | undefined> =>
    work.then(
      (value) => (requests.signal.aborted ? undefined : value),
      (cause: unknown) => {
        if (!requests.signal.aborted) {
          const message = cause instanceof Error ? cause.message : String(cause)
          setError(new Error(message))
        }
        return undefined
      },
    )

  const [status, { refetch: refreshStatus }] = createResource(() => recover(memoryApi.navigator(api)))
  const context = createMemo<MemoryContext | undefined>(() => {
    return status() ? { scope: "global" } : undefined
  })
  const [graph, { refetch: refreshGraph }] = createResource(
    () => (status()?.graphState === "published" && context() ? { context: context()!, filter: filter() } : undefined),
    (view) => recover(memoryApi.graph(api, view.context, view.filter)),
  )
  const components = createMemo(() => graphComponents(graph()))
  const nodes = createMemo(() => graph()?.nodes ?? [])
  const selected = createMemo(() => nodes()[Math.min(selection(), Math.max(0, nodes().length - 1))])
  const operationView = createMemo(() => operation() ?? status()?.operation)
  const currentOperationID = createMemo(() => {
    const explicit = operationID()
    if (explicit) return explicit
    const current = status()?.operation
    if (!current) return undefined
    return ["queued", "running"].includes(current.state) ? current.operationID : undefined
  })
  const diagramHeight = createMemo(() =>
    Math.max(8, Math.floor((viewport().height || dimensions().height - 12) / Math.min(components().length || 1, 3))),
  )

  async function refresh() {
    setError(undefined)
    await refreshStatus()
    if (requests.signal.aborted) return
    await refreshGraph()
  }

  createEffect(() => {
    const id = currentOperationID()
    if (!id) return
    let closed = false
    const poll = async () => {
      const value = await recover(memoryApi.operation(api, id))
      if (closed || requests.signal.aborted || !value) return
      setOperation(value)
      // Sincroniza o status a cada tick: o servidor pode ter avancado mesmo
      // que a operacao especifica ainda nao tenha refletido o estado terminal.
      await refreshStatus()
      if (closed || requests.signal.aborted) return
      if (value.state === "success" || value.state === "failed" || value.state === "partial") {
        setOperationID(undefined)
        // Garante que o snapshot final do status foi absorvido apos o termino.
        await refreshStatus()
        if (closed || requests.signal.aborted) return
        if (value.state === "success") {
          await refreshGraph()
          if (closed || requests.signal.aborted) return
          if (value.auditFailed)
            setError(new Error("The graph operation completed, but its audit record could not be written."))
        }
      }
    }
    const timer = setInterval(() => void poll(), 1000)
    void poll()
    onCleanup(() => {
      closed = true
      clearInterval(timer)
    })
  })

  const run = (work: () => Promise<void>) => {
    if (busy() || requests.signal.aborted) return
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
    if (!status()) return
    run(async () => {
      // Freeze the global action, revision, sources and budget shown in the dialog.
      const current = status()
      if (!current || requests.signal.aborted) return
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

      const resolved = status()
      if (!resolved || requests.signal.aborted) return

      const target = "global agent memory"
      const revision = resolved.graphRevision
      let confirmationText: string
      if (action === "delete") {
        confirmationText = `Delete the published graph for ${target}? This removes its graph nodes, including manually written ones. Project settings and source sessions remain. Dream ${resolved.dreamEnabled ? "is enabled and may create a new graph later" : "is disabled"}. Type DELETE GLOBAL MEMORY to confirm.`
        const typed = await prompt(api, `Confirm graph deletion · ${target}`, "", confirmationText)
        if (typed !== "DELETE GLOBAL MEMORY") return
      } else if (action === "recreate") {
        confirmationText = `Recreate the graph for ${target}. Manual evidence supports are preserved. The existing graph stays readable until a new graph is published. This may call the configured LLM within ${resolved.budget.maxBatches} batches, ${resolved.budget.maxAnalysisCalls} analysis calls, and ${resolved.budget.maxDurationMs} ms.`
        const typed = await prompt(
          api,
          "Confirm global recreation",
          "",
          `${confirmationText} Type RECREATE GLOBAL MEMORY to confirm.`,
        )
        if (typed !== "RECREATE GLOBAL MEMORY") return
      } else {
        confirmationText = `${action === "create" ? "Create" : "Update"} the graph for ${target}. This may call the configured LLM within ${resolved.budget.maxBatches} batches, ${resolved.budget.maxAnalysisCalls} analysis calls, and ${resolved.budget.maxDurationMs} ms. Opening the Navigator itself never starts this work.`
        if (!(await confirm(api, `${action === "create" ? "Create" : "Update"} graph`, confirmationText))) return
      }

      const fresh = await memoryApi.navigator(api)
      if (
        fresh.graphRevision !== resolved.graphRevision ||
        fresh.sourceFingerprint !== resolved.sourceFingerprint ||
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
    if (focus() === "detail") {
      detailScroll?.scrollBy(amount)
      return
    }
    setSelection((value) => Math.max(0, Math.min(nodes().length - 1, value + amount)))
  }

  useBindings(() => ({
    commands: [
      { name: "memory-navigator.close", title: "Close Memory Navigator", run: () => api.ui.dialog.clear() },
      { name: "memory-navigator.next", title: "Next graph node", run: () => move(1) },
      { name: "memory-navigator.previous", title: "Previous graph node", run: () => move(-1) },
      {
        name: "memory-navigator.focus",
        title: "Focus graph or detail",
        run: () => setFocus(focus() === "graph" ? "detail" : "graph"),
      },
      { name: "memory-navigator.create", title: "Create graph", run: () => perform("create") },
      { name: "memory-navigator.update", title: "Update graph", run: () => perform("update") },
      { name: "memory-navigator.delete", title: "Delete graph", run: () => perform("delete") },
      { name: "memory-navigator.recreate", title: "Recreate global graph", run: () => perform("recreate") },
      { name: "memory-navigator.dream", title: "Toggle automatic Dream", run: toggleDream },
      {
        name: "memory-navigator.refresh",
        title: "Refresh Navigator",
        // Refresh eh idempotente: nao compete com operacoes em andamento, apenas
        // rele status e grafo para que o operador veja o estado mais recente.
        run: () => {
          if (requests.signal.aborted) return
          void refresh()
        },
      },
      {
        name: "memory-navigator.project",
        title: "Filter global memory by project",
        run: () =>
          run(async () => {
            const key = await prompt(
              api,
              "Filter global memory",
              filter().projectKeys?.[0] ?? "",
              "Enter a project key, or leave empty for all authorized origins. Operations always target the global graph.",
            )
            if (key === undefined || requests.signal.aborted) return
            setFilter(key.trim() ? { projectKeys: [key.trim()] } : {})
          }),
      },
      {
        name: "memory-navigator.help",
        title: "Memory Navigator help",
        run: () =>
          void confirm(
            api,
            "Memory Navigator actions",
            "p selects a registered project. c create · u update · d delete · r delete and recreate · Space toggle automatic Dream. j/k select graph nodes, Tab moves focus between graph and detail, Shift+R refreshes project status and graph. Create, update, and recreate show the configured work budget before starting. Delete requires the exact project key.",
          ),
      },
    ].map((command) => ({ ...command, category: "Positronic" })),
    bindings: api.ui.dialog.open
      ? [{ key: "escape", cmd: "memory-navigator.close" }]
      : [
          { key: "q,escape", cmd: "positronic.close" },
          { key: "j,down", cmd: "memory-navigator.next" },
          { key: "k,up", cmd: "memory-navigator.previous" },
          { key: "tab", cmd: "memory-navigator.focus" },
          { key: "c", cmd: "memory-navigator.create" },
          { key: "u", cmd: "memory-navigator.update" },
          { key: "d", cmd: "memory-navigator.delete" },
          { key: "r", cmd: "memory-navigator.recreate" },
          { key: "space", cmd: "memory-navigator.dream" },
          { key: "shift+r", cmd: "memory-navigator.refresh" },
          { key: "p", cmd: "memory-navigator.project" },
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
          ? "p filter · ? help · R refresh"
          : "p filter · c/u create/update · d/r delete/recreate · Space Global Dream · R refresh"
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
              <text fg={api.theme.current.textMuted}>Server HOME · global graph</text>
              <Show
                when={value().eligibility.state !== "unavailable"}
                fallback={<text>Source coverage unavailable · graph {value().graphState}</text>}
              >
                <text>
                  {value().eligibility.pending} pending changes · {value().eligibility.recent} recent ·{" "}
                  {value().eligibility.active} active sources · graph {value().graphState}
                </text>
              </Show>
              <text>
                Last checked {value().lastCheckedAt ?? "never"} · last successful update{" "}
                {value().lastSuccessfulUpdateAt ?? "never"}
              </text>
            </box>
          )}
        </Show>
        <Show when={error() || status.error || graph.error || status()?.diagnostic}>
          <box flexDirection="column" flexShrink={0}>
            <text fg={api.theme.current.error}>
              {error()?.message ?? status()?.diagnostic ?? String(status.error ?? graph.error)} · Shift+R to retry
            </text>
          </box>
        </Show>
        <Show when={status.loading}>
          <text flexShrink={0}>Loading global Navigator status…</text>
        </Show>
        <Show when={!status.loading && !status() && !status.error && !error() && !graph.error}>
          <text flexShrink={0}>Press p to filter a project.</text>
        </Show>
        <Show when={status()?.graphState === "absent"}>
          <text flexShrink={0}>No published global graph. Use Create to start one.</text>
        </Show>
        <Show when={graph.loading}>
          <text flexShrink={0}>Loading graph…</text>
        </Show>
        <Show when={status()?.graphState === "published" && graph()}>
          <box flexDirection="column" flexGrow={1} minHeight={0}>
            <text flexShrink={0}>
              Graph · {nodes().length} nodes in {components().length} components in visible subgraph
              {graph()?.truncated ? " · bounded overview" : ""}
            </text>
            <scrollbox flexGrow={1} minHeight={0} verticalScrollbarOptions={{ visible: false }}>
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
              <For each={nodes()}>
                {(node, index) => (
                  <text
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
                    <text>
                      {node().id} · {node().metadata?.source ?? "source unavailable"} · {node().updatedAt}
                    </text>
                    <text>{clean(node().content)}</text>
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
        <Show when={status()?.graphState === "published" && !nodes().length && !graph.loading}>
          <text>Published graph has no visible nodes. Use Update to inspect eligible sources.</text>
        </Show>
        <text flexShrink={0}>
          {describeOperation(operationView())} · {operationView()?.result ?? ""}
          {operationView()?.error ? ` · ${operationView()?.error}` : ""}
        </text>
      </box>
    </Frame>
  )
}
