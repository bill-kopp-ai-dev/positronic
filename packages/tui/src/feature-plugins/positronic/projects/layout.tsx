/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createMemo, createResource, createSignal, For, Match, Show, Switch } from "solid-js"
import { navigateToReturnRoute, Frame } from "./frame"
import { useProjectsBindings } from "./bindings"
import type { Mode, ProjectsResponse } from "./types"

async function request<T>(api: TuiPluginApi, path: string): Promise<T> {
  const response = await api.request(path)
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`)
  return (await response.json()) as T
}

export function ProjectsLayout(props: { api: TuiPluginApi }) {
  const [mode, setMode] = createSignal<Mode>("browse")
  const [selectedIndex, setSelectedIndex] = createSignal(0)
  const [data, { refetch }] = createResource(() => request<ProjectsResponse>(props.api, "/experimental/positronic/projects"))
  const selected = createMemo(() => data()?.items[selectedIndex()])
  const viewMode = createMemo<Mode>(() => {
    if (data.loading) return "loading"
    if (data.error) return "error"
    return mode()
  })

  useProjectsBindings(mode, {
    movePrevious: () => setSelectedIndex((index) => Math.max(0, index - 1)),
    moveNext: () => setSelectedIndex((index) => Math.min(Math.max((data()?.items.length ?? 1) - 1, 0), index + 1)),
    open: () => undefined,
    filter: () => setMode("filter"),
    close: () => setMode("confirm-close"),
    create: () => undefined,
    refresh: () => void refetch(),
    closeRoute: () => navigateToReturnRoute(props.api),
    help: () => undefined,
    clearFilter: () => setMode("browse"),
    exitFilter: () => setMode("browse"),
    expand: () => undefined,
    collapse: () => undefined,
    edit: () => undefined,
    toggleHidden: () => undefined,
    toggleIgnored: () => undefined,
    confirmClose: () => setMode("browse"),
    cancelClose: () => setMode("browse"),
    confirmEdit: () => setMode("browse"),
    cancelEdit: () => setMode("browse"),
    cancelEditor: () => setMode("browse"),
  })

  return (
    <Frame api={props.api} title="Positronic Projects">
      <box data-testid="breadcrumb" flexShrink={0}>
        <Show when={selected()?.summary}>
          {(summary) => <text fg={props.api.theme.current.textMuted}>projects / {summary().displayName}</text>}
        </Show>
      </box>
      <box flexGrow={1} minHeight={0} flexDirection="row">
        <box data-testid="left-panel" width="45%" minHeight={0} flexDirection="column" paddingRight={1}>
          <Switch>
            <Match when={viewMode() === "loading"}>
              <ProjectsMessage message="Loading projects..." />
            </Match>
            <Match when={viewMode() === "error"}>
              <ProjectsMessage message={`Unable to load: ${String(data.error)}`} error />
            </Match>
            <Match when={true}>
              <text flexShrink={0}>Projects</text>
              <For each={data()?.items ?? []}>
                {(item, index) => (
                  <box backgroundColor={index() === selectedIndex() ? props.api.theme.current.backgroundElement : undefined}>
                    <text fg={index() === selectedIndex() ? props.api.theme.current.primary : props.api.theme.current.text}>
                      {item.summary
                        ? `${item.summary.open ? "* " : "  "}${item.summary.displayName} [${item.summary.trust}]`
                        : `! ${item.projectRoot}: ${item.issue}`}
                    </text>
                  </box>
                )}
              </For>
            </Match>
          </Switch>
        </box>
        <box data-testid="right-panel" flexGrow={1} minWidth={0} flexDirection="column" paddingLeft={1}>
          <Switch>
            <Match when={viewMode() === "loading"}>
              <ProjectsMessage message="Loading project details..." />
            </Match>
            <Match when={viewMode() === "error"}>
              <ProjectsMessage message="Project details are unavailable." error />
            </Match>
            <Match when={true}>
              <Show
                when={selected()?.summary}
                fallback={<text fg={props.api.theme.current.textMuted}>Select a project to inspect it.</text>}
              >
                {(summary) => (
                  <>
                    <text>{summary().displayName}</text>
                    <text fg={props.api.theme.current.textMuted}>{summary().projectRoot}</text>
                  </>
                )}
              </Show>
            </Match>
          </Switch>
        </box>
      </box>
      <text data-testid="footer" flexShrink={0} fg={props.api.theme.current.textMuted}>
        {footer(viewMode())}
      </text>
    </Frame>
  )
}

function ProjectsMessage(props: { message: string; error?: boolean }) {
  return (
    <box flexGrow={1} alignItems="center" justifyContent="center">
      <text fg={props.error ? "red" : undefined}>{props.message}</text>
    </box>
  )
}

function footer(mode: Mode) {
  if (mode === "browse") return "↑/↓ move | enter open | / filter | c close | n new | r refresh | q close"
  if (mode === "filter") return "esc clear | enter open | q exit filter"
  if (mode === "confirm-close") return "y confirm | n/esc cancel"
  return ""
}
