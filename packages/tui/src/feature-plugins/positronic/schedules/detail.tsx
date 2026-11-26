/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { TextAttributes } from "@opentui/core"
import { For, Show } from "solid-js"
import { Card, StatusBadge } from "../projects/chrome"
import { date, errorMessage } from "./presentation"
import type { ScheduleRead, ScheduleRun, ScheduleSummary } from "./types"

export type DetailTab = "definition" | "prompt" | "runs"

export function ScheduleDetail(props: {
  api: TuiPluginApi
  selected?: ScheduleSummary
  read?: ScheduleRead
  tab: DetailTab
  onTab: (tab: DetailTab) => void
  runs?: { runs: ScheduleRun[] }
  runsLoading: boolean
  runsError?: unknown
  draft?: { name: string; prompt: string }
}) {
  return (
    <box flexDirection="column" flexGrow={1} paddingLeft={2}>
      <scrollbox flexGrow={1} minHeight={0} verticalScrollbarOptions={{ visible: false }}>
        <Show when={props.selected} fallback={<text>Select a schedule to inspect it.</text>}>
          {(item) => (
            <>
              <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>
                {item().schedule.name}
              </text>
              <StatusBadge
                api={props.api}
                kind={item().schedule.enabled ? "saved" : "warn"}
                label={item().schedule.enabled ? "enabled" : "paused"}
              />
              <text fg={props.api.theme.current.textMuted}>Next: {date(item().nextRunAt)}</text>
              <box flexDirection="row" gap={2} paddingTop={1} paddingBottom={1}>
                <For each={["definition", "prompt", "runs"] as const}>
                  {(value) => (
                    <text
                      onMouseUp={() => props.onTab(value)}
                      fg={props.tab === value ? props.api.theme.current.primary : props.api.theme.current.textMuted}
                    >
                      {value.toUpperCase()}
                    </text>
                  )}
                </For>
              </box>
              <Show when={props.tab === "definition"}>
                <Show when={props.read?.schedule?.name === item().schedule.name && props.read?.authorization}>
                  <text>Authorization: {props.read?.authorization}</text>
                  <Show when={props.read?.authorization === "approval-stale"}>
                    <text fg={props.api.theme.current.textMuted}>
                      {item().schedule.action === "shell"
                        ? "Approval is stale. The fixed command will not spawn until positronic schedule authorize approves it again."
                        : "Approval is stale. Review the prompt and grants, then reauthorize in the CLI before future runs can pass policy."}
                    </text>
                    <text fg={props.api.theme.current.textMuted}>
                      A blocked run is not retried automatically; after reauthorization, press Shift+R to retry it.
                    </text>
                  </Show>
                </Show>
                <text>Kind: {item().schedule.kind}</text>
                <text>Action: {item().schedule.action ?? "prompt"}</text>
                <text>Trigger: {item().schedule.trigger}</text>
                <Show when={item().schedule.action === "shell"}>
                  <text>Command: {item().schedule.command}</text>
                  <text>Shell: {item().schedule.shell}</text>
                  <text>Location: {item().schedule.location}</text>
                  <text>Directory: {item().schedule.directory}</text>
                  <text>Deadline: {item().schedule.deadlineMs} ms</text>
                  <text>Directory identity: {item().schedule.directoryIdentity ?? "not observed"}</text>
                </Show>
                <text>Timing: {item().schedule.cron ?? (item().schedule.intervalMs !== undefined ? `${item().schedule.intervalMs} ms` : undefined) ?? date(item().schedule.runAt)}</text>
                <text>Project: {item().schedule.projectKey ?? item().schedule.projectPath ?? "global"}</text>
                <text>Destination: {scheduleDestination(item().schedule)}</text>
                <text>Stored grants: {item().schedule.grants?.length ?? 0}</text>
                <For each={item().schedule.grants ?? []}>
                  {(grant) => <text>  {grant.permission} → {grant.pattern}</text>}
                </For>
                <Show when={item().schedule.grants?.length}>
                  <text fg={props.api.theme.current.textMuted}>Grants are checked against the saved schedule revision at each run.</text>
                </Show>
                <text>ID: {item().schedule.id}</text>
                <Show when={props.read?.schedule}>
                  <text>Updated: {date(props.read!.schedule.updatedAt)}</text>
                </Show>
              </Show>
              <Show when={props.tab === "prompt"}>
                <text>{props.read?.schedule.prompt ?? item().schedule.prompt}</text>
                <Show when={props.draft?.name === item().schedule.name}>
                  <Card api={props.api} tone="warn" title="Unsaved draft">
                    <text>{props.draft!.prompt}</text>
                    <text>Press L to reload the snapshot, then e to review and save.</text>
                  </Card>
                </Show>
              </Show>
              <Show when={props.tab === "runs"}>
                <Show when={!props.runsLoading} fallback={<text>Loading runs...</text>}>
                  <Show when={!props.runsError} fallback={<text fg="red">{errorMessage(props.runsError)}</text>}>
                    <For each={props.runs?.runs ?? []} fallback={<text>No runs recorded.</text>}>
                      {(run) => (
                        <text>
                          {date(run.startedAt)} · {run.status} · attempt {run.attempts}{run.receipt ? ` · ${run.receipt.generation}/${run.receipt.stage} · session ${run.receipt.sessionID} · message ${run.receipt.messageID}` : ""}{run.reasonCode ? ` · reason ${run.reasonCode}` : ""} {run.detail ?? ""}
                          {run.events?.map((event) => `\n  ${date(event.at)} · ${event.status} · attempt ${event.attempt}${event.reasonCode ? ` · reason ${event.reasonCode}` : ""}${event.detail ? ` · ${event.detail}` : ""}`).join("") ?? ""}
                        </text>
                      )}
                    </For>
                  </Show>
                </Show>
                <text fg={props.api.theme.current.textMuted}>
                  Latest 50 runs. Runs remain stored after deletion, but are no longer available by name.
                </text>
                <Show when={item().schedule.action === "shell"}>
                  <text fg={props.api.theme.current.textMuted}>
                    Cancel an active run with positronic schedule cancel {item().schedule.name} {"<runID>"} --server. The slot closes only after the supervisor accepts the job id.
                  </text>
                </Show>
              </Show>
            </>
          )}
        </Show>
      </scrollbox>
    </box>
  )
}

function scheduleDestination(schedule: ScheduleSummary["schedule"]) {
  const target = schedule.target
  if (target?.generation === "v2") return `V2 session ${target.sessionID} · ${target.projectKey}`
  return schedule.sessionID ?? schedule.skill ?? "notification"
}
