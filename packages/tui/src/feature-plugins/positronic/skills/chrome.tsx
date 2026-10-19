/** @jsxImportSource @opentui/solid */
import type { RGBA } from "@opentui/core"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { TextAttributes } from "@opentui/core"
import type { JSX } from "solid-js"
import type { ProposalSummary, SkillScope } from "./types"

function scopeColor(theme: TuiPluginApi["theme"]["current"], scope: SkillScope): RGBA {
  if (scope === "global") return theme.primary
  return theme.accent ?? theme.success ?? theme.primary
}

export function ScopeBadge(props: { api: TuiPluginApi; scope: SkillScope; compact?: boolean }): JSX.Element {
  return (
    <text attributes={TextAttributes.BOLD} fg={scopeColor(props.api.theme.current, props.scope)}>
      {props.compact ? (props.scope === "global" ? "G" : "L") : props.scope === "global" ? "GLOBAL" : "LOCAL"}
    </text>
  )
}

function operationColor(theme: TuiPluginApi["theme"]["current"], operation: ProposalSummary["operation"]): RGBA {
  if (operation === "create") return theme.success ?? theme.primary
  if (operation === "delete") return theme.error ?? theme.text
  return theme.warning ?? theme.primary
}

export function operationMarker(operation: ProposalSummary["operation"]): string {
  if (operation === "create") return "+"
  if (operation === "delete") return "−"
  return "~"
}

export function OperationBadge(props: {
  api: TuiPluginApi
  operation: ProposalSummary["operation"]
  compact?: boolean
}): JSX.Element {
  return (
    <text attributes={TextAttributes.BOLD} fg={operationColor(props.api.theme.current, props.operation)}>
      {props.compact ? operationMarker(props.operation) : props.operation.toUpperCase()}
    </text>
  )
}

export function EmptyState(props: { api: TuiPluginApi; title: string; description?: string }): JSX.Element {
  return (
    <box
      data-testid="skills-empty-state"
      flexGrow={1}
      minHeight={0}
      flexDirection="column"
      alignItems="center"
      justifyContent="center"
    >
      <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.text}>
        {props.title}
      </text>
      {props.description ? <text fg={props.api.theme.current.textMuted}>{props.description}</text> : null}
    </box>
  )
}

export function ContentPanel(props: {
  api: TuiPluginApi
  title: string
  tone?: "info" | "warn" | "danger" | "muted"
  children: JSX.Element
}): JSX.Element {
  const color = () => {
    if (props.tone === "warn") return props.api.theme.current.warning ?? props.api.theme.current.primary
    if (props.tone === "danger") return props.api.theme.current.error ?? props.api.theme.current.text
    if (props.tone === "muted") return props.api.theme.current.borderSubtle ?? props.api.theme.current.textMuted
    return props.api.theme.current.primary
  }
  return (
    <box flexGrow={1} minHeight={0} flexDirection="column" paddingTop={1}>
      <box flexShrink={0} paddingLeft={2} border={["left"]} borderColor={color()}>
        <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.text}>
          {props.title.toUpperCase()}
        </text>
      </box>
      <scrollbox
        data-testid="skills-content-scrollbox"
        flexGrow={1}
        minHeight={0}
        paddingLeft={2}
        paddingRight={1}
        border={["left"]}
        borderColor={color()}
        backgroundColor={props.api.theme.current.backgroundElement}
        verticalScrollbarOptions={{ visible: false }}
      >
        {props.children}
      </scrollbox>
    </box>
  )
}
