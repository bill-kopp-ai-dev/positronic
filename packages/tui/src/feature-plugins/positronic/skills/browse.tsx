/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createMemo, For, Match, Switch } from "solid-js"
import { Loading, ErrorView } from "./loading"
import { SectionHeader } from "../projects/chrome"
import type { ProposalSummary, SkillSummary } from "./types"

export type SkillBrowseProps = {
  api: TuiPluginApi
  items: SkillSummary[] | ProposalSummary[]
  selectedIndex: number
  filterText?: string
  emptyMessage?: string
  pending?: boolean
  error?: unknown
  onRetry?: () => void
  /**
   * When `true`, group items by scope (`Global` then `Local`) with a
   * `SectionHeader` between groups. Default `false`. Used only by the
   * `staging` tab because the proposal list naturally mixes the two
   * classes.
   */
  groupByScope?: boolean
}

function isSkill(item: SkillSummary | ProposalSummary): item is SkillSummary {
  return (item as SkillSummary).mtime !== undefined
}

function isProposal(item: SkillSummary | ProposalSummary): item is ProposalSummary {
  return !isSkill(item)
}

function filterSkills(
  items: readonly SkillSummary[],
  filterText: string | undefined,
): SkillSummary[] {
  if (!filterText) return [...items]
  const needles = filterText.toLowerCase().split(/\s+/).filter(Boolean)
  return items.filter((item) => {
    const haystack = [item.name, item.path, item.description]
      .filter((v): v is string => typeof v === "string")
      .join("\n")
      .toLowerCase()
    return needles.every((needle) => haystack.includes(needle))
  })
}

function filterProposals(
  items: readonly ProposalSummary[],
  filterText: string | undefined,
): ProposalSummary[] {
  if (!filterText) return [...items]
  const needles = filterText.toLowerCase().split(/\s+/).filter(Boolean)
  return items.filter((item) => {
    const haystack = [item.name, item.agentID, item.scopeLabel, item.status]
      .filter((v): v is string => typeof v === "string")
      .join("\n")
      .toLowerCase()
    return needles.every((needle) => haystack.includes(needle))
  })
}

export type GroupedRow =
  | { readonly kind: "header"; readonly label: string; readonly count: number; readonly start: number }
  | { readonly kind: "item"; readonly item: SkillSummary | ProposalSummary; readonly index: number }

export function flattenRows(
  items: Array<SkillSummary | ProposalSummary>,
  groupByScope: boolean,
): GroupedRow[] {
  if (!groupByScope || !items.every(isProposal)) {
    return items.map((item, index) => ({ kind: "item", item, index }))
  }
  const proposals = items as ProposalSummary[]
  const groups: { label: string; items: ProposalSummary[] }[] = [
    { label: "Global Skill", items: proposals.filter((p) => p.scope === "global") },
    { label: "Local Skill", items: proposals.filter((p) => p.scope === "project") },
  ]
  const rows: GroupedRow[] = []
  let cursor = 0
  for (const group of groups) {
    if (group.items.length === 0) continue
    rows.push({ kind: "header", label: group.label, count: group.items.length, start: cursor })
    for (const item of group.items) {
      rows.push({ kind: "item", item, index: cursor })
      cursor += 1
    }
  }
  return rows
}

export function SkillBrowse(props: SkillBrowseProps) {
  const visible = createMemo<Array<SkillSummary | ProposalSummary>>(() => {
    const first = props.items[0]
    if (!first) return []
    if (isSkill(first)) {
      return filterSkills(props.items as SkillSummary[], props.filterText)
    }
    return filterProposals(props.items as ProposalSummary[], props.filterText)
  })
  const rows = createMemo<GroupedRow[]>(() => flattenRows(visible(), props.groupByScope ?? false))

  return (
    <box data-testid="skills-browse" flexGrow={1} minHeight={0} flexDirection="column">
      <Switch>
        <Match when={props.error !== undefined}>
          <ErrorView api={props.api} error={props.error} label="skills" retry={props.onRetry} />
        </Match>
        <Match when={props.pending}>
          <Loading api={props.api} label="skills" />
        </Match>
        <Match when={rows().length > 0}>
          <scrollbox
            data-testid="skills-browse-scrollbox"
            flexGrow={1}
            minHeight={0}
            verticalScrollbarOptions={{ visible: false }}
          >
            <For each={rows()}>
              {(row) => (
                <ShowInner row={row} api={props.api} selectedIndex={props.selectedIndex} />
              )}
            </For>
          </scrollbox>
        </Match>
        <Match when={true}>
          <box flexGrow={1} alignItems="center" justifyContent="center">
            <text fg={props.api.theme.current.textMuted}>
              {props.filterText ? "no matches" : props.emptyMessage ?? "[ ! ] no skills"}
            </text>
          </box>
        </Match>
      </Switch>
    </box>
  )
}

function ShowInner(props: {
  row: GroupedRow
  api: TuiPluginApi
  selectedIndex: number
}) {
  if (props.row.kind === "header") {
    return (
      <box data-testid="skills-browse-header" width="100%">
        <SectionHeader api={props.api} label={props.row.label} count={props.row.count} />
      </box>
    )
  }
  const item = props.row.item
  const index = props.row.index
  const isSelected = (): boolean => index === props.selectedIndex
  return (
    <box
      data-testid="skills-browse-item"
      data-selected={isSelected() ? "true" : undefined}
      backgroundColor={
        isSelected() ? props.api.theme.current.backgroundElement : undefined
      }
    >
      <text
        fg={
          isSelected() ? props.api.theme.current.primary : props.api.theme.current.text
        }
      >
        {isSkill(item)
          ? `${item.scope === "global" ? "G " : "L "}${item.name}  ${truncate(item.path, 40)}`
          : `${item.status} ${item.name} by ${item.agentID} [${item.scopeLabel}] ${item.operation}`}
      </text>
    </box>
  )
}

function truncate(value: string, max: number): string {
  if (value.length <= max) return value
  return "…" + value.slice(value.length - max + 1)
}

/** Re-export helper so unit tests can pin group ordering. */
export const _isProposal = isProposal
