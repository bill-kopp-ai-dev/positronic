/** @jsxImportSource @opentui/solid */
import { Effect } from "effect"
import { MemoryExplorer } from "@positronic/memory-explorer"
import { MemoryGraph } from "@positronic/memory-graphify"
import { Paths } from "@positronic/projects"
import type { TuiPlugin, TuiPluginApi, TuiRouteCurrent } from "@opencode-ai/plugin/tui"
import { TextAttributes } from "@opentui/core"
import { createEffect, createMemo, createResource, createSignal, For, Match, Show, Switch } from "solid-js"
import { useBindings } from "../../keymap"
import type { BuiltinTuiPlugin } from "../builtins"

const ROUTE = "memory"
const VIEW_NAMES = ["graph", "list", "timeline"] as const
type ViewName = (typeof VIEW_NAMES)[number]
type Scope = "global" | "project" | "session"

function isScope(value: unknown): value is Scope {
  return value === "global" || value === "project" || value === "session"
}

function isView(value: unknown): value is ViewName {
  return value === "graph" || value === "list" || value === "timeline"
}

function isRoute(value: unknown): value is TuiRouteCurrent {
  if (typeof value !== "object" || value === null || !("name" in value) || typeof value.name !== "string") return false
  if (value.name !== "session") return true
  return "params" in value && typeof value.params === "object" && value.params !== null && "sessionID" in value.params && typeof value.params.sessionID === "string"
}

function params(api: TuiPluginApi) {
  const value: Record<string, unknown> | undefined = "params" in api.route.current ? api.route.current.params : undefined
  const scope = isScope(value?.scope) ? value.scope : "project"
  const projectKey = typeof value?.projectKey === "string" ? value.projectKey : Paths.projectKeyForPath(api.state.path.directory)
  const sessionID = typeof value?.sessionID === "string" ? value.sessionID : undefined
  const returnRoute = isRoute(value?.returnRoute) ? value.returnRoute : undefined
  return { scope, projectKey, sessionID, returnRoute }
}

