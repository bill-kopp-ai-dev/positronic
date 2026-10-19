/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { TextAttributes } from "@opentui/core"
import { createMemo, For, Match, Show, Switch } from "solid-js"
import type { TreeNode } from "./types"
import { footerHint, type Trust } from "./trust"
import { Loading, ErrorView } from "./loading"

export type ProjectTreeProps = {
  api: TuiPluginApi
  nodes: TreeNode[]
  /** Snapshot used to detect changes between two consecutive fetches. */
  previous?: Map<string, { size: number; mtime: number }>
  expanded: Map<string, boolean>
  selectedPath: string
  truncated: boolean
  showHidden: boolean
  showIgnored: boolean
  depth: number
  /**
   * Project trust surface (`full` / `default` / `minimal`). When the
   * operator presses `e` the trust + selected node sensitivity decide
   * whether the edit is direct, confirmed, or blocked.
   */
  trust: Trust
  /**
   * Whether the tree pane currently owns the keyboard. When `false`
   * the selection is still rendered (so the operator does not lose
   * context) but the accent is dimmed. Defaults to `true`.
   */
  focused?: boolean
  onSelect: (path: string) => void
  onToggle: (path: string) => void
  onToggleHidden: () => void
  onToggleIgnored: () => void
  onRefresh: () => void
  onBack: () => void
  errorMessage?: string
  /**
   * Error from the most recent fetch. When present this takes priority
   * over `errorMessage` and renders the `<ErrorView>` with retry.
   */
  error?: unknown
  pending?: boolean
  onRetry?: () => void
}

/**
 * `<ProjectTree>` renders the depth-bounded file tree returned by
 * `GET /experimental/positronic/projects/:key/tree`. The component is
 * presentation-only: state (expansion, selection, filter toggles) lives
 * in the parent so `esc back to browse` can preserve it.
 *
 * The render path is intentionally modeled after lazygit: each row
 * shows a 2-char left accent (`┃` for the active row), a glyph for
 * the node type (`▸` / `▾` / `·`), the basename, and a trailing
 * status pill (`*` for modified, `!` for sensitive).
 */
export function ProjectTree(props: ProjectTreeProps) {
  const rows = createMemo(() => buildRows(props.nodes, props.expanded, props.depth))
  const selectedNode = createMemo(() => props.nodes.find((node) => node.path === props.selectedPath))
  const selectedSensitive = createMemo(() => selectedNode()?.sensitive ?? false)
  const hint = createMemo(() => footerHint({ trust: props.trust, sensitive: selectedSensitive() }))
  const hintColor = (): typeof TextAttributes.BOLD => {
    const tone = hint().tone
    return tone === "danger" ? TextAttributes.BOLD : TextAttributes.NONE
  }
  const hintFg = (): string => {
    const tone = hint().tone
    if (tone === "warn") return String(props.api.theme.current.warning ?? props.api.theme.current.textMuted)
    if (tone === "danger") return String(props.api.theme.current.error ?? "red")
    return String(props.api.theme.current.textMuted)
  }
  const isBusy = (): boolean =>
    props.pending || props.error !== undefined || (props.errorMessage !== undefined && props.errorMessage !== "")
  // Mirror the list pane: when the tree does not own the keyboard the
  // selection marker is dimmed to the panel background so the operator
  // can see at a glance which pane is in focus.
  const focused = (): boolean => props.focused ?? true
  return (
    <box data-testid="project-tree" flexDirection="column" flexShrink={1} flexGrow={1} minHeight={0}>
      <box
        flexShrink={0}
        flexDirection="row"
        paddingTop={1}
        paddingBottom={1}
        paddingLeft={2}
        paddingRight={2}
        border={["bottom"]}
        borderColor={props.api.theme.current.borderSubtle ?? props.api.theme.current.textMuted}
        backgroundColor={props.api.theme.current.backgroundPanel}
      >
        <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>
          ▾ FILES
        </text>
        <Show when={props.showHidden}>
          <text
            fg={props.api.theme.current.warning ?? props.api.theme.current.textMuted}
          >
            {`  ● hidden`}
          </text>
        </Show>
        <Show when={props.showIgnored}>
          <text
            fg={props.api.theme.current.warning ?? props.api.theme.current.textMuted}
          >
            {`  ● ignored`}
          </text>
        </Show>
        <text fg={props.api.theme.current.textMuted}>
          {`  depth ${props.depth} · ${rows().length} row(s)`}
        </text>
      </box>
      <Switch>
        <Match when={props.error !== undefined}>
          <ErrorView api={props.api} error={props.error} label="tree" retry={props.onRetry} />
        </Match>
        <Match when={props.errorMessage}>
          <ErrorView api={props.api} error={props.errorMessage} label="tree" retry={props.onRetry} />
        </Match>
        <Match when={props.pending}>
          <Loading api={props.api} label="tree" />
        </Match>
      </Switch>
      <Show
        when={!isBusy() && rows().length > 0}
        fallback={
          <Show when={!isBusy()}>
            <box flexGrow={1} alignItems="center" justifyContent="center">
              <text fg={props.api.theme.current.textMuted}>Empty tree.</text>
            </box>
          </Show>
        }
      >
        <scrollbox
          data-testid="project-tree-scrollbox"
          flexShrink={1}
          flexGrow={1}
          minHeight={0}
          paddingLeft={2}
          paddingRight={2}
          verticalScrollbarOptions={{ visible: false }}
        >
          <box
            flexGrow={rows().length <= 8 && !props.truncated ? 1 : 0}
            flexDirection="column"
            justifyContent={rows().length <= 8 && !props.truncated ? "center" : undefined}
          >
            <For each={rows()}>
              {(row) => (
                <TreeRow
                  api={props.api}
                  row={row}
                  selected={row.path === props.selectedPath}
                  expanded={row.node.type === "dir" ? (props.expanded.get(row.path) ?? false) : false}
                  previous={props.previous}
                  focused={focused()}
                  onSelect={() => props.onSelect(row.path)}
                />
              )}
            </For>
            <Show when={props.truncated}>
              <text fg={props.api.theme.current.textMuted}>
                (truncated at depth {props.depth} — press R to refresh)
              </text>
            </Show>
          </box>
        </scrollbox>
        <text
          data-testid="project-tree-footer-hint"
          attributes={hintColor()}
          fg={hintFg()}
          flexShrink={0}
          paddingLeft={1}
          paddingRight={1}
        >
          {hint().label}
        </text>
      </Show>
    </box>
  )
}

