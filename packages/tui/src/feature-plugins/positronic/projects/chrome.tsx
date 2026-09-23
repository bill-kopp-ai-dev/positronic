/** @jsxImportSource @opentui/solid */
import type { RGBA } from "@opentui/core"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { TextAttributes } from "@opentui/core"
import type { JSX } from "solid-js"

/**
 * Shared visual primitives for the Projects Navigator chrome.
 *
 * The goal of this module is to give every surface (browse, tree,
 * detail, tabs, edit, confirm) a consistent look — borders, dividers,
 * tag colors, status badges — so the navigator feels like one TUI and
 * not a pile of disconnected widgets glued together.
 *
 * Conventions
 * ───────────
 *  - Selection is rendered as a 2-char left accent (`┃`) tinted with
 *    the theme's `primary` color, matching the session/permission
 *    sidebars. `backgroundElement` is applied as well so the row
 *    remains readable on noisy terminals.
 *  - Trust badges are colored: `full → success`, `default → textMuted`,
 *    `minimal → error`. Sensitivity uses `error` so files flagged as
 *    sensitive always stand out.
 *  - Status badges (`saved.`, `closing…`, `error`) reuse `success` /
 *    `accent` / `error` so the operator can tell state at a glance.
 *  - Card primitives (`Card`) use the same panel / element layers as
 *    OpenCode: a colored left edge identifies their semantic, while an
 *    element surface makes related data scannable without adding a
 *    box around every line.
 */

// ─────────────────────────────────────────────────────────── Selection

export function SelectionAccent(props: { api: TuiPluginApi; selected: boolean }): JSX.Element {
  return (
    <text
      attributes={TextAttributes.BOLD}
      fg={props.selected ? props.api.theme.current.primary : props.api.theme.current.backgroundPanel}
    >
      {props.selected ? "┃" : " "}
    </text>
  )
}

// ─────────────────────────────────────────────────────────── Trust badges

export type TrustKind = "full" | "default" | "minimal"

function trustColor(theme: TuiPluginApi["theme"]["current"], trust: TrustKind): RGBA {
  if (trust === "full") return theme.success ?? theme.text
  if (trust === "minimal") return theme.error ?? theme.text
  return theme.textMuted
}

export function TrustBadge(props: { api: TuiPluginApi; trust: TrustKind }): JSX.Element {
  return (
    <text attributes={TextAttributes.BOLD} fg={trustColor(props.api.theme.current, props.trust)}>
      [{props.trust}]
    </text>
  )
}

// ─────────────────────────────────────────────────────────── Open marker

export function OpenMarker(props: { api: TuiPluginApi; open: boolean }): JSX.Element {
  return (
    <text
      attributes={TextAttributes.BOLD}
      fg={
        props.open
          ? (props.api.theme.current.accent ?? props.api.theme.current.primary)
          : props.api.theme.current.textMuted
      }
    >
      {props.open ? "●" : "○"}
    </text>
  )
}

// ─────────────────────────────────────────────────────────── Status badges

export type StatusKind = "saved" | "loading" | "error" | "warn" | "info"

function statusColor(theme: TuiPluginApi["theme"]["current"], kind: StatusKind): RGBA {
  if (kind === "saved") return theme.success ?? theme.primary
  if (kind === "loading") return theme.accent ?? theme.primary
  if (kind === "warn") return theme.warning ?? theme.text
  if (kind === "info") return theme.primary
  return theme.error ?? theme.text
}

export function StatusBadge(props: { api: TuiPluginApi; kind: StatusKind; label: string }): JSX.Element {
  return (
    <text attributes={TextAttributes.BOLD} fg={statusColor(props.api.theme.current, props.kind)}>
      {" "}● {props.label}
    </text>
  )
}

// ─────────────────────────────────────────────────────────── Card

export type CardTone = "info" | "warn" | "danger" | "muted"

function cardColor(theme: TuiPluginApi["theme"]["current"], tone: CardTone): RGBA {
  if (tone === "warn") return theme.warning ?? theme.text
  if (tone === "danger") return theme.error ?? theme.text
  if (tone === "muted") return theme.borderSubtle ?? theme.textMuted
  return theme.primary
}

export function Card(props: {
  api: TuiPluginApi
  tone?: CardTone
  title?: string
  children: JSX.Element
}): JSX.Element {
  return (
    <box
      data-testid="card"
      flexDirection="column"
      border={["left"]}
      borderColor={cardColor(props.api.theme.current, props.tone ?? "info")}
      paddingLeft={2}
      paddingRight={2}
      paddingTop={1}
      paddingBottom={1}
      marginBottom={1}
      backgroundColor={props.api.theme.current.backgroundElement}
    >
      {props.title ? (
        <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.text}>
          {props.title.toUpperCase()}
        </text>
      ) : null}
      {props.children}
    </box>
  )
}

// ─────────────────────────────────────────────────────────── Section header

export function SectionHeader(props: { api: TuiPluginApi; label: string; count?: number }): JSX.Element {
  return (
    <box
      width="100%"
      flexDirection="row"
      paddingLeft={1}
      paddingRight={1}
      border={["bottom"]}
      borderColor={props.api.theme.current.borderSubtle ?? props.api.theme.current.textMuted}
    >
      <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>
        ▼ {props.label}
        {props.count !== undefined ? ` (${props.count})` : ""}
      </text>
    </box>
  )
}

// ─────────────────────────────────────────────────────────── Hairline divider

export function Divider(props: { api: TuiPluginApi; width?: number }): JSX.Element {
  return (
    <text fg={props.api.theme.current.borderSubtle ?? props.api.theme.current.textMuted}>
      {"━".repeat(props.width ?? 40)}
    </text>
  )
}

// ─────────────────────────────────────────────────────────── Key chip

export function KeyChip(props: { api: TuiPluginApi; label: string; emphasis?: "muted" | "primary" }): JSX.Element {
  return (
    <text
      attributes={TextAttributes.BOLD}
      fg={
        props.emphasis === "primary"
          ? props.api.theme.current.primary
          : props.api.theme.current.textMuted
      }
    >
      [{props.label}]
    </text>
  )
}
