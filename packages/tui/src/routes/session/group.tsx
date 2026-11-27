/** @jsxImportSource @opentui/solid */
import { For, Show } from "solid-js"
import type { BoxRenderable, Renderable, ScrollBoxRenderable } from "@opentui/core"
import type { JSX } from "@opentui/solid"
import type { Part } from "@opencode-ai/sdk/v2"
import { useTheme } from "../../context/theme"
import { groupSummary, type SessionGroup } from "./grouping"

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
 * The closed group shows the count and the names of what it holds; the open
 * group renders the same parts the detailed history renders, through the
 * renderers the session route already uses.
 */
export function Group(props: {
  group: SessionGroup
  expanded: boolean
  onToggle: () => void
  lastPartID?: string
  scroll?: () => ScrollBoxRenderable | undefined
  render: (part: Part, last: boolean) => JSX.Element
}) {
  const { theme } = useTheme()
  let header: BoxRenderable | undefined

  const toggle = () =>
    toggleGroup({
      scroll: props.scroll,
      header: () => header,
      onToggle: props.onToggle,
    })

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
        </text>
      </box>
      <Show when={props.expanded}>
        <For each={props.group.parts}>
          {(part) => props.render(part, part.id === props.lastPartID)}
        </For>
      </Show>
    </box>
  )
}
