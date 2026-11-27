/** @jsxImportSource @opentui/solid */
import { For, Show } from "solid-js"
import { TextAttributes } from "@opentui/core"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { SectionHeader, SelectionAccent, StatusBadge } from "../projects/chrome"
import { entryTime, freshnessLabel, scopeDetail, stateLabel } from "./presentation"
import type { ActivityEntry, ActivityScope, ActivitySource, SourceState } from "./types"

/**
 * The list of one source. The state of the source is part of the list: an
 * empty list, an unavailable source and a stale view must read differently.
 */
export function ActivityBrowse(props: {
  api: TuiPluginApi
  scope?: ActivityScope
  source: ActivitySource
  state: SourceState
  entries: readonly ActivityEntry[]
  selected: number
  focused: boolean
}) {
  return (
    <box data-testid="activity-browse" flexDirection="column" width="100%" height="100%">
      <SectionHeader api={props.api} label="ACTIVITY" />
      <box flexDirection="column" paddingLeft={1} paddingRight={1} gap={1}>
        <text data-testid="activity-scope" fg={props.api.theme.current.textMuted}>
          {scopeDetail(props.scope)}
        </text>
        <Show when={props.state !== "ready"}>
          <box data-testid={`activity-state-${props.state}`} flexDirection="column">
            <StatusBadge
              api={props.api}
              kind={props.state === "ready" ? "saved" : props.state === "loading" ? "loading" : "warn"}
              label={stateLabel(props.state)}
            />
            <Show when={props.state === "empty"}>
              <text fg={props.api.theme.current.textMuted}>This source has nothing for the scope above.</text>
            </Show>
            <Show when={props.state === "unavailable"}>
              <text fg={props.api.theme.current.error}>{props.source.error}</text>
            </Show>
            <Show when={props.state === "stale"}>
              <text fg={props.api.theme.current.warning}>{props.source.error}</text>
              <text fg={props.api.theme.current.textMuted}>The entries below are the last ones that were read.</text>
            </Show>
          </box>
        </Show>
        <Show when={props.source.omitted}>
          <text fg={props.api.theme.current.textMuted}>
            {`${props.source.omitted} more entries were not read to keep this query bounded.`}
          </text>
        </Show>
        <box flexDirection="column">
          <For each={props.entries}>
            {(entry, index) => (
              <box
                data-testid={`activity-entry-${entry.id}`}
                flexDirection="row"
                gap={1}
                backgroundColor={
                  index() === props.selected && props.focused ? props.api.theme.current.backgroundElement : undefined
                }
              >
                <SelectionAccent api={props.api} selected={index() === props.selected && props.focused} />
                <text attributes={TextAttributes.BOLD}>{entry.title}</text>
                <text fg={props.api.theme.current.textMuted}>{entry.status}</text>
                <Show when={entry.runID}>
                  <text fg={props.api.theme.current.textMuted}>{entry.runID}</text>
                </Show>
                <text fg={props.api.theme.current.textMuted}>{entryTime(entry)}</text>
              </box>
            )}
          </For>
        </box>
        <text fg={props.api.theme.current.textMuted}>{freshnessLabel(props.source)}</text>
      </box>
    </box>
  )
}
