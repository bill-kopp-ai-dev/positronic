/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createSignal, For, Show } from "solid-js"
import { useBindings } from "../../../keymap"
import type { NavigatorStatus } from "./types"

export type ProjectFilter = { projectKeys?: readonly string[]; withoutProject?: boolean }

/** Options come from memory grants on the server, never from the project registry. */
export function ProjectPicker(props: {
  api: TuiPluginApi
  filters?: NavigatorStatus["viewFilters"]
  current: ProjectFilter
  onSelect: (filter: ProjectFilter) => void
  onCancel: () => void
}) {
  const items = (): { label: string; value: ProjectFilter }[] => [
    { label: "All projects", value: {} as ProjectFilter },
    ...(props.filters?.withoutProject ? [{ label: "Without project", value: { withoutProject: true } }] : []),
    ...(props.filters?.projectKeys ?? []).map((key) => ({ label: key, value: { projectKeys: [key] } })),
  ]
  const [selection, setSelection] = createSignal(
    Math.max(
      0,
      items().findIndex(
        (item) =>
          item.value.withoutProject === props.current.withoutProject &&
          item.value.projectKeys?.[0] === props.current.projectKeys?.[0],
      ),
    ),
  )
  const choose = () => props.onSelect(items()[selection()].value)
  const move = (amount: number) => setSelection((value) => Math.max(0, Math.min(items().length - 1, value + amount)))
  useBindings(() => ({
    priority: 2,
    commands: [
      { name: "memory-filter.next", title: "Next origin", run: () => move(1) },
      { name: "memory-filter.previous", title: "Previous origin", run: () => move(-1) },
      { name: "memory-filter.select", title: "Filter global memory", run: choose },
      { name: "memory-filter.cancel", title: "Close filter", run: props.onCancel },
    ].map((command) => ({ ...command, category: "Positronic" })),
    bindings: [
      { key: "j,down", cmd: "memory-filter.next" },
      { key: "k,up", cmd: "memory-filter.previous" },
      { key: "return", cmd: "memory-filter.select" },
      { key: "escape", cmd: "memory-filter.cancel" },
    ].flatMap((binding) => binding.key.split(",").map((key) => ({ ...binding, key }))),
  }))
  return (
    <box flexDirection="column" paddingLeft={2} paddingRight={2} gap={1}>
      <text fg={props.api.theme.current.primary}>Filter global memory · j/k select · Enter apply · Esc cancel</text>
      <text>Read filter only. Graph operations and Dream always target global memory.</text>
      <Show when={!props.filters}>
        <text>Authorized origin list unavailable · refresh Navigator to retry.</text>
      </Show>
      <scrollbox maxHeight={12}>
        <For each={items()}>
          {(item, index) => (
            <text fg={index() === selection() ? props.api.theme.current.primary : props.api.theme.current.text}>
              {index() === selection() ? "▶ " : "  "}
              {item.label}
            </text>
          )}
        </For>
      </scrollbox>
    </box>
  )
}

export function pickProject(api: TuiPluginApi, filters: NavigatorStatus["viewFilters"], current: ProjectFilter) {
  return new Promise<ProjectFilter | undefined>((resolve) =>
    api.ui.dialog.replace(
      () => (
        <ProjectPicker
          api={api}
          filters={filters}
          current={current}
          onSelect={(value) => {
            resolve(value)
            api.ui.dialog.clear()
          }}
          onCancel={() => {
            resolve(undefined)
            api.ui.dialog.clear()
          }}
        />
      ),
      () => resolve(undefined),
    ),
  )
}
