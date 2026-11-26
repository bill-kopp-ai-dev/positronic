/** @jsxImportSource @opentui/solid */
import { For, Match, Show, Switch } from "solid-js"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { Card, KeyChip, StatusBadge } from "../projects/chrome"
import { actionHint, ageLabel, continuationView, durationLabel, statusKind, statusLabel, timestamp } from "./presentation"
import type { DetailTab, GoalRecord } from "./types"
import { formatMillionTokens, GoalLimitsPanel } from "./limits"

function StatusTab(props: { goal: GoalRecord; api: TuiPluginApi }) {
  const view = continuationView(props.goal)
  return (
    <box flexDirection="column" width="100%">
      <box flexDirection="row" gap={2} paddingBottom={1}>
        <StatusBadge api={props.api} kind={statusKind(props.goal.status)} label={statusLabel(props.goal.status)} />
        <text fg={props.api.theme.current.textMuted}>{`Updated ${ageLabel(props.goal.updatedAt)}`}</text>
      </box>
      <Card api={props.api} title="continuation">
        <box flexDirection="column">
          <text>{`Opt-in               ${view.optIn}`}</text>
          <text>{`State                ${view.label}`}</text>
          <Show when={view.reason}>{(reason) => <text>{`Reason               ${reason()}`}</text>}</Show>
        </box>
      </Card>
      <Card api={props.api} title="objective">
        <text>{props.goal.objective}</text>
      </Card>
      <Card api={props.api} tone="muted" title="limits used">
        <box flexDirection="column">
          <text>{`Turns                 ${props.goal.progress.turns} / ${props.goal.limits.maxTurns}`}</text>
          <text>{`Tokens                ${formatMillionTokens(props.goal.progress.tokens)} / ${formatMillionTokens(props.goal.limits.maxTokens)} tokens`}</text>
          <text fg={props.api.theme.current.textMuted}>
            {`Duration cap          ${durationLabel(props.goal.limits.maxDurationSeconds)}`}
          </text>
        </box>
      </Card>
      <Show when={props.goal.reason}>
        {(reason) => (
          <Card api={props.api} tone="warn" title="current reason">
            <text>{reason()}</text>
          </Card>
        )}
      </Show>
      <Show when={props.goal.evidence}>
        {(evidence) => (
          <Card api={props.api} tone="info" title="completion evidence">
            <box flexDirection="column">
              <text>{evidence().summary}</text>
              <For each={evidence().criteria}>{(item) => <text>{`${item.criterion}: ${item.evidence}`}</text>}</For>
              <For each={evidence().checks}>
                {(check) => <text>{`${check.status} · ${check.name}${check.detail ? ` · ${check.detail}` : ""}`}</text>}
              </For>
              <Show when={evidence().changedFiles.length > 0}>
                <text>{`Changed files: ${evidence().changedFiles.join(", ")}`}</text>
              </Show>
              <Show when={evidence().limitations}>
                {(limitations) => <text>{`Limitations: ${limitations()}`}</text>}
              </Show>
            </box>
          </Card>
        )}
      </Show>
    </box>
  )
}

function LifecycleTab(props: { goal: GoalRecord; api: TuiPluginApi }) {
  return (
    <box flexDirection="column" width="100%">
      <Card api={props.api} title="current state">
        <box flexDirection="column">
          <StatusBadge api={props.api} kind={statusKind(props.goal.status)} label={statusLabel(props.goal.status)} />
          <Show when={props.goal.reason}>{(reason) => <text>{reason()}</text>}</Show>
        </box>
      </Card>
      <Card api={props.api} tone="muted" title="timing">
        <box flexDirection="column">
          <text>{`Created  ${ageLabel(props.goal.createdAt)} · ${timestamp(props.goal.createdAt)}`}</text>
          <text>{`Updated  ${ageLabel(props.goal.updatedAt)} · ${timestamp(props.goal.updatedAt)}`}</text>
        </box>
      </Card>
      <Card api={props.api} tone="info" title="operator actions">
        <box flexDirection="column">
          <KeyChip api={props.api} label={actionHint(props.goal)} emphasis="primary" />
          <text fg={props.api.theme.current.textMuted}>Completion and blocking are controlled by the agent.</text>
        </box>
      </Card>
    </box>
  )
}

function MetaTab(props: { goal: GoalRecord; api: TuiPluginApi }) {
  return (
    <box flexDirection="column" width="100%">
      <Card api={props.api} title="identity">
        <box flexDirection="column">
          <text>{`Goal ID        ${props.goal.id}`}</text>
          <text>{`Session        ${props.goal.sessionID}`}</text>
          <text>{`Project        ${props.goal.displayName || props.goal.projectKey}`}</text>
          <text>{`Project key    ${props.goal.projectKey}`}</text>
        </box>
      </Card>
      <Card api={props.api} tone="muted" title="location">
        <text>{props.goal.projectPath}</text>
      </Card>
      <Card api={props.api} tone="muted" title="configuration">
        <box flexDirection="column">
          <text>{`Schema version        ${props.goal.schemaVersion}`}</text>
        </box>
      </Card>
    </box>
  )
}

export function GoalDetail(props: {
  api: TuiPluginApi
  goal: GoalRecord
  tab: DetailTab
  editingLimits?: boolean
  maxTurns?: string
  maxTokens?: string
  limitsFocus?: "tokens" | "turns"
  limitsError?: string
  onMaxTurnsChange?: (value: string) => void
  onMaxTokensChange?: (value: string) => void
}) {
  return (
    <scrollbox
      data-testid="goals-detail"
      flexGrow={1}
      minHeight={0}
      width="100%"
      verticalScrollbarOptions={{ visible: false }}
    >
      <box flexDirection="column" paddingTop={1} paddingLeft={1} paddingRight={1}>
        <Switch>
          <Match when={props.tab === "status"}>
            <StatusTab goal={props.goal} api={props.api} />
          </Match>
          <Match when={props.tab === "lifecycle"}>
            <LifecycleTab goal={props.goal} api={props.api} />
          </Match>
          <Match when={props.tab === "meta"}>
            <MetaTab goal={props.goal} api={props.api} />
          </Match>
          <Match when={props.tab === "limits"}>
            <GoalLimitsPanel
              api={props.api}
              goal={props.goal}
              editing={props.editingLimits ?? false}
              maxTurns={props.maxTurns ?? String(props.goal.limits.maxTurns)}
              maxTokens={props.maxTokens ?? String(props.goal.limits.maxTokens)}
              focus={props.limitsFocus ?? "tokens"}
              error={props.limitsError}
              onMaxTurnsChange={props.onMaxTurnsChange ?? (() => {})}
              onMaxTokensChange={props.onMaxTokensChange ?? (() => {})}
            />
          </Match>
        </Switch>
      </box>
    </scrollbox>
  )
}