function MemoryExplorerView(props: { api: TuiPluginApi }) {
  const explorer = MemoryExplorer.make(MemoryGraph.make(Paths.resolvePositronicPaths()))
  const [view, setView] = createSignal<ViewName>(isView(props.api.kv.get("memory_explorer_view")) ? props.api.kv.get("memory_explorer_view") : "graph")
  const [search, setSearch] = createSignal("")
  const [selectedID, setSelectedID] = createSignal<string | undefined>()
  const [expanded, setExpanded] = createSignal(false)
  const request = createMemo(() => {
    const route = params(props.api)
    return {
      scope: route.scope,
      ...(route.scope === "global" ? {} : { projectKey: route.projectKey }),
      ...(route.scope === "session" && route.sessionID ? { sessionID: route.sessionID } : {}),
      ...(search() ? { text: search() } : {}),
      limit: 1000,
    } as const
  })
  const [graph] = createResource(request, (query) => Effect.runPromise(explorer.graph(query)))
  const [timeline] = createResource(request, (query) => Effect.runPromise(explorer.timeline(query)))
  const selected = createMemo(() => graph()?.nodes.find((node) => node.id === selectedID()) ?? graph()?.nodes[0])
  const [neighbors] = createResource(
    () => expanded() && selected() ? { query: request(), nodeID: selected()!.id } : undefined,
    (input) => Effect.runPromise(explorer.neighbors(input.query, input.nodeID)),
  )
  const displayed = createMemo(() => {
    if (view() === "timeline") return timeline() ?? []
    if (view() === "graph" && expanded()) return neighbors()?.nodes ?? []
    return graph()?.nodes ?? []
  })
  const edges = createMemo(() => view() === "graph" && expanded() ? neighbors()?.edges ?? [] : graph()?.edges ?? [])

  createEffect(() => {
    const nodes = displayed()
    if (!nodes.some((node) => node.id === selectedID())) setSelectedID(nodes[0]?.id)
  })

  const move = (offset: number) => {
    const nodes = displayed()
    const current = nodes.findIndex((node) => node.id === selected()?.id)
    const next = nodes[(current + offset + nodes.length) % nodes.length]
    if (next) setSelectedID(next.id)
  }

  const changeScope = () => {
    const route = params(props.api)
    props.api.ui.dialog.replace(() => (
      <props.api.ui.DialogSelect
        title="Memory scope"
        current={route.scope}
        options={[
          { title: "Global", value: "global" as const, description: "Shared Positronic memory" },
          { title: "Project", value: "project" as const, description: "Current project memory" },
          { title: "Session", value: "session" as const, description: "Current session memory", disabled: !route.sessionID },
        ]}
        onSelect={(option) => {
          props.api.route.navigate(ROUTE, {
            scope: option.value,
            projectKey: route.projectKey,
            sessionID: route.sessionID,
            returnRoute: route.returnRoute,
          })
          props.api.ui.dialog.clear()
        }}
      />
    ))
  }

  useBindings(() => ({
    commands: [
      {
        name: "memory.close",
        title: "Close Memory Explorer",
        category: "Positronic",
        run() {
          const route = params(props.api).returnRoute
          props.api.route.navigate(route?.name ?? "home", route && "params" in route ? route.params : undefined)
        },
      },
      { name: "memory.next", title: "Next memory node", category: "Positronic", run: () => move(1) },
      { name: "memory.previous", title: "Previous memory node", category: "Positronic", run: () => move(-1) },
      {
        name: "memory.view",
        title: "Switch memory view",
        category: "Positronic",
        run() {
          const next = VIEW_NAMES[(VIEW_NAMES.indexOf(view()) + 1) % VIEW_NAMES.length]
          setView(next)
          props.api.kv.set("memory_explorer_view", next)
        },
      },
      { name: "memory.scope", title: "Switch memory scope", category: "Positronic", run: changeScope },
      {
        name: "memory.search",
        title: "Search memory",
        category: "Positronic",
        run() {
          props.api.ui.dialog.replace(() => (
            <props.api.ui.DialogPrompt
              title="Search memory"
              value={search()}
              placeholder="Search content and metadata"
              onConfirm={(value) => {
                setExpanded(false)
                setSearch(value.trim())
                props.api.ui.dialog.clear()
              }}
            />
          ))
        },
      },
      {
        name: "memory.neighbors",
        title: "Expand selected node neighbors",
        category: "Positronic",
        run() {
          if (!selected()) return
          setExpanded((value) => !value)
        },
      },
      {
        name: "memory.ask",
        title: "Ask agent about selected memory",
        category: "Positronic",
        run() {
          const node = selected()
          if (!node) return
          props.api.route.navigate("home", { prompt: { input: explorer.askContext(node), parts: [] } })
        },
      },
    ],
    bindings: [
      { key: "q,escape", cmd: "memory.close", desc: "Close Memory Explorer" },
      { key: "j,down", cmd: "memory.next", desc: "Next memory node" },
      { key: "k,up", cmd: "memory.previous", desc: "Previous memory node" },
      { key: "v", cmd: "memory.view", desc: "Switch graph/list/timeline" },
      { key: "s", cmd: "memory.scope", desc: "Switch memory scope" },
      { key: "/", cmd: "memory.search", desc: "Search memory" },
      { key: "l,enter", cmd: "memory.neighbors", desc: "Expand neighbors" },
      { key: "a", cmd: "memory.ask", desc: "Ask agent about node" },
    ],
  }))

  return (
    <box flexDirection="column" width="100%" height="100%" paddingLeft={1} paddingRight={1}>
      <box flexShrink={0} justifyContent="space-between">
        <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.text}>
          Memory Explorer
        </text>
        <text fg={props.api.theme.current.textMuted}>
          {params(props.api).scope} · {view()} · {displayed().length} nodes
        </text>
      </box>
      <Show when={search()}>
        <text flexShrink={0} fg={props.api.theme.current.info}>
          Search: {search()}
        </text>
      </Show>
      <Switch>
        <Match when={graph.loading || timeline.loading}>
          <box flexGrow={1} alignItems="center" justifyContent="center">
            <text fg={props.api.theme.current.textMuted}>Loading memory…</text>
          </box>
        </Match>
        <Match when={graph.error || timeline.error}>
          <box flexGrow={1} alignItems="center" justifyContent="center">
            <text fg={props.api.theme.current.error}>Unable to load this memory context.</text>
          </box>
        </Match>
        <Match when={displayed().length === 0}>
          <box flexGrow={1} alignItems="center" justifyContent="center">
            <text fg={props.api.theme.current.textMuted}>No memory nodes in this context.</text>
          </box>
        </Match>
        <Match when={true}>
          <box flexGrow={1} minHeight={0} flexDirection="row">
            <scrollbox width="45%" minHeight={0} verticalScrollbarOptions={{ visible: false }}>
              <For each={displayed()}>
                {(node) => (
                  <box paddingRight={1} backgroundColor={selected()?.id === node.id ? props.api.theme.current.backgroundElement : undefined}>
                    <text fg={selected()?.id === node.id ? props.api.theme.current.primary : props.api.theme.current.text}>
                      [{node.kind}] {node.content.replaceAll("\n", " ")}
                    </text>
                    <text fg={props.api.theme.current.textMuted}>{view() === "timeline" ? node.updatedAt : node.id}</text>
                  </box>
                )}
              </For>
            </scrollbox>
            <box width="55%" minHeight={0} paddingLeft={1} border={["left"]} borderColor={props.api.theme.current.border} flexDirection="column">
              <Show when={selected()} fallback={<text fg={props.api.theme.current.textMuted}>Select a memory node.</text>}>
                {(node) => (
                  <>
                    <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.text}>
                      {node().kind} · {node().id}
                    </text>
                    <text fg={props.api.theme.current.textMuted}>{node().updatedAt}</text>
                    <text fg={props.api.theme.current.text}>{node().content}</text>
                    <Show when={Object.keys(node().metadata ?? {}).length > 0}>
                      <text fg={props.api.theme.current.textMuted}>
                        {Object.entries(node().metadata ?? {}).map(([key, value]) => `${key}: ${value}`).join(" · ")}
                      </text>
                    </Show>
                    <Show when={view() === "graph"}>
                      <box paddingTop={1} flexDirection="column">
                        <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.textMuted}>
                          Relations {expanded() ? "(expanded)" : ""}
                        </text>
                        <For each={edges().filter((edge) => edge.sourceID === node().id || edge.targetID === node().id)}>
                          {(edge) => <text fg={props.api.theme.current.info}>{edge.sourceID} -{edge.relation}-&gt; {edge.targetID}</text>}
                        </For>
                      </box>
                    </Show>
                  </>
                )}
              </Show>
            </box>
          </box>
        </Match>
      </Switch>
      <box flexShrink={0} gap={2} paddingTop={1}>
        <text fg={props.api.theme.current.textMuted}>j/k select</text>
        <text fg={props.api.theme.current.textMuted}>v view</text>
        <text fg={props.api.theme.current.textMuted}>s scope</text>
        <text fg={props.api.theme.current.textMuted}>/ search</text>
        <text fg={props.api.theme.current.textMuted}>l neighbors</text>
        <text fg={props.api.theme.current.textMuted}>a ask agent</text>
      </box>
    </box>
  )
}

const tui: TuiPlugin = async (api) => {
  api.route.register([{ name: ROUTE, render: () => <MemoryExplorerView api={api} /> }])
  api.keymap.registerLayer({
    commands: [
      {
        name: "memory.open",
        title: "Open Memory Explorer",
        slashName: "memory",
        category: "Positronic",
        namespace: "palette",
        run() {
          const current = api.route.current
          api.route.navigate(ROUTE, {
            scope: "project",
            projectKey: Paths.projectKeyForPath(api.state.path.directory),
            sessionID: "params" in current && typeof current.params?.sessionID === "string" ? current.params.sessionID : undefined,
            returnRoute: current,
          })
          api.ui.dialog.clear()
        },
      },
    ],
  })
}

const plugin: BuiltinTuiPlugin = { id: "internal:positronic-memory-explorer", tui }

export default plugin
