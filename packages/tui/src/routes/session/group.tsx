/** @jsxImportSource @opentui/solid */
import { createMemo, For, Show } from "solid-js"
import type { BoxRenderable, Renderable, ScrollBoxRenderable } from "@opentui/core"
import { useRenderer, type JSX } from "@opentui/solid"
import type { Part } from "@opencode-ai/sdk/v2"
import { useTheme } from "../../context/theme"
import { Locale } from "../../util/locale"
import { operationNote, type OperationState } from "../../util/operation"
import { groupFailures, groupOperations, groupSummary, type SessionGroup } from "./grouping"

/** The id of the header of a group, so the route and the tests can find it. */
export function groupDOMID(id: string) {
  return `group_${id.replace(/[^a-zA-Z0-9_-]/g, "_")}`
}

/**
 * Opens or closes a group while the anchor keeps the reading place.
 *
 * The anchor holds the first row the reader sees while the group changes the
 * height of the transcript: the content above the reading place does not move
 * under it. The anchor is released after the layout of the change.
 */
export function toggleGroup(input: {
  scroll?: () => ScrollBoxRenderable | undefined
  header?: () => Renderable | undefined
  onToggle: () => void
}) {
  const box = input.scroll?.()
  const node = input.header?.()
  if (!box || !node) {
    input.onToggle()
    return
  }
  const anchor = box.getChildren().find((child) => child.y - box.y >= 0) ?? node
  const release = box.anchor(anchor)
  input.onToggle()
  box.afterLayout(() => release())
}

/**
 * A closed group of contiguous tools or reasoning of one assistant message.
 *
 * The closed group shows the count and the names of what it holds, and never
 * hides a failure or an action request: a failed tool and a tool waiting for a
 * permission are named in the closed group, so the operator sees them without
 * opening it. The same holds for the work that outlived its call: a tool that
 * returned a handle while the process or the child kept running is named with
 * the handle, so the closed group never reads as finished work. The open group
 * renders the same parts the detailed history renders, through the renderers
 * the session route already uses.
 */
export function Group(props: {
  group: SessionGroup
  expanded: boolean
  onToggle: () => void
  lastPartID?: string
  scroll?: () => ScrollBoxRenderable | undefined
  pendingCallIDs?: readonly string[]
  operations?: ReadonlyMap<string, OperationState>
  render: (part: Part, last: boolean) => JSX.Element
}) {
  const { theme } = useTheme()
  const renderer = useRenderer()
  let header: BoxRenderable | undefined

  const failures = createMemo(() => groupFailures(props.group))
  const awaiting = createMemo(() =>
    props.group.parts.flatMap((part) =>
      part.type === "tool" && props.pendingCallIDs?.includes(part.callID) ? [part] : [],
    ),
  )
  const operations = createMemo(() => groupOperations(props.group, props.operations ?? new Map()))

  const toggle = () => {
    // A selection in the transcript keeps its meaning: the header only opens
    // the group when the operator is not selecting text.
    if (renderer.getSelection()?.getSelectedText()) return
    toggleGroup({
      scroll: props.scroll,
      header: () => header,
      onToggle: props.onToggle,
    })
  }

  return (
    <box flexDirection="column" flexShrink={0}>
      <box
        ref={(el: BoxRenderable) => (header = el)}
        id={groupDOMID(props.group.id)}
        onMouseUp={toggle}
        paddingLeft={3}
        marginTop={1}
      >
        <text fg={theme.textMuted}>
          <span style={{ fg: theme.text }}>{props.expanded ? "- " : "+ "}</span>
          {groupSummary(props.group)}
          <Show when={failures().length > 0}>
            <span style={{ fg: theme.error }}> · {failures().length} failed</span>
          </Show>
          <Show when={awaiting().length > 0}>
            <span style={{ fg: theme.warning }}> · permission required</span>
          </Show>
          <Show when={operations().length > 0}>
            <span style={{ fg: theme.warning }}> · {operations().length} still running</span>
          </Show>
        </text>
        <Show when={failures().length > 0}>
          <text fg={theme.error}>
            {"  "}
            {failures()
              .map((failure) => `${failure.tool}: ${Locale.truncate(failure.error.split("\n")[0], 120)}`)
              .join(" · ")}
          </text>
        </Show>
        <Show when={awaiting().length > 0}>
          <text fg={theme.warning}>
            {"  "}
            {`${awaiting()
              .map((part) => (part.type === "tool" ? part.tool : ""))
              .join(", ")} awaiting permission`}
          </text>
        </Show>
        <Show when={operations().length > 0}>
          <text fg={theme.warning}>
            {"  "}
            {operations()
              .map((entry) => `${entry.tool}: ${operationNote(entry.state.operation, entry.part.state.status, entry.state.active)}`)
              .join(" · ")}
          </text>
        </Show>
      </box>
      <Show when={props.expanded}>
        <For each={props.group.parts}>
          {(part) => props.render(part, part.id === props.lastPartID)}
        </For>
      </Show>
    </box>
  )
}
