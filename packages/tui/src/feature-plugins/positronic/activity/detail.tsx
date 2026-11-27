/** @jsxImportSource @opentui/solid */
import { For, Show } from "solid-js"
import { TextAttributes } from "@opentui/core"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { StatusBadge } from "../projects/chrome"
import { continuationView, statusKind, statusLabel, timestamp } from "../goals/presentation"
import { formatMillionTokens } from "../goals/limits"
import type { GoalRecord } from "../goals/types"
import { entryTime, kindLabel } from "./presentation"
import { actionFor, facetStates, isDivergent, lifecycle } from "./work"
import type { WorkItem } from "./types"

/**
 * The detail of the selected work. The goal keeps its own vocabulary; every
 * other work shows the lifecycle of its evidence and the state of each facet
 * on its own line.
 */
export function ActivityDetail(props: { api: TuiPluginApi; item?: WorkItem; goal?: GoalRecord }) {
  return (
    <box data-testid="activity-detail" flexDirection="column" width="100%" height="100%">
      <Show when={props.item} fallback={<text fg={props.api.theme.current.textMuted}>Select an entry.</text>}>
        {(item) => (
          <Show when={item().kind === "goal" && props.goal} fallback={<WorkDetail api={props.api} item={item()} />}>
            {(goal) => <GoalDetail api={props.api} goal={goal()} />}
          </Show>
        )}
      </Show>
    </box>
  )
}

function WorkDetail(props: { api: TuiPluginApi; item: WorkItem }) {
  const states = () => facetStates(props.item)
  const action = () => actionFor(props.item)
  return (
    <box flexDirection="column" paddingTop={1} paddingLeft={2} paddingRight={2}>
      <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>
        {props.item.title}
      </text>
      <StatusBadge api={props.api} kind={runKind(props.item.status)} label={props.item.status} />
      <text fg={props.api.theme.current.textMuted}>{kindLabel(props.item.kind)}</text>
      <box flexDirection="column" paddingTop={1}>
        <text attributes={TextAttributes.BOLD}>ACTION</text>
        <Show
          when={action()}
          fallback={<text fg={props.api.theme.current.textMuted}>This work has no action of its own.</text>}
        >
          {(current) => <text>{`x ${current().label}`}</text>}
        </Show>
        <Show when={props.item.facets.delegation?.cancelRequested}>
          <text fg={props.api.theme.current.warning}>A cancel was requested. The work may still be running.</text>
        </Show>
      </box>
      <box flexDirection="column" paddingTop={1}>
        <text attributes={TextAttributes.BOLD}>LIFECYCLE</text>
        <For each={lifecycle(props.item)}>
          {(step) => (
            <text fg={props.api.theme.current.textMuted}>{`${step.phase}: ${step.evidence}`}</text>
          )}
        </For>
      </box>
      <box flexDirection="column" paddingTop={1}>
        <text attributes={TextAttributes.BOLD}>STATES</text>
        <For each={states()}>
          {(facet) => <text fg={props.api.theme.current.textMuted}>{`${facet.label}: ${facet.state}`}</text>}
        </For>
        <Show when={isDivergent(props.item)}>
          <text fg={props.api.theme.current.warning}>These states disagree. The work is not over.</text>
        </Show>
      </box>
      <Show when={props.item.facets.occurrence?.detail}>
        <text>{props.item.facets.occurrence!.detail}</text>
      </Show>
      <Show when={props.item.facets.occurrence?.reasonCode}>
        <text>{`Reason: ${props.item.facets.occurrence!.reasonCode}`}</text>
      </Show>
      <Show when={props.item.facets.occurrence?.attempts !== undefined}>
        <text>{`Attempts: ${props.item.facets.occurrence!.attempts}`}</text>
      </Show>
      <Show when={props.item.facets.process?.reason}>
        <text>{`Process reason: ${props.item.facets.process!.reason}`}</text>
      </Show>
      <Show when={props.item.facets.occurrence?.events?.length}>
        <box flexDirection="column" paddingTop={1}>
          <text attributes={TextAttributes.BOLD}>EVENTS</text>
          <For each={props.item.facets.occurrence!.events!}>
            {(event) => (
              <text fg={props.api.theme.current.textMuted}>
                {`${timestamp(event.at)} · ${event.status} · attempt ${event.attempt}${event.reasonCode ? ` · reason ${event.reasonCode}` : ""}${event.detail ? ` · ${event.detail}` : ""}`}
              </text>
            )}
          </For>
        </box>
      </Show>
      <box flexDirection="column" paddingTop={1}>
        <text attributes={TextAttributes.BOLD}>LINKS</text>
        <Show when={props.item.links.scheduleName}>
          <text fg={props.api.theme.current.textMuted}>
            {`Schedule: ${props.item.links.scheduleName}${props.item.links.runID ? ` · ${props.item.links.runID}` : ""}`}
          </text>
        </Show>
        <Show when={props.item.links.childSessionID}>
          <text fg={props.api.theme.current.textMuted}>{`Child session: ${props.item.links.childSessionID}`}</text>
        </Show>
        <Show when={props.item.links.messageID}>
          <text fg={props.api.theme.current.textMuted}>{`Message: ${props.item.links.messageID}`}</text>
        </Show>
        <Show when={props.item.links.delegationID}>
          <text fg={props.api.theme.current.textMuted}>{`Delegation: ${props.item.links.delegationID}`}</text>
        </Show>
      </box>
      <box paddingTop={1}>
        <text fg={props.api.theme.current.textMuted}>{`Last seen ${entryTime(props.item.at)}. Opening this panel only reads.`}</text>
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
  if (status === "complete" || status === "success" || status === "completed" || status === "promoted") return "saved" as const
  if (status === "failed" || status === "error" || status === "blocked" || status === "denied" || status === "cancelled")
    return "error" as const
  if (status === "running" || status === "pending" || status === "admitted" || status === "active") return "loading" as const
  return "info" as const
}
