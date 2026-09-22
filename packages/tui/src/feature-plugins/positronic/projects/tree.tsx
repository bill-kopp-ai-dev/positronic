/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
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
 */
export function ProjectTree(props: ProjectTreeProps) {
  const rows = createMemo(() => buildRows(props.nodes, props.expanded, props.depth))
  const selectedNode = createMemo(() => props.nodes.find((node) => node.path === props.selectedPath))
  const selectedSensitive = createMemo(() => selectedNode()?.sensitive ?? false)
  const hint = createMemo(() => footerHint({ trust: props.trust, sensitive: selectedSensitive() }))
  const hintColor = createMemo(() => {
    const tone = hint().tone
    if (tone === "warn") return props.api.theme.current.warning ?? props.api.theme.current.textMuted
    if (tone === "danger") return props.api.theme.current.error ?? "red"
    return props.api.theme.current.textMuted
  })
  const isBusy = (): boolean =>
    props.pending || props.error !== undefined || (props.errorMessage !== undefined && props.errorMessage !== "")
  return (
    <box data-testid="project-tree" flexGrow={1} minHeight={0} flexDirection="column">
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
      <Show when={!isBusy()}>
        <Show
          when={rows().length > 0}
          fallback={
            <box flexGrow={1} alignItems="center" justifyContent="center">
              <text fg={props.api.theme.current.textMuted}>Empty tree.</text>
            </box>
          }
        >
          <For each={rows()}>
            {(row) => (
              <box
                data-testid="project-tree-row"
                data-selected={row.path === props.selectedPath ? "true" : undefined}
                backgroundColor={
                  row.path === props.selectedPath ? props.api.theme.current.backgroundElement : undefined
                }
                onMouseUp={() => props.onSelect(row.path)}
              >
                <text
                  fg={row.path === props.selectedPath ? props.api.theme.current.primary : props.api.theme.current.text}
                >
                  {indent(row.depth)}
                  {row.node.type === "dir" ? (props.expanded.get(row.path) ? "- " : "+ ") : "  "}
                  {displayName(row.path)}
                  {isChanged(row.path, props.previous, row.node) ? " *" : ""}
                  {row.node.sensitive ? " (sense)" : ""}
                </text>
              </box>
            )}
          </For>
        </Show>
        <Show when={props.truncated}>
          <text fg={props.api.theme.current.textMuted}>
            (truncated at depth {props.depth} — press R to refresh)
          </text>
        </Show>
        <text data-testid="project-tree-footer-hint" fg={hintColor()}>
          {hint().label}
        </text>
      </Show>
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

function indent(depth: number): string {
  if (depth <= 0) return ""
  return "  ".repeat(depth)
}

function displayName(path: string): string {
  if (path === ".") return "."
  const segments = path.split("/")
  return segments[segments.length - 1]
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
