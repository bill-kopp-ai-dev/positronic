/** @jsxImportSource @opentui/solid */
import { Match, Switch } from "solid-js"
import { TextAttributes } from "@opentui/core"
import type { JSX } from "solid-js"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import type { DetailTab, GoalRecord } from "./types"

function Section(props: { title: string; children: JSX.Element }): JSX.Element {
  return (
    <box flexDirection="column">
      <text attributes={TextAttributes.BOLD}>┃ {props.title}</text>
      {props.children}
    </box>
  )
}

function formatTime(ms: number): string {
  return new Date(ms).toISOString()
}

function StatusTab(props: { goal: GoalRecord; api: TuiPluginApi }) {
  return (
    <box flexDirection="column">
      <Section title="OBJECTIVE">
        <text>{props.goal.objective}</text>
      </Section>
      <Section title="STATUS">
        <text>{props.goal.status}</text>
      </Section>
      <Section title="BUDGET">
        <text fg={props.api.theme.current.textMuted}>
          turns {props.goal.progress.turns}/{props.goal.limits.maxTurns} · tokens{" "}
          {props.goal.progress.tokens}/{props.goal.limits.maxTokens} · no-progress{" "}
          {props.goal.progress.noProgressTurns}/{props.goal.limits.maxNoProgressTurns}
        </text>
      </Section>
    </box>
  )
}

function LifecycleTab(props: { goal: GoalRecord; api: TuiPluginApi }) {
  return (
    <box flexDirection="column">
      <Section title="CREATED">
        <text fg={props.api.theme.current.textMuted}>{formatTime(props.goal.createdAt)}</text>
      </Section>
      <Section title="UPDATED">
        <text fg={props.api.theme.current.textMuted}>{formatTime(props.goal.updatedAt)}</text>
      </Section>
      <Switch>
        <Match when={props.goal.reason}>
          {(reason) => (
            <Section title="REASON">
              <text fg={props.api.theme.current.error}>{reason()}</text>
            </Section>
          )}
        </Match>
      </Switch>
    </box>
  )
}

function HistoryTab(props: { goal: GoalRecord; api: TuiPluginApi }) {
  return (
    <box flexDirection="column">
      <text fg={props.api.theme.current.textMuted}>
        History events are recorded by the goal service; the v1 surface exposes only the current
        state.
      </text>
    </box>
  )
}

function MetaTab(props: { goal: GoalRecord; api: TuiPluginApi }) {
  return (
    <box flexDirection="column">
      <Section title="ID">
        <text>{props.goal.id}</text>
      </Section>
      <Section title="PROJECT">
        <text>{props.goal.projectKey}</text>
      </Section>
      <Section title="PATH">
        <text fg={props.api.theme.current.textMuted}>{props.goal.projectPath}</text>
      </Section>
    </box>
  )
}

export function GoalDetail(props: { api: TuiPluginApi; goal: GoalRecord; tab: DetailTab }) {
  return (
    <box data-testid="goals-detail" flexDirection="column" width="100%" height="100%">
      <Switch>
        <Match when={props.tab === "status"}>
          <StatusTab goal={props.goal} api={props.api} />
        </Match>
        <Match when={props.tab === "lifecycle"}>
          <LifecycleTab goal={props.goal} api={props.api} />
        </Match>
        <Match when={props.tab === "history"}>
          <HistoryTab goal={props.goal} api={props.api} />
        </Match>
        <Match when={props.tab === "meta"}>
          <MetaTab goal={props.goal} api={props.api} />
        </Match>
      </Switch>
    </box>
  )
}
