/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { For, Show } from "solid-js"
import { SectionHeader, SelectionAccent } from "../projects/chrome"
import type { ScheduleSummary } from "./types"

export function ScheduleBrowse(props: {
  api: TuiPluginApi
  items: readonly ScheduleSummary[]
  selected?: ScheduleSummary
  loading: boolean
  filtered: boolean
  compact: boolean
  onSelect: (item: ScheduleSummary, index: number) => void
}) {
  return (
    <box
      flexDirection="column"
      width={props.compact ? "100%" : "38%"}
      paddingRight={1}
      border={["right"]}
      borderColor={props.api.theme.current.borderSubtle}
    >
      <scrollbox flexGrow={1} minHeight={0} verticalScrollbarOptions={{ visible: false }}>
        <Show when={!props.loading} fallback={<text>Loading schedules...</text>}>
          <For each={["cron", "interval", "once"] as const}>
            {(kind) => (
              <>
                <SectionHeader
                  api={props.api}
                  label={kind.toUpperCase()}
                  count={props.items.filter((item) => item.schedule.kind === kind).length}
                />
                <For each={props.items.filter((item) => item.schedule.kind === kind)}>
                  {(item) => (
                    <box flexDirection="row" onMouseUp={() => props.onSelect(item, props.items.indexOf(item))}>
                      <SelectionAccent api={props.api} selected={props.selected?.schedule.id === item.schedule.id} />
                      <text
                        fg={
                          props.selected?.schedule.id === item.schedule.id
                            ? props.api.theme.current.primary
                            : props.api.theme.current.text
                        }
                      >
                        {` ${item.schedule.enabled ? "●" : "○"} ${item.schedule.name}`}
                      </text>
                    </box>
                  )}
                </For>
              </>
            )}
          </For>
          <Show when={!props.items.length}>
            <text>{props.filtered ? "No schedules match this filter." : "No schedules yet."} Create one with positronic schedule add &lt;name&gt; ...</text>
          </Show>
        </Show>
      </scrollbox>
    </box>
  )
}
