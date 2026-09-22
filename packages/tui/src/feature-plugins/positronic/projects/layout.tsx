/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { batch, createMemo, createResource, createSignal, Match, Show, Switch } from "solid-js"
import { navigateToReturnRoute, Frame } from "./frame"
import { useProjectsBindings } from "./bindings"
import { ProjectsBrowse } from "./browse"
import { ProjectsFilter } from "./filter"
import { ConfirmClose } from "./confirm"
import type { Mode, ProjectListItem, ProjectsResponse } from "./types"

async function request<T>(api: TuiPluginApi, path: string): Promise<T> {
  const response = await api.request(path)
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`)
  return (await response.json()) as T
}

async function requestNoContent(api: TuiPluginApi, path: string, init: RequestInit): Promise<void> {
  const response = await api.request(path, init)
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`)
}

export function ProjectsLayout(props: { api: TuiPluginApi }) {
  const [mode, setMode] = createSignal<Mode>("browse")
  const [selectedIndex, setSelectedIndex] = createSignal(0)
  const [filterText, setFilterText] = createSignal("")
  const [hint, setHint] = createSignal<string | undefined>()
  const [pending, setPending] = createSignal(false)
  const [actionError, setActionError] = createSignal<string | undefined>()
  const [data, { refetch }] = createResource(() => request<ProjectsResponse>(props.api, "/experimental/positronic/projects"))
  const selected = createMemo(() => data()?.items[selectedIndex()])
  const viewMode = createMemo<Mode>(() => {
    if (pending()) return "loading"
    if (data.loading) return "loading"
    if (data.error) return "error"
    return mode()
  })

  function setSelected(name: string) {
    const items = data()?.items ?? []
    const index = items.findIndex((item) => item.summary?.name === name)
    if (index >= 0) setSelectedIndex(index)
  }

  async function openProject(item: ProjectListItem | undefined) {
    if (!item) return
    const key = item.summary?.name ?? item.projectRoot
    batch(() => {
      setPending(true)
      setActionError(undefined)
      setHint(undefined)
    })
    if (!item.summary?.open) {
      try {
        await requestNoContent(
          props.api,
          `/experimental/positronic/projects/${encodeURIComponent(key)}/open`,
          { method: "POST" },
        )
      } catch (error) {
        batch(() => {
          setPending(false)
          setActionError(`unable to open: ${stringify(error)}`)
        })
        return
      }
      await refetch()
    }
    batch(() => {
      setSelected(key)
      setPending(false)
      setMode("tree")
    })
  }

  async function closeProject(item: ProjectListItem | undefined) {
    if (!item?.summary) return
    const key = item.summary.name
    batch(() => {
      setPending(true)
      setActionError(undefined)
    })
    try {
      await requestNoContent(
        props.api,
        `/experimental/positronic/projects/${encodeURIComponent(key)}/open`,
        { method: "DELETE" },
      )
      await refetch()
      batch(() => {
        setPending(false)
        setMode("browse")
      })
    } catch (error) {
      batch(() => {
        setPending(false)
        setActionError(`unable to close: ${stringify(error)}`)
      })
    }
  }

  function startClose(item: ProjectListItem | undefined) {
    if (!item?.summary) return
    setSelected(item.summary.name)
    setMode("confirm-close")
    setActionError(undefined)
  }

  function showCreateHint() {
    setHint(
      "To create a project, run /project-create from the agent prompt (or open it via the command palette).",
    )
  }

  function showHelpHint() {
    setHint("Help overlay is not implemented in v1 — see projects-TUI-layout.md §9 for the full keymap.")
  }

  useProjectsBindings(mode, {
    movePrevious: () => setSelectedIndex((index) => Math.max(0, index - 1)),
    moveNext: () => {
      const length = data()?.items.length ?? 0
      if (length === 0) return
      setSelectedIndex((index) => Math.min(length - 1, index + 1))
    },
    open: () => void openProject(selected()),
    filter: () => {
      setMode("filter")
      setHint(undefined)
    },
    close: () => startClose(selected()),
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
    confirmClose: () => void closeProject(selected()),
    cancelClose: () => {
      setMode("browse")
      setActionError(undefined)
    },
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
              <ProjectsMessage message={pending() ? "Working..." : "Loading projects..."} />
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
                onActivate={(item) => void openProject(item)}
                onClose={startClose}
                onCreateHint={showCreateHint}
                onHelpHint={showHelpHint}
              />
            </Match>
            <Match when={true}>
              <ProjectsBrowse
                api={props.api}
                items={data()?.items ?? []}
                selectedIndex={selectedIndex()}
                focusable={mode() !== "confirm-close"}
                onActivate={(item) => void openProject(item)}
                onClose={startClose}
                onCreateHint={showCreateHint}
                onHelpHint={showHelpHint}
              />
            </Match>
          </Switch>
        </box>
        <box data-testid="right-panel" flexGrow={1} minWidth={0} flexDirection="column" paddingLeft={1}>
          <Switch>
            <Match when={mode() === "confirm-close"}>
              <ConfirmClose
                api={props.api}
                item={selected()}
                status={pending() ? "loading" : actionError() ? "error" : "idle"}
                errorMessage={actionError()}
              />
            </Match>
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
                    <Show when={actionError()}>
                      {(message) => <text fg="red">{message()}</text>}
                    </Show>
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

function stringify(error: unknown): string {
  if (error instanceof Error) return error.message
  return String(error)
}