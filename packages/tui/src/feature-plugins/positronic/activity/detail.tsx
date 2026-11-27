/** @jsxImportSource @opentui/solid */
import { For, Show } from "solid-js"
import { TextAttributes } from "@opentui/core"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { StatusBadge } from "../projects/chrome"
import { continuationView, statusKind, statusLabel, timestamp } from "../goals/presentation"
import { formatMillionTokens } from "../goals/limits"
import type { GoalRecord } from "../goals/types"
import { entryTime } from "./presentation"
import type { ActivityEntry } from "./types"

/** The detail of the selected entry. The goal keeps its own vocabulary. */
export function ActivityDetail(props: { api: TuiPluginApi; entry?: ActivityEntry; goal?: GoalRecord }) {
  return (
    <box data-testid="activity-detail" flexDirection="column" width="100%" height="100%">
      <Show when={props.entry} fallback={<text fg={props.api.theme.current.textMuted}>Select an entry.</text>}>
        {(entry) => (
          <Show when={entry().source === "goal" && props.goal} fallback={<RunDetail api={props.api} entry={entry()} />}>
            {(goal) => <GoalDetail api={props.api} goal={goal()} />}
          </Show>
        )}
      </Show>
    </box>
  )
}

function RunDetail(props: { api: TuiPluginApi; entry: ActivityEntry }) {
  return (
    <box flexDirection="column" paddingTop={1} paddingLeft={2} paddingRight={2}>
      <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>
        {props.entry.scheduleName ?? props.entry.title}
      </text>
      <StatusBadge api={props.api} kind={runKind(props.entry.status)} label={props.entry.status} />
      <text>Started: {props.entry.at ? timestamp(props.entry.at) : "—"}</text>
      <Show when={props.entry.finishedAt !== undefined}>
        <text>Finished: {timestamp(props.entry.finishedAt!)}</text>
      </Show>
      <Show when={props.entry.attempts !== undefined}>
        <text>{`Attempts: ${props.entry.attempts}`}</text>
      </Show>
      <Show when={props.entry.reasonCode}>
        <text>Reason: {props.entry.reasonCode}</text>
      </Show>
      <Show when={props.entry.detail}>
        <text>{props.entry.detail}</text>
      </Show>
      <Show when={props.entry.sessionID}>
        <text fg={props.api.theme.current.textMuted}>{`Receipt session: ${props.entry.sessionID}`}</text>
      </Show>
      <Show when={props.entry.messageID}>
        <text fg={props.api.theme.current.textMuted}>{`Receipt message: ${props.entry.messageID}`}</text>
      </Show>
      <Show when={props.entry.events?.length}>
        <box flexDirection="column" paddingTop={1}>
          <text attributes={TextAttributes.BOLD}>EVENTS</text>
          <For each={props.entry.events}>
            {(event) => (
              <text fg={props.api.theme.current.textMuted}>
                {`${timestamp(event.at)} · ${event.status} · attempt ${event.attempt}${event.reasonCode ? ` · reason ${event.reasonCode}` : ""}${event.detail ? ` · ${event.detail}` : ""}`}
              </text>
            )}
          </For>
        </box>
      </Show>
      <box paddingTop={1}>
        <text fg={props.api.theme.current.textMuted}>{`Last seen ${entryTime(props.entry)}. The full history stays in the Schedule Workshop.`}</text>
      </box>
    </box>
  )
}

function GoalDetail(props: { api: TuiPluginApi; goal: GoalRecord }) {
  const view = () => continuationView(props.goal)
  return (
    <box flexDirection="column" paddingTop={1} paddingLeft={2} paddingRight={2}>
      <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>
        {props.goal.objective}
      </text>
      <StatusBadge api={props.api} kind={statusKind(props.goal.status)} label={statusLabel(props.goal.status)} />
      <text>{`Objective: ${props.goal.objective}`}</text>
      <text>{`Project: ${props.goal.projectKey}`}</text>
      <text>{`Updated: ${timestamp(props.goal.updatedAt)}`}</text>
      <box flexDirection="column" paddingTop={1}>
        <text attributes={TextAttributes.BOLD}>CONTINUATION</text>
        <text>{`Opt-in: ${view().optIn}`}</text>
        <text>{`State: ${view().label}`}</text>
        <Show when={view().reason}>
          <text fg={props.api.theme.current.textMuted}>{view().reason}</text>
        </Show>
      </box>
      <Show when={props.goal.review}>
        {(review) => (
          <box flexDirection="column" paddingTop={1}>
            <text attributes={TextAttributes.BOLD}>REVIEW</text>
            <text>{`State: ${review().state}`}</text>
            <Show when={review().decision}>
              <text>{`Decision: ${review().decision}`}</text>
            </Show>
            <Show when={review().reason}>
              <text fg={props.api.theme.current.textMuted}>{review().reason}</text>
            </Show>
          </box>
        )}
      </Show>
      <box flexDirection="column" paddingTop={1}>
        <text attributes={TextAttributes.BOLD}>LIMITS USED</text>
        <text fg={props.api.theme.current.textMuted}>{`Turns  ${props.goal.progress.turns} / ${props.goal.limits.maxTurns}`}</text>
        <text fg={props.api.theme.current.textMuted}>
          {`Tokens ${formatMillionTokens(props.goal.progress.tokens)} / ${formatMillionTokens(props.goal.limits.maxTokens)}`}
        </text>
      </box>
    </box>
  )
}

function runKind(status: string) {
  if (status === "complete" || status === "success") return "saved" as const
  if (status === "failed" || status === "blocked" || status === "denied") return "error" as const
  if (status === "running" || status === "pending") return "loading" as const
  return "info" as const
}
