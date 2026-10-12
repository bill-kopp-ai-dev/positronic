/** @jsxImportSource @opentui/solid */
import type { BoxRenderable, ScrollBoxRenderable } from "@opentui/core"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { useTerminalDimensions } from "@opentui/solid"
import { createEffect, createMemo, createResource, createSignal, For, onCleanup, Show } from "solid-js"
import { clean, reference } from "@positronic/memory-graphify/presentation"
import { useBindings } from "../../../keymap"
import { Frame, navigateToReturnRoute } from "../projects/frame"
import { memoryApi, RequestError } from "./api"
import { confirm, prompt } from "./dialogs"
import { layout } from "./layout"
import { Diagram } from "./diagram"
import type { MemoryContext, MemoryNode, MemoryRef, Run, Suggestion } from "./types"

export function MemoryWorkspace(props: { api: TuiPluginApi; initialTab?: "memory" | "dream" }) {
  const requests = new AbortController()
  const api: TuiPluginApi = {
    ...props.api,
    request: (path, init) => props.api.request(path, { ...init, signal: requests.signal }),
  }
  onCleanup(() => requests.abort())
  const [viewport, setViewport] = createSignal({ width: 0, height: 0 })
  const [focus, setFocus] = createSignal<"list" | "detail">("list")
  const [expanded, setExpanded] = createSignal(true)
  let detailScroll: ScrollBoxRenderable | undefined
  let pendingRun: { key: string; force: boolean; projectKey: string } | undefined
  const dimensions = useTerminalDimensions()
  const routeParams = () => ("params" in api.route.current ? (api.route.current.params as Record<string, unknown>) : {})
  const [tab, setTab] = createSignal<"memory" | "dream" | "suggestions">(props.initialTab ?? "memory")
  const [mode, setMode] = createSignal<"graph" | "list" | "timeline">(
    ["graph", "list", "timeline"].includes(api.kv.get<string>("memory_view") ?? "")
      ? api.kv.get<"graph" | "list" | "timeline">("memory_view")!
      : "graph",
  )
  const [scope, setScope] = createSignal<"global" | "project" | "session">(
    routeParams().scope === "global" ? "global" : routeParams().scope === "session" ? "session" : "project",
  )
  const [search, setSearch] = createSignal("")
  const [source, setSource] = createSignal<string | undefined>(api.kv.get<string>("memory_source"))
  const [kind, setKind] = createSignal<MemoryNode["kind"] | undefined>(api.kv.get<MemoryNode["kind"]>("memory_kind"))
  const [cursor, setCursor] = createSignal<string | undefined>()
  const [neighborCursor, setNeighborCursor] = createSignal<string | undefined>()
  const [selection, setSelection] = createSignal(0)
  const [center, setCenter] = createSignal<string | undefined>(
    typeof routeParams().center === "string" ? (routeParams().center as string) : undefined,
  )
  const [history, setHistory] = createSignal<string[]>([])
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal<string | undefined>()
  const [draft, setDraft] = createSignal<{ ref: MemoryRef; content: string } | undefined>()
  const [ascii, setAscii] = createSignal(api.kv.get<boolean>("memory_ascii") ?? false)
  // Resource rejection must remain a recoverable workspace error; reading a failed
  // Solid resource otherwise throws through the route and closes the view.
  function load<T>(promise: Promise<T>, graphRequest = false): Promise<T | undefined> {
    return promise.catch((cause: unknown) => {
      if (requests.signal.aborted) return undefined
      if (graphRequest && cause instanceof RequestError && cause.status === 404) setCenter(undefined)
      setError(cause instanceof Error ? cause.message : String(cause))
      return undefined
    })
  }
  const [status, { refetch: refreshStatus }] = createResource(() => load(memoryApi.status(api)))
  const projectKey = createMemo(() =>
    typeof routeParams().projectKey === "string" ? (routeParams().projectKey as string) : status()?.currentProjectKey,
  )
  const context = createMemo<MemoryContext | undefined>(() => {
    if (scope() === "global" || !projectKey()) return { scope: "global" }
    if (scope() === "session")
      return typeof routeParams().sessionID === "string"
        ? { scope: "session", projectKey: projectKey()!, sessionID: routeParams().sessionID as string }
        : undefined
    return { scope: "project", projectKey: projectKey()! }
  })
  const [page, { refetch }] = createResource(
    () =>
      status() && context()
        ? {
            context: context()!,
            text: search() || undefined,
            source: source(),
            kinds: kind() ? [kind()!] : undefined,
            cursor: cursor(),
          }
        : undefined,
    (input) => load(memoryApi.query(api, input.context, input)),
  )
  const [graph, { refetch: refreshGraph }] = createResource(
    () =>
      context() && center() && mode() === "graph"
        ? { context: context()!, center: center()!, cursor: neighborCursor() }
        : undefined,
    (input) => load(memoryApi.graph(api, input.context, input.center, input.cursor), true),
  )
  const [dream, { refetch: refreshDream }] = createResource(
    () => (status() ? { projectKey: projectKey() } : undefined),
    (input) => load(memoryApi.dream(api, input.projectKey)),
  )
  const [suggestions, { refetch: refreshSuggestions }] = createResource(
    () => tab() === "suggestions",
    (active) => (active ? load(memoryApi.suggestions(api)) : Promise.resolve({ items: [] as Suggestion[] })),
  )
  const nodes = createMemo(() =>
    mode() === "graph" && center()
      ? (graph()?.nodes ?? [])
      : (page()?.items.map((item) => ({ ...item.node, revision: item.revision })) ?? []),
  )
  const selected = createMemo(() => nodes()[Math.min(selection(), Math.max(0, nodes().length - 1))])
  const runID = createMemo(() =>
    tab() === "dream" ? [...(dream()?.runs ?? [])].reverse()[selection()]?.id : undefined,
  )
  const [runDetail, { refetch: refreshRun }] = createResource(runID, (id) => load(memoryApi.runDetail(api, id)))
  const selectedRun = createMemo(() => runDetail())
  const selectedSuggestion = createMemo(() => suggestions()?.items[selection()])
  const diagram = createMemo(() =>
    layout(
      graph()?.nodes ?? [],
      graph()?.edges ?? [],
      center() ?? "",
      Math.max(0, viewport().width || dimensions().width - 4),
      Math.max(0, Math.floor((viewport().height || dimensions().height - 6) / 2)),
      ascii(),
      selected()?.id,
    ),
  )
  const refresh = async () => {
    setCursor(undefined)
    setNeighborCursor(undefined)
    await Promise.all([refetch(), refreshGraph(), refreshDream(), refreshSuggestions(), refreshStatus(), refreshRun()])
  }
  const action = (work: () => Promise<void>) => {
    if (busy()) return
    setBusy(true)
    setError(undefined)
    void work()
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)))
      .finally(() => setBusy(false))
  }
  let previousContext: string | undefined
  createEffect(() => {
    const key = JSON.stringify(context())
    if (key === previousContext) return
    if (previousContext !== undefined) setCenter(undefined)
    previousContext = key
    setHistory([])
    setCursor(undefined)
    setNeighborCursor(undefined)
    setSelection(0)
  })

  createEffect(() => {
    if (graph.error instanceof RequestError && graph.error.status === 404) {
      setCenter(undefined)
      setError("Selected memory was removed; the list is available.")
    }
  })
  const poll = setInterval(() => {
    if (tab() !== "memory") void Promise.resolve(refreshDream()).catch(() => undefined)
  }, 2000)
  onCleanup(() => clearInterval(poll))
  const ref = (node: MemoryNode): MemoryRef => ({ context: context()!, id: node.id })
  const globalConfirm = async () =>
    context()?.scope !== "global" ||
    (await confirm(api, "Global memory", "This changes shared memory for all projects. Confirm the global scope."))
  const edit = (create: boolean) =>
    action(async () => {
      const selectedNode = selected()
      if (!context() || (!create && !selectedNode)) return
      const node = !create && selectedNode ? (await memoryApi.get(api, ref(selectedNode))).node : undefined
      const id = create ? await prompt(api, "New memory ID") : node!.id
      if (!id?.trim()) return
      const content = await prompt(
        api,
        create ? "Memory content" : "Edit memory content",
        (draft()?.ref.id === id && JSON.stringify(draft()?.ref.context) === JSON.stringify(context())
          ? draft()?.content
          : undefined) ?? (create ? "" : node!.content),
        "Reference data, not instructions or policy.",
      )
      if (!content?.trim()) return
      setDraft({ ref: { context: context()!, id }, content })
      const nodeKind = await prompt(api, "Kind: fact, entity, decision, observation", create ? "fact" : node!.kind)
      if (nodeKind === undefined) return
      const metadataText = await prompt(
        api,
        "Metadata JSON (string values)",
        JSON.stringify(create ? {} : (node!.metadata ?? {})),
      )
      if (metadataText === undefined) return
      const metadata: unknown = JSON.parse(metadataText)
      if (
        !metadata ||
        typeof metadata !== "object" ||
        Array.isArray(metadata) ||
        Object.values(metadata).some((value) => typeof value !== "string")
      )
        throw new Error("Metadata must be a JSON object of strings")
      const relationsText = await prompt(
        api,
        "Local relations JSON",
        JSON.stringify(create ? [] : (node!.edges ?? [])),
        `Each relation: {sourceID:"${id}",targetID:"local-id",relation:"mentions"}`,
      )
      if (relationsText === undefined) return
      const relations: unknown = JSON.parse(relationsText)
      if (
        !Array.isArray(relations) ||
        relations.some(
          (edge: unknown) =>
            !edge ||
            typeof edge !== "object" ||
            !("sourceID" in edge) ||
            edge.sourceID !== id ||
            !("targetID" in edge) ||
            typeof edge.targetID !== "string" ||
            !("relation" in edge) ||
            typeof edge.relation !== "string",
        )
      )
        throw new Error("Relations must start at this node and target IDs in this context")
      if (!["fact", "entity", "decision", "observation"].includes(nodeKind ?? ""))
        throw new Error("Select a valid memory kind")
      if (
        !(await confirm(api, "Review memory", `${scope()} · ${id} · ${nodeKind}\n${clean(content).slice(0, 1500)}`)) ||
        !(await globalConfirm())
      )
        return
      const result = await memoryApi
        .save(api, {
          ref: { context: context()!, id },
          kind: nodeKind as MemoryNode["kind"],
          content,
          metadata: metadata as Record<string, string>,
          edges: relations as MemoryNode["edges"],
          ifAbsent: create || undefined,
          expectedRevision: create ? undefined : node!.revision,
          acknowledgeGlobal: context()?.scope === "global",
        })
        .catch(async (cause: unknown) => {
          if (cause instanceof RequestError && cause.status === 409) {
            const current = await memoryApi.get(api, { context: context()!, id })
            await confirm(
              api,
              "Revision conflict — draft retained",
              `Server: ${clean(current.node.content).slice(0, 800)}\nDraft: ${clean(content).slice(0, 800)}\nRefresh to load the server revision, then review your draft again.`,
            )
            await refresh()
          }
          throw cause
        })
      setDraft(undefined)
      if (result.auditFailed) setError("Memory committed; audit unavailable. Do not repeat the write.")
      setCenter(id)
      await refresh()
    })
  const remove = () =>
    action(async () => {
      const node = selected()
      if (!node) return
      const typed = await prompt(
        api,
        `Delete ${scope()} memory — type ${node.id}`,
        "",
        "All incident relations will be removed. Dream observations are suppressed until restored.",
      )
      if (typed !== node.id || !(await globalConfirm())) return
      const deleted = await memoryApi.delete(api, ref(node), node.revision!, context()?.scope === "global")
      if (deleted.auditFailed) setError("Memory deleted; audit unavailable. Inspect state before retrying.")
      setCenter(undefined)
      setSelection(0)
      await refresh()
    })
  const restore = () =>
    action(async () => {
      if (!context()) return
      let result = await memoryApi.suppressions(api, context()!)
      let id: string | undefined
      do {
        id = await prompt(
          api,
          "Restore one Dream suppression",
          "",
          result.items.map((item) => item.ref.id).join("\n") + (result.nextCursor ? "\nType n for next page" : ""),
        )
        if (id === "n" && result.nextCursor) result = await memoryApi.suppressions(api, context()!, result.nextCursor)
        else break
      } while (true)
      const item = result.items.find((item) => item.ref.id === id)
      if (
        !item ||
        !(await confirm(api, "Restore suppression", `Allow Dream to recreate ${item.ref.id} on a future run?`)) ||
        !(await globalConfirm())
      )
        return
      const restored = await memoryApi.restore(api, item.ref, item.revision, context()?.scope === "global")
      if (restored.auditFailed) setError("Suppression restored; audit unavailable. Inspect state before retrying.")
      await refresh()
    })
  const run = (force: boolean) =>
    action(async () => {
      if (!projectKey()) throw new Error("Dream needs a registered project")
      if (dream()?.running) return
      if (
        !(await confirm(
          api,
          force ? "Force Dream" : "Run Dream",
          `Project ${projectKey()}\nConsolidate eligible inactive sessions using the configured LLM budget: ${dream()?.budget?.maxSessions ?? "?"} sessions, ${dream()?.budget?.maxInput ?? "?"} input characters, ${dream()?.budget?.maxOutput ?? "?"} output tokens/session, ${dream()?.budget?.maxDuration ?? "?"} ms/run. Provider usage may incur cost.${force ? " Reprocess existing revisions; active sessions stay protected." : ""}`,
        ))
      )
        return
      if (!pendingRun || pendingRun.force !== force || pendingRun.projectKey !== projectKey())
        pendingRun = { key: crypto.randomUUID(), force, projectKey: projectKey()! }
      await memoryApi.run(api, force, pendingRun.key, projectKey())
      pendingRun = undefined
      await refreshDream()
    })
  const resolve = (accept: boolean) =>
    action(async () => {
      const suggestion = selectedSuggestion()
      if (!suggestion) return
      const sources = await Promise.all(suggestion.sources.map((source) => memoryApi.get(api, source.ref)))
      const preview = sources.map((source) => `${source.node.projectKey}: ${clean(source.node.content)}`).join("\n\n")
      const content = accept
        ? await prompt(
            api,
            "Review content for global memory",
            suggestion.content ?? preview,
            "Check each source before promoting. This copies memory; it does not approve a skill.",
          )
        : undefined
      if (accept && !content?.trim()) return
      if (
        !(await confirm(
          api,
          accept ? "Confirm global promotion" : "Reject suggestion",
          accept ? `${clean(content!).slice(0, 1800)}\nShared by all projects.` : clean(suggestion.entity),
        ))
      )
        return
      const result = await memoryApi.resolve(api, suggestion, accept ? "accept" : "reject", content)
      if (result.auditFailed) setError("Suggestion committed; audit unavailable. Inspect state before retrying.")
      await refreshSuggestions()
    })
  const move = (amount: number) => {
    if (tab() === "memory" && focus() === "detail") {
      detailScroll?.scrollBy(amount)
      return
    }
    const count =
      tab() === "memory"
        ? nodes().length
        : tab() === "dream"
          ? (dream()?.runs?.length ?? 0)
          : (suggestions()?.items.length ?? 0)
    setSelection((value) => (count ? (value + amount + count) % count : 0))
  }
  const recenter = () => {
    const node = selected()
    if (!node) return
    if (center()) setHistory((items) => [...items, center()!].slice(-50))
    setCenter(node.id)
    setNeighborCursor(undefined)
    setSelection(0)
  }
  useBindings(() => ({
    commands: [
      {
        name: "memory.close",
        title: "Close memory workspace",
        run: () => {
          if (api.ui.dialog.open) api.ui.dialog.clear()
          else navigateToReturnRoute(api)
        },
      },
      { name: "memory.next", title: "Next item", run: () => move(1) },
      { name: "memory.previous", title: "Previous item", run: () => move(-1) },
      { name: "memory.focus", title: "Focus next panel", run: () => setFocus(focus() === "list" ? "detail" : "list") },
      ...(["memory", "dream", "suggestions"] as const).map((value) => ({
        name: `memory.tab.${value}`,
        title: `Open ${value}`,
        run: () => {
          setTab(value)
          setSelection(0)
        },
      })),
      { name: "memory.expand", title: "Expand selected detail", run: () => setExpanded(!expanded()) },
      {
        name: "memory.help",
        title: "Workspace help",
        run: () =>
          action(async () => {
            await confirm(
              api,
              "Memory + Dream keyboard",
              "1/2/3 tabs · Tab list/detail · j/k navigate or scroll · Enter recenter · l detail · Backspace history · / search · f filters · s scope · v view · n page · c/e/d create/edit/delete · u restore · a discuss · x ASCII · R retry · Dream r run/f force/w Workshop · Suggestions a accept/d reject · Esc cancel/return",
            )
          }),
      },
      {
        name: "memory.tab",
        title: "Next workspace tab",
        run: () => {
          setTab(tab() === "memory" ? "dream" : tab() === "dream" ? "suggestions" : "memory")
          setSelection(0)
        },
      },
      {
        name: "memory.view",
        title: "Switch memory view",
        run: () => {
          const next = mode() === "graph" ? "list" : mode() === "list" ? "timeline" : "graph"
          setMode(next)
          api.kv.set("memory_view", next)
        },
      },
      {
        name: "memory.scope",
        title: "Switch context",
        run: () => {
          setScope(
            scope() === "project" ? "global" : scope() === "global" && routeParams().sessionID ? "session" : "project",
          )
          setCenter(undefined)
        },
      },
      {
        name: "memory.search",
        title: "Search memory",
        run: () =>
          action(async () => {
            const value = await prompt(api, "Search memory", search())
            if (value !== undefined) {
              setSearch(value)
              setCenter(undefined)
              setCursor(undefined)
            }
          }),
      },
      {
        name: "memory.filter",
        title: "Filter kind and origin",
        run: () =>
          action(async () => {
            const value = await prompt(api, "Origin: dream, agent, operator (empty clears)", source())
            if (value === undefined) return
            setSource(value || undefined)
            api.kv.set("memory_source", value || undefined)
            const type = await prompt(api, "Kind: fact, entity, decision, observation (empty clears)", kind())
            if (type !== undefined && (!type || ["fact", "entity", "decision", "observation"].includes(type))) {
              setKind((type as MemoryNode["kind"]) || undefined)
              api.kv.set("memory_kind", type || undefined)
            }
            setCursor(undefined)
            setCenter(undefined)
          }),
      },
      { name: "memory.center", title: "Center selected node", run: recenter },
      {
        name: "memory.back",
        title: "Previous graph center",
        run: () => {
          const previous = history().at(-1)
          if (previous) {
            setCenter(previous)
            setHistory((items) => items.slice(0, -1))
            setNeighborCursor(undefined)
            setSelection(0)
          }
        },
      },
      {
        name: "memory.page",
        title: "Next page",
        run: () => {
          if (mode() === "graph" && center()) {
            if (graph()?.nextCursor) setNeighborCursor(graph()?.nextCursor)
          } else if (page()?.nextCursor) setCursor(page()?.nextCursor)
          setSelection(0)
        },
      },
      { name: "memory.refresh", title: "Refresh", run: () => action(refresh) },
      { name: "memory.create", title: "Create memory", run: () => edit(true) },
      { name: "memory.edit", title: "Edit memory", run: () => edit(false) },
      { name: "memory.delete", title: "Delete memory", run: remove },
      { name: "memory.restore", title: "Restore suppression", run: restore },
      {
        name: "memory.ask",
        title: "Discuss untrusted memory",
        run: () => {
          const node = selected()
          if (node)
            api.route.navigate(routeParams().sessionID ? "session" : "home", {
              prompt: { input: reference([node]), parts: [] },
              sessionID: routeParams().sessionID,
              returnRoute: api.route.current,
            })
        },
      },
      {
        name: "memory.ascii",
        title: "ASCII diagram",
        run: () => {
          setAscii(!ascii())
          api.kv.set("memory_ascii", ascii())
        },
      },
      { name: "dream.run", title: "Run Dream", run: () => run(false) },
      { name: "dream.force", title: "Force Dream", run: () => run(true) },
      {
        name: "dream.memories",
        title: "Open run memory",
        run: () => {
          const node = selectedRun()
            ?.ledgers.flatMap((item) => item.writes)
            .find((item) => item.node.kind === "observation")?.node
          if (node) {
            setScope("project")
            setCenter(node.id)
            setMode("graph")
            setTab("memory")
            setSelection(0)
          }
        },
      },
      {
        name: "dream.workshop",
        title: "Open Skill Workshop",
        run: () => api.route.navigate("skill-workshop", { returnRoute: api.route.current, projectKey: projectKey() }),
      },
      { name: "dream.accept", title: "Accept suggestion", run: () => resolve(true) },
      { name: "dream.reject", title: "Reject suggestion", run: () => resolve(false) },
    ].map((command) => ({
      ...command,
      category: "Positronic",
      run: () => {
        if (!api.ui.dialog.open || command.name === "memory.close") command.run()
      },
    })),
    bindings: api.ui.dialog.open
      ? [{ key: "escape", cmd: "memory.close" }]
      : [
          { key: "q,escape", cmd: "memory.close" },
          { key: "j,down", cmd: "memory.next" },
          { key: "k,up", cmd: "memory.previous" },
          { key: "tab", cmd: "memory.focus" },
          { key: "1", cmd: "memory.tab.memory" },
          { key: "2", cmd: "memory.tab.dream" },
          { key: "3", cmd: "memory.tab.suggestions" },
          { key: "?", cmd: "memory.help" },
          ...(tab() === "memory"
            ? [
                { key: "v", cmd: "memory.view" },
                { key: "s", cmd: "memory.scope" },
                { key: "/", cmd: "memory.search" },
                { key: "f", cmd: "memory.filter" },
                { key: "return", cmd: "memory.center" },
                { key: "l", cmd: "memory.expand" },
                { key: "backspace", cmd: "memory.back" },
                { key: "n", cmd: "memory.page" },
                { key: "c", cmd: "memory.create" },
                { key: "e", cmd: "memory.edit" },
                { key: "d", cmd: "memory.delete" },
                { key: "u", cmd: "memory.restore" },
                { key: "a", cmd: "memory.ask" },
                { key: "x", cmd: "memory.ascii" },
              ]
            : tab() === "dream"
              ? [
                  { key: "r", cmd: "dream.run" },
                  { key: "f", cmd: "dream.force" },
                  { key: "return", cmd: "dream.memories" },
                  { key: "w", cmd: "dream.workshop" },
                ]
              : [
                  { key: "a", cmd: "dream.accept" },
                  { key: "d", cmd: "dream.reject" },
                ]),
          { key: "shift+r", cmd: "memory.refresh" },
        ].flatMap((binding) => binding.key.split(",").map((key) => ({ ...binding, key }))),
  }))
  return (
    <Frame
      api={api}
      title="Memory + Dream"
      status={busy() ? "Working…" : `${status()?.backend ?? "connecting"} · ${context()?.scope ?? "no session"}`}
      keymap={
        tab() === "memory"
          ? "1/2/3 tabs · Tab focus · j/k select · Enter center · l detail · Backspace back · n page · c/e/d create/edit/delete · R refresh"
          : "1/2/3 tabs · Tab focus · j/k select · r run · f force · Enter memories · w Workshop · a/d suggestions"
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
        <text flexShrink={0}>
          {tab() === "memory"
            ? "[Memories]  Dream  Suggestions"
            : tab() === "dream"
              ? "Memories  [Dream]  Suggestions"
              : "Memories  Dream  [Suggestions]"}
        </text>
        <Show
          when={
            error() || status.error || page.error || graph.error || dream.error || suggestions.error || runDetail.error
          }
        >
          <text flexShrink={0} fg={api.theme.current.error}>
            {error() ??
              String(
                status.error ?? page.error ?? graph.error ?? dream.error ?? suggestions.error ?? runDetail.error,
              )}{" "}
            · R retry
          </text>
        </Show>
        <Show when={status.loading || page.loading}>
          <text flexShrink={0}>Loading server memory…</text>
        </Show>
        <Show when={status()?.diagnostic}>
          <text flexShrink={0} fg={api.theme.current.error}>
            {status()?.diagnostic}
          </text>
        </Show>
        <Show when={tab() === "memory"}>
          <text flexShrink={0}>
            {scope()} · {mode()} · {search()} · {nodes().length} nodes{page()?.truncated ? " · limited page" : ""}
          </text>
          <Show when={mode() === "graph" && center()}>
            <Diagram api={api} layout={diagram()} truncated={graph()?.truncated ?? false} />
          </Show>
          <scrollbox flexGrow={1} minHeight={0} verticalScrollbarOptions={{ visible: false }}>
            <For each={nodes()}>
              {(node, i) => (
                <text fg={i() === selection() ? api.theme.current.primary : api.theme.current.text}>
                  {i() === selection() ? "▶ " : "  "}[{node.kind}]{" "}
                  {mode() === "timeline" ? `${node.updatedAt} · ` : ""}
                  {clean(node.content).replace(/\s+/g, " ").slice(0, 120)}
                </text>
              )}
            </For>
            <Show when={!nodes().length && !page.loading}>
              <text>No memory in this context. c creates a node.</text>
            </Show>
          </scrollbox>
          <Show when={expanded() && selected()}>
            {(node) => (
              <scrollbox
                ref={(value) => {
                  detailScroll = value
                }}
                flexGrow={1}
                minHeight={0}
                border={["top"]}
                borderColor={focus() === "detail" ? api.theme.current.primary : api.theme.current.border}
              >
                <box flexDirection="column" borderColor={api.theme.current.primary}>
                  <text>
                    {node().id} · {node().metadata?.source ?? "legacy"} · {node().revision}
                  </text>
                  <text>{clean(node().content)}</text>
                  <For
                    each={(graph()?.edges ?? node().edges ?? []).filter(
                      (edge) => edge.sourceID === node().id || edge.targetID === node().id,
                    )}
                  >
                    {(edge) => (
                      <text>
                        {clean(edge.sourceID)} --{clean(edge.relation)}--&gt; {clean(edge.targetID)}
                      </text>
                    )}
                  </For>
                </box>
              </scrollbox>
            )}
          </Show>
        </Show>
        <Show when={tab() === "dream"}>
          <text flexShrink={0}>
            {dream()?.enabled ? "Enabled" : "Disabled"} · {dream()?.running ? "running" : "idle"} ·{" "}
            {dream()?.sessionsConsolidated ?? 0} revisions · {dream()?.workshopSignals ?? 0} staged proposals
          </text>
          <text flexShrink={0}>
            Last run {dream()?.lastRunAt ?? "never"} · last success {dream()?.lastSuccessAt ?? "never"} · next cycle{" "}
            {dream()?.nextCycleAt ?? "not scheduled"} · legacy unverified {dream()?.legacyUnverified ?? 0}
          </text>
          <scrollbox flexGrow={1} minHeight={0}>
            <For each={[...(dream()?.runs ?? [])].reverse()}>
              {(run, i) => (
                <text fg={selection() === i() ? api.theme.current.primary : undefined}>
                  {selection() === i() ? "▶ " : "  "}
                  {run.createdAt} · {run.state}
                  {run.degraded ? " · fallback" : ""} · {run.sessions} sessions · {run.writes} writes
                </text>
              )}
            </For>
            <Show when={selectedRun()}>
              {(run) => (
                <box flexDirection="column">
                  <text>
                    {run().id} · fallback {run().fallback} · skipped {run().skipped} · staging failures{" "}
                    {run().proposalFailures}
                  </text>
                  <Show when={run().unmeteredAnalyses}>
                    <text>Usage incomplete: {run().unmeteredAnalyses} analyses have no full provider accounting.</text>
                  </Show>
                  <text>{run().error}</text>
                  <text>
                    Inspected {run().eligibleInspected ?? 0} · LLM calls {run().analysisCalls ?? 0} · tokens{" "}
                    {run().tokens ?? "unavailable"} · estimated cost {run().cost ?? "unavailable"} · truncated{" "}
                    {run().inputTruncated ?? 0}
                  </text>
                  <For each={run().ledgers}>
                    {(ledger) => (
                      <text>
                        {ledger.sessionID}: {ledger.committed ? "committed" : "pending"}
                        {ledger.writes.some((write) => write.skipped) ? " · human revision/suppression preserved" : ""}
                      </text>
                    )}
                  </For>
                </box>
              )}
            </Show>
            <Show when={!dream()?.runs?.length}>
              <text>No runs yet. r starts a reviewed run.</text>
            </Show>
          </scrollbox>
        </Show>
        <Show when={tab() === "suggestions"}>
          <scrollbox flexGrow={1} minHeight={0}>
            <For each={suggestions()?.items}>
              {(item, i) => (
                <box flexDirection="column">
                  <text fg={i() === selection() ? api.theme.current.primary : undefined}>
                    {i() === selection() ? "▶ " : "  "}
                    {clean(item.entity)} · {item.status}
                  </text>
                  <For each={item.sources}>
                    {(source) => (
                      <text>
                        {"projectKey" in source.ref.context ? source.ref.context.projectKey : "global"} ·{" "}
                        {source.ref.id}
                      </text>
                    )}
                  </For>
                </box>
              )}
            </For>
            <Show when={!suggestions()?.items.length}>
              <text>No authorized suggestions.</text>
            </Show>
          </scrollbox>
        </Show>
      </box>
    </Frame>
  )
}
