/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createMemo, createResource, createSignal, Match, Show, Switch } from "solid-js"
import { navigateToReturnRoute, Frame } from "./frame"
import { useProjectsBindings } from "./bindings"
import { ProjectsBrowse } from "./browse"
import { ProjectsFilter } from "./filter"
import type { Mode, ProjectListItem, ProjectsResponse } from "./types"

async function request<T>(api: TuiPluginApi, path: string): Promise<T> {
  const response = await api.request(path)
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`)
  return (await response.json()) as T
}

export function ProjectsLayout(props: { api: TuiPluginApi }) {
  const [mode, setMode] = createSignal<Mode>("browse")
  const [selectedIndex, setSelectedIndex] = createSignal(0)
  const [filterText, setFilterText] = createSignal("")
  const [hint, setHint] = createSignal<string | undefined>()
  const [data, { refetch }] = createResource(() => request<ProjectsResponse>(props.api, "/experimental/positronic/projects"))
  const selected = createMemo(() => data()?.items[selectedIndex()])
  const viewMode = createMemo<Mode>(() => {
    if (data.loading) return "loading"
    if (data.error) return "error"
    return mode()
  })

  const activate = (item: ProjectListItem | undefined) => {
    if (!item) return
    // Story 2.1 / 3.1: enter → optimistic toggle → POST /open → navigate to tree mode.
    // For v1 we navigate to `tree` directly when the project is already open
    // and POST otherwise. The tree resource will be wired in Épico 5.
    setSelected(item.summary?.name ?? item.projectRoot)
    setMode("tree")
    setHint(undefined)
  }

  const close = (item: ProjectListItem | undefined) => {
    if (!item?.summary) return
    setSelected(item.summary.name)
    setMode("confirm-close")
    setHint(undefined)
  }

  const showCreateHint = () => {
    setHint(
      "To create a project, run /project-create from the agent prompt (or open it via the command palette).",
    )
  }

  const showHelpHint = () => {
    setHint("Help overlay is not implemented in v1 — see projects-TUI-layout.md §9 for the full keymap.")
  }

  useProjectsBindings(mode, {
    movePrevious: () => setSelectedIndex((index) => Math.max(0, index - 1)),
    moveNext: () => {
      const length = data()?.items.length ?? 0
      if (length === 0) return
      setSelectedIndex((index) => Math.min(length - 1, index + 1))
    },
    open: () => activate(selected()),
    filter: () => {
      setMode("filter")
      setHint(undefined)
    },
    close: () => close(selected()),
    create: showCreateHint,
    refresh: () => {
      void refetch()
      setHint(undefined)
    },
    closeRoute: () => navigateToReturnRoute(props.api),
    help: showHelpHint,
    clearFilter: () => {
      setFilterText("")
      setMode("browse")
      setHint(undefined)
    },
    exitFilter: () => {
      setMode("browse")
      setHint(undefined)
    },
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

  function setSelected(name: string) {
    // Keep selectedIndex aligned with the name so the right panel can resolve it.
    const items = data()?.items ?? []
    const index = items.findIndex((item) => item.summary?.name === name)
    if (index >= 0) setSelectedIndex(index)
  }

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
            <Match when={mode() === "filter"}>
              <ProjectsFilter
                api={props.api}
                items={data()?.items ?? []}
                filterText={filterText()}
                selectedIndex={Math.min(selectedIndex(), Math.max((data()?.items.length ?? 1) - 1, 0))}
                onFilterChange={setFilterText}
                onActivate={activate}
                onClose={close}
                onCreateHint={showCreateHint}
                onHelpHint={showHelpHint}
              />
            </Match>
            <Match when={true}>
              <ProjectsBrowse
                api={props.api}
                items={data()?.items ?? []}
                selectedIndex={selectedIndex()}
                onActivate={activate}
                onClose={close}
                onCreateHint={showCreateHint}
                onHelpHint={showHelpHint}
              />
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
                fallback={
                  <text fg={props.api.theme.current.textMuted}>Select a project to inspect it.</text>
                }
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
      <Show when={hint()}>
        {(message) => (
          <text data-testid="projects-hint" flexShrink={0} fg={props.api.theme.current.textMuted}>
            {message()}
          </text>
        )}
      </Show>
      <text data-testid="footer" flexShrink={0} fg={props.api.theme.current.textMuted}>
        {footer(viewMode(), !!hint())}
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

function footer(mode: Mode, hasHint: boolean): string {
  if (hasHint) return "(see hint above) esc dismiss"
  if (mode === "browse") return "↑/↓ move | enter open | / filter | c close | n new | r refresh | ? help | q close"
  if (mode === "filter") return "esc clear | enter open | q exit filter"
  if (mode === "confirm-close") return "y confirm | n/esc cancel"
  return ""
}