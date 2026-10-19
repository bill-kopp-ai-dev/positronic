/** @jsxImportSource @opentui/solid */
import { TextAttributes } from "@opentui/core"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { For, Show } from "solid-js"
import { KeyChip } from "../projects/chrome"
import type { Schedule } from "./types"

export function ScheduleGrantsView(props: {
  api: TuiPluginApi
  name: string
  compact: boolean
  loading: boolean
  error?: string
  schedule?: Schedule
  authorization?: "current" | "approval-stale" | "grants-absent"
}) {
  return (
    <box
      data-testid="schedules-grants-view"
      width={props.compact ? "100%" : "62%"}
      flexGrow={1}
      minHeight={0}
      flexDirection="column"
      paddingLeft={2}
      paddingRight={2}
    >
      <box
        flexDirection="column"
        flexGrow={1}
        minHeight={0}
        border
        borderStyle="rounded"
        borderColor={props.api.theme.current.borderSubtle ?? props.api.theme.current.textMuted}
        title=" Stored grants "
        titleColor={props.api.theme.current.primary}
        backgroundColor={props.api.theme.current.backgroundPanel}
        paddingLeft={2}
        paddingRight={2}
        paddingTop={1}
        paddingBottom={1}
      >
        <scrollbox flexGrow={1} minHeight={0} verticalScrollbarOptions={{ visible: false }}>
          <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.text}>{props.name}</text>
          <Show when={props.loading}>
            <text fg={props.api.theme.current.textMuted}>Loading stored grants...</text>
          </Show>
          <Show when={!props.loading && props.error}>
            <text fg={props.api.theme.current.error ?? props.api.theme.current.text}>
              {`Unable to load grants: ${props.error}`}
            </text>
          </Show>
          <Show when={!props.loading && !props.error && !props.schedule}>
            <text fg={props.api.theme.current.textMuted}>Schedule details are unavailable.</text>
          </Show>
          <Show when={!props.loading && !props.error && props.schedule}>
            <Show when={props.schedule?.grants?.length} fallback={<text>No grants stored.</text>}>
              <For each={props.schedule?.grants}>
                {(grant) => <text fg={props.api.theme.current.text}>{`${grant.permission} → ${grant.pattern}`}</text>}
              </For>
            </Show>
          </Show>
          <Show when={props.authorization}>
            <text fg={props.api.theme.current.text}>Authorization: {props.authorization}</text>
          </Show>
          <text fg={props.api.theme.current.textMuted}>
            Stored grants authorize runs only while the schedule revision matches its approval.
            Changing the definition can invalidate them.
          </text>
          <text fg={props.api.theme.current.textMuted}>Review the prompt and grants, then approve this revision in the CLI:</text>
          <text fg={props.api.theme.current.text}>{`positronic schedule authorize ${props.name}`}</text>
          <text fg={props.api.theme.current.text}>{"  --grant permission=pattern --approve-automation"}</text>
          <text fg={props.api.theme.current.textMuted}>Repeat --grant for each entry. To revoke all grants:</text>
          <text fg={props.api.theme.current.text}>{`positronic schedule authorize ${props.name} --revoke`}</text>
          <text fg={props.api.theme.current.textMuted}>Do not combine --revoke with --grant.</text>
          <text fg={props.api.theme.current.textMuted}>
            A blocked run will not retry automatically. After approval, press Shift+R to retry it; future runs use the new approval.
          </text>
        </scrollbox>
        <KeyChip api={props.api} label="Esc / Ctrl+C / q close" />
      </box>
    </box>
  )
}