function TreeRow(props: {
  api: TuiPluginApi
  row: ProjectTreeRow
  selected: boolean
  expanded: boolean
  previous: Map<string, { size: number; mtime: number }> | undefined
  focused: boolean
  onSelect: () => void
}) {
  // When the pane does not own the keyboard we keep the row visible
  // (so the operator does not lose context) but the accent bar and the
  // highlighted text fade to the background panel.
  const accentColor = () =>
    props.selected ? props.api.theme.current.primary : props.api.theme.current.backgroundPanel
  const nameColor = () =>
    props.selected && props.focused ? props.api.theme.current.primary : props.api.theme.current.text
  return (
    <box
      data-testid="project-tree-row"
      data-selected={props.selected ? "true" : undefined}
      data-focused={props.focused ? "true" : "false"}
      backgroundColor={props.selected ? props.api.theme.current.backgroundElement : undefined}
      onMouseUp={() => props.onSelect()}
    >
      <box flexDirection="row">
        <text attributes={TextAttributes.BOLD} fg={accentColor()}>
          {props.selected ? "┃ " : "  "}
        </text>
        <text fg={props.api.theme.current.borderSubtle ?? props.api.theme.current.textMuted}>
          {indentGuides(props.row.depth, props.selected)}
        </text>
        <text
          attributes={TextAttributes.BOLD}
          fg={
            props.row.node.type === "dir"
              ? props.api.theme.current.secondary ?? props.api.theme.current.primary
              : props.api.theme.current.textMuted
          }
        >
          {`${icon(props.row.node.type, props.expanded)} `}
        </text>
        <text fg={nameColor()}>{displayName(props.row.path)}</text>
        <Show when={isChanged(props.row.path, props.previous, props.row.node)}>
          <text
            attributes={TextAttributes.BOLD}
            fg={props.api.theme.current.warning ?? props.api.theme.current.primary}
          >
            {` ● `}
          </text>
        </Show>
        <Show when={props.row.node.sensitive}>
          <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.error ?? "red"}>
            {` ⚠ sense`}
          </text>
        </Show>
      </box>
    </box>
  )
}

export type ProjectTreeRow = {
  path: string
  depth: number
  node: TreeNode
}

export function buildRows(
  nodes: TreeNode[],
  expanded: Map<string, boolean>,
  depth: number,
): ProjectTreeRow[] {
  if (nodes.length === 0) return []
  const root = nodes.find((node) => node.path === ".")
  if (!root) return []
  const childrenOf = (parent: string): TreeNode[] => {
    if (parent === ".") {
      return nodes.filter((node) => node.path !== "." && !node.path.includes("/"))
    }
    const prefix = parent.endsWith("/") ? parent : `${parent}/`
    return nodes.filter((node) => node.path.startsWith(prefix) && !node.path.slice(prefix.length).includes("/"))
  }
  const rows: ProjectTreeRow[] = []
  const visit = (parent: string, parentDepth: number, remaining: number): void => {
    for (const child of childrenOf(parent)) {
      rows.push({ path: child.path, depth: parentDepth + 1, node: child })
      if (child.type === "dir" && expanded.get(child.path) && remaining > 1) {
        visit(child.path, parentDepth + 1, remaining - 1)
      }
    }
  }
  visit(".", 0, depth)
  return rows
}

/** Indent + vertical guide for tree depth. The last cell uses `┃`/`·`. */
function indentGuides(depth: number, selected: boolean): string {
  if (depth <= 1) return ""
  // 1 indent unit = 2 chars: a guide + a space
  return "  ".repeat(depth - 1) + (selected ? "·" : " ")
}

function icon(type: TreeNode["type"], expanded: boolean): string {
  if (type === "dir") return expanded ? "▾" : "▸"
  return "·"
}

function displayName(path: string): string {
  if (path === ".") return "."
  const segments = path.split("/")
  return segments[segments.length - 1] ?? path
}

function isChanged(
  path: string,
  previous: Map<string, { size: number; mtime: number }> | undefined,
  node: TreeNode,
): boolean {
  if (!previous) return false
  const prev = previous.get(path)
  if (!prev) return false
  return prev.size !== node.size || prev.mtime !== node.mtime
}
