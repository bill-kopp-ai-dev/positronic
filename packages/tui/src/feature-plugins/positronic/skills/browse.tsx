/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { TextAttributes } from "@opentui/core"
import { createMemo, For, Match, Switch } from "solid-js"
import { Loading, ErrorView } from "./loading"
import { SectionHeader, SelectionAccent } from "../projects/chrome"
import { EmptyState, OperationBadge, ScopeBadge } from "./chrome"
import type { ProposalSummary, SkillSummary } from "./types"

export type SkillBrowseProps = {
  api: TuiPluginApi
  items: SkillSummary[] | ProposalSummary[]
  selectedIndex: number
  filterText?: string
  emptyMessage?: string
  emptyDescription?: string
  pending?: boolean
  error?: unknown
  onRetry?: () => void
  focused?: boolean
  /**
   * When `true`, group items by scope (`Global` then `Local`) with a
   * `SectionHeader` between groups. Default `false`. Used only by the
   * `staging` tab because the proposal list naturally mixes the two
   * classes.
   */
  groupByScope?: boolean
}

function isSkill(item: SkillSummary | ProposalSummary): item is SkillSummary {
  return "mtime" in item
}

function isProposal(item: SkillSummary | ProposalSummary): item is ProposalSummary {
  return !isSkill(item)
}

function filterSkills(items: readonly SkillSummary[], filterText: string | undefined): SkillSummary[] {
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

function filterProposals(items: readonly ProposalSummary[], filterText: string | undefined): ProposalSummary[] {
  if (!filterText) return [...items]
  const needles = filterText.toLowerCase().split(/\s+/).filter(Boolean)
  return items.filter((item) => {
    const haystack = [item.name, item.agentID, item.scopeLabel, item.status, item.operation, item.description]
      .filter((v): v is string => typeof v === "string")
      .join("\n")
      .toLowerCase()
    return needles.every((needle) => haystack.includes(needle))
  })
}

export type GroupedRow =
  | { readonly kind: "header"; readonly label: string; readonly count: number; readonly start: number }
  | { readonly kind: "item"; readonly item: SkillSummary | ProposalSummary; readonly index: number }

export function flattenRows(items: Array<SkillSummary | ProposalSummary>, groupByScope: boolean): GroupedRow[] {
  if (!groupByScope || !items.every(isProposal)) {
    return items.map((item, index) => ({ kind: "item", item, index }))
  }
  const proposals = items
  const groups: { label: string; items: ProposalSummary[] }[] = [
    { label: "GLOBAL SKILL", items: proposals.filter((p) => p.scope === "global") },
    { label: "LOCAL SKILL", items: proposals.filter((p) => p.scope === "project") },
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
      return filterSkills(props.items.filter(isSkill), props.filterText)
    }
    return filterProposals(props.items.filter(isProposal), props.filterText)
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
            paddingLeft={1}
            paddingRight={1}
            verticalScrollbarOptions={{ visible: false }}
          >
            <For each={rows()}>
              {(row) => (
                <ShowInner
                  row={row}
                  api={props.api}
                  selectedIndex={props.selectedIndex}
                  focused={props.focused ?? true}
                />
              )}
            </For>
          </scrollbox>
        </Match>
        <Match when={true}>
          <EmptyState
            api={props.api}
            title={props.filterText ? "No matches" : (props.emptyMessage ?? "No skills")}
            description={
              props.filterText
                ? "Try a broader name, scope or agent."
                : (props.emptyDescription ?? "Nothing to show in this collection.")
            }
          />
        </Match>
      </Switch>
    </box>
  )
}

function ShowInner(props: { row: GroupedRow; api: TuiPluginApi; selectedIndex: number; focused: boolean }) {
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
  if (isSkill(item)) {
    return (
      <box
        data-testid="skills-browse-item"
        data-selected={isSelected() ? "true" : undefined}
        flexDirection="column"
        paddingBottom={1}
        backgroundColor={isSelected() ? props.api.theme.current.backgroundElement : undefined}
      >
        <box flexDirection="row">
          <SelectionAccent api={props.api} selected={isSelected() && props.focused} />
          <text> </text>
          <ScopeBadge api={props.api} scope={item.scope} compact />
          <text> </text>
          <text
            attributes={TextAttributes.BOLD}
            fg={isSelected() ? props.api.theme.current.primary : props.api.theme.current.text}
          >
            {truncate(item.name, 30)}
          </text>
        </box>
        <text fg={props.api.theme.current.textMuted}>
          {`    ${truncate(item.description ?? "no description", 34)}`}
        </text>
      </box>
    )
  }
  return (
    <box
      data-testid="skills-browse-item"
      data-selected={isSelected() ? "true" : undefined}
      flexDirection="column"
      paddingBottom={1}
      backgroundColor={isSelected() ? props.api.theme.current.backgroundElement : undefined}
    >
      <box flexDirection="row">
        <SelectionAccent api={props.api} selected={isSelected() && props.focused} />
        <text> </text>
        <OperationBadge api={props.api} operation={item.operation} compact />
        <text> </text>
        <text
          attributes={TextAttributes.BOLD}
          fg={isSelected() ? props.api.theme.current.primary : props.api.theme.current.text}
        >
          {truncate(item.name, 30)}
        </text>
      </box>
      <text fg={props.api.theme.current.textMuted}>
        {`    ${truncate(`${item.operation} · ${item.scope === "global" ? "global" : "local"} · by ${item.agentID}`, 34)}`}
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
