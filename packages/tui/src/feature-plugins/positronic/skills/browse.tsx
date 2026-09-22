/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createMemo, For, Match, Switch } from "solid-js"
import { Loading, ErrorView } from "./loading"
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
}

function isSkill(item: SkillSummary | ProposalSummary): item is SkillSummary {
  return (item as SkillSummary).mtime !== undefined
}

function filterSkills(
  items: readonly SkillSummary[],
  filterText: string | undefined,
): SkillSummary[] {
  if (!filterText) return [...items]
  const needles = filterText.toLowerCase().split(/\s+/).filter(Boolean)
  return items.filter((item) => {
    const haystack = [item.name, item.path, item.description].filter((v): v is string => typeof v === "string").join("\n").toLowerCase()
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

export function SkillBrowse(props: SkillBrowseProps) {
  const visible = createMemo<Array<SkillSummary | ProposalSummary>>(() => {
    if (props.items.length === 0) return []
    if (isSkill(props.items[0])) {
      return filterSkills(props.items as SkillSummary[], props.filterText)
    }
    return filterProposals(props.items as ProposalSummary[], props.filterText)
  })

  return (
    <box data-testid="skills-browse" flexGrow={1} minHeight={0} flexDirection="column">
      <Switch>
        <Match when={props.error !== undefined}>
          <ErrorView api={props.api} error={props.error} label="skills" retry={props.onRetry} />
        </Match>
        <Match when={props.pending}>
          <Loading api={props.api} label="skills" />
        </Match>
        <Match when={visible().length > 0}>
          <scrollbox
            data-testid="skills-browse-scrollbox"
            flexGrow={1}
            minHeight={0}
            verticalScrollbarOptions={{ visible: false }}
          >
            <For each={visible()}>
              {(item, index) => (
                <box
                  data-testid="skills-browse-item"
                  data-selected={index() === props.selectedIndex ? "true" : undefined}
                  backgroundColor={
                    index() === props.selectedIndex ? props.api.theme.current.backgroundElement : undefined
                  }
                >
                  <text
                    fg={
                      index() === props.selectedIndex ? props.api.theme.current.primary : props.api.theme.current.text
                    }
                  >
                    {isSkill(item)
                      ? `${item.scope === "global" ? "G " : "L "}${item.name}  ${truncate(item.path, 40)}`
                      : `${item.status} ${item.name} by ${item.agentID} [${item.scopeLabel}] ${item.operation}`}
                  </text>
                </box>
              )}
            </For>
          </scrollbox>
        </Match>
        <Match when={true}>
          <box flexGrow={1} alignItems="center" justifyContent="center">
            <text fg={props.api.theme.current.textMuted}>
              {props.filterText ? "no matches" : props.emptyMessage ?? "No skills found."}
            </text>
          </box>
        </Match>
      </Switch>
    </box>
  )
}

function truncate(value: string, max: number): string {
  if (value.length <= max) return value
  return "…" + value.slice(value.length - max + 1)
}
