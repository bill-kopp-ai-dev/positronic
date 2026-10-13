/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { useTerminalDimensions } from "@opentui/solid"
import { createMemo, createResource, createSignal, For, onCleanup, Show } from "solid-js"
import { useBindings } from "../../../keymap"
import { Frame, useCloseRoute } from "../projects/frame"
import { memoryApi } from "./api"

export function ProjectPicker(props: { api: TuiPluginApi; onSelect: (directory: string) => void }) {
  const dimensions = useTerminalDimensions()
  useCloseRoute(props.api)
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  const [selection, setSelection] = createSignal(0)
  const [projects, { refetch }] = createResource(() =>
    memoryApi
      .projects({
        ...props.api,
        request: (path, init) => props.api.request(path, { ...init, signal: controller.signal }),
      })
      .then(
        (value) => ({ value, error: undefined }),
        (cause: unknown) => ({ value: undefined, error: cause instanceof Error ? cause.message : String(cause) }),
      ),
  )
  const items = createMemo(() => projects()?.value?.items.flatMap((item) => (item.summary ? [item.summary] : [])) ?? [])
  const choose = () => {
    const project = items()[selection()]
    if (project) props.onSelect(project.projectRoot)
  }
  const move = (amount: number) => setSelection((value) => Math.max(0, Math.min(items().length - 1, value + amount)))
  useBindings(() => ({
    commands: [
      { name: "memory-project.next", title: "Next project", run: () => move(1) },
      { name: "memory-project.previous", title: "Previous project", run: () => move(-1) },
      { name: "memory-project.select", title: "Select project memory", run: choose },
      {
        name: "memory-project.refresh",
        title: "Refresh registered projects",
        run: () => {
          setSelection(0)
          void refetch()
        },
      },
    ].map((command) => ({ ...command, category: "Positronic" })),
    bindings: [
      { key: "j,down", cmd: "memory-project.next" },
      { key: "k,up", cmd: "memory-project.previous" },
      { key: "return", cmd: "memory-project.select" },
      { key: "shift+r", cmd: "memory-project.refresh" },
      { key: "q,escape", cmd: "positronic.close" },
    ].flatMap((binding) => binding.key.split(",").map((key) => ({ ...binding, key }))),
  }))
  return (
    <Frame
      api={props.api}
      title="Memory Navigator · Select project"
      status="Registered projects"
      keymap={
        dimensions().width < 100
          ? "j/k · Enter select · R refresh"
          : "j/k select · Enter open memory · Shift+R refresh · esc close"
      }
      headerHint="esc close"
    >
      <text flexShrink={0}>Select a project registered on this server. Selection only reads memory.</text>
      <Show when={projects.loading}>
        <text flexShrink={0}>Loading registered projects…</text>
      </Show>
      <Show when={projects()?.error}>
        <text flexShrink={0} fg={props.api.theme.current.error}>
          {projects()?.error} · Shift+R to retry
        </text>
      </Show>
      <Show when={!projects.loading && projects()?.value && !items().length}>
        <text flexShrink={0}>No registered projects available.</text>
      </Show>
      <scrollbox flexGrow={1} minHeight={0}>
        <For each={items()}>
          {(project, index) => (
            <box flexDirection="column">
              <text fg={index() === selection() ? props.api.theme.current.primary : props.api.theme.current.text}>
                {index() === selection() ? "▶ " : "  "}
                {project.displayName} · {project.projectKey}
              </text>
              <text fg={props.api.theme.current.textMuted}>{project.projectRoot}</text>
            </box>
          )}
        </For>
        <For each={projects()?.value?.items.filter((item) => !item.summary)}>
          {(item) => (
            <text fg={props.api.theme.current.error}>
              {item.projectRoot} · {item.issue ?? "Project unavailable"}
            </text>
          )}
        </For>
      </scrollbox>
    </Frame>
  )
}
