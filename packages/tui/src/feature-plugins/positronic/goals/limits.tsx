/** @jsxImportSource @opentui/solid */
import { TextAttributes } from "@opentui/core"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { Card, KeyChip } from "../projects/chrome"
import type { GoalRecord } from "./types"

export function parsePositiveInteger(input: string): number | undefined {
  const value = input.trim()
  if (!/^\d+$/.test(value)) return undefined
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined
}

const TOKENS_PER_MILLION = 1_000_000

export function parsePositiveMillionTokens(input: string): number | undefined {
  const value = input.trim()
  const match = /^(\d+)(?:\.(\d{1,6}))?$/.exec(value)
  if (!match) return undefined
  const parsed = BigInt(match[1]) * BigInt(TOKENS_PER_MILLION) + BigInt((match[2] ?? "").padEnd(6, "0"))
  return parsed > 0n && parsed <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(parsed) : undefined
}

export function formatMillionTokens(tokens: number): string {
  return `${(tokens / TOKENS_PER_MILLION).toLocaleString("en-US", { maximumFractionDigits: 6 })}M`
}

function meter(value: number, limit: number): string {
  const ratio = Math.max(0, Math.min(1, value / limit))
  const filled = Math.round(ratio * 20)
  return `${"▰".repeat(filled)}${"▱".repeat(20 - filled)}`
}

function percent(value: number, limit: number): number {
  return Math.round((value / limit) * 100)
}

export type GoalLimitsPanelProps = {
  readonly api: TuiPluginApi
  readonly goal: GoalRecord
  readonly editing: boolean
  readonly maxTurns: string
  readonly maxTokens: string
  readonly focus: "tokens" | "turns"
  readonly error?: string
  readonly onMaxTurnsChange: (value: string) => void
  readonly onMaxTokensChange: (value: string) => void
}

export function GoalLimitsPanel(props: GoalLimitsPanelProps) {
  const turnPercent = (): number => percent(props.goal.progress.turns, props.goal.limits.maxTurns)
  const tokenPercent = (): number => percent(props.goal.progress.tokens, props.goal.limits.maxTokens)

  return (
    <box data-testid="goals-limits-panel" flexDirection="column" width="100%">
      <box flexDirection="row" paddingBottom={1}>
        <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>
          {props.editing ? "CONFIGURE BUDGET" : "BUDGET GUARDRAILS"}
        </text>
      </box>
      {props.editing ? (
        <Card api={props.api} tone="info" title="session limits">
          <box flexDirection="column" gap={1}>
            <text fg={props.api.theme.current.textMuted}>
              Token limits use millions: 1 = 1M tokens (up to six decimal places). Current usage is kept.
            </text>
            <box flexDirection="column">
              <text attributes={TextAttributes.BOLD}>TOKEN CEILING (M TOKENS)</text>
              <text fg={props.api.theme.current.textMuted}>
                {`Used ${formatMillionTokens(props.goal.progress.tokens)} tokens · currently ${formatMillionTokens(props.goal.limits.maxTokens)} tokens`}
              </text>
              <input
                value={props.maxTokens}
                onInput={props.onMaxTokensChange}
                placeholder="1"
                focused={props.focus === "tokens"}
                cursorColor={props.api.theme.current.primary}
              />
            </box>
            <box flexDirection="column">
              <text attributes={TextAttributes.BOLD}>TURN CEILING (TURNS)</text>
              <text fg={props.api.theme.current.textMuted}>
                {`Used ${props.goal.progress.turns} turns · currently ${props.goal.limits.maxTurns} turns`}
              </text>
              <input
                value={props.maxTurns}
                onInput={props.onMaxTurnsChange}
                placeholder="75"
                focused={props.focus === "turns"}
                cursorColor={props.api.theme.current.primary}
              />
            </box>
            {props.error ? <text fg={props.api.theme.current.error}>{props.error}</text> : null}
            <box flexDirection="row" gap={1} paddingTop={1}>
              <KeyChip api={props.api} label="↵ save" emphasis="primary" />
              <KeyChip api={props.api} label="tab next field" />
              <KeyChip api={props.api} label="esc cancel" />
            </box>
          </box>
        </Card>
      ) : (
        <box flexDirection="column" gap={1}>
          <Card api={props.api} title="token budget" tone={tokenPercent() >= 100 ? "warn" : "info"}>
            <box flexDirection="column">
              <box flexDirection="row" justifyContent="space-between">
                <text attributes={TextAttributes.BOLD}>{`${formatMillionTokens(props.goal.progress.tokens)} / ${formatMillionTokens(props.goal.limits.maxTokens)} tokens`}</text>
                <text fg={props.api.theme.current.textMuted}>{`${tokenPercent()}%`}</text>
              </box>
              <text fg={tokenPercent() >= 100 ? props.api.theme.current.warning : props.api.theme.current.primary}>
                {meter(props.goal.progress.tokens, props.goal.limits.maxTokens)}
              </text>
              <text fg={props.api.theme.current.textMuted}>Cumulative model tokens recorded for this goal.</text>
            </box>
          </Card>
          <Card api={props.api} title="turn budget" tone={turnPercent() >= 100 ? "warn" : "info"}>
            <box flexDirection="column">
              <box flexDirection="row" justifyContent="space-between">
                <text attributes={TextAttributes.BOLD}>{`${props.goal.progress.turns} / ${props.goal.limits.maxTurns} turns`}</text>
                <text fg={props.api.theme.current.textMuted}>{`${turnPercent()}%`}</text>
              </box>
              <text fg={turnPercent() >= 100 ? props.api.theme.current.warning : props.api.theme.current.primary}>
                {meter(props.goal.progress.turns, props.goal.limits.maxTurns)}
              </text>
              <text fg={props.api.theme.current.textMuted}>A turn is counted when a model step finishes.</text>
            </box>
          </Card>
          <Card api={props.api} tone="muted" title="how limits work">
            <box flexDirection="column">
              <text>Turn and token budgets are cumulative. The duration cap applies to each active run.</text>
              <text>Reaching a limit stops the current run after the active model step.</text>
              <text>For turn or token limits, raise the reached ceiling and save, then press r to resume.</text>
              <text>Resuming changes goal status; send a prompt to continue the session.</text>
            </box>
          </Card>
          {props.error ? <text fg={props.api.theme.current.error}>{props.error}</text> : null}
          {props.goal.status !== "complete" ? (
            <box flexDirection="row" paddingTop={1}>
              <KeyChip api={props.api} label="e edit limits" emphasis="primary" />
            </box>
          ) : null}
        </box>
      )}
    </box>
  )
}
