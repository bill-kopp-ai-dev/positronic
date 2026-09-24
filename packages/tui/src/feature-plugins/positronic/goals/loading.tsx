/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"

export type LoadingProps = {
  api: TuiPluginApi
  label: string
}

export function Loading(props: LoadingProps) {
  return (
    <box data-testid="goals-loading" flexGrow={1} minHeight={0} alignItems="center" justifyContent="center">
      <text fg={props.api.theme.current.textMuted}>{`loading ${props.label}...`}</text>
    </box>
  )
}

export type ErrorProps = {
  api: TuiPluginApi
  error: unknown
  label: string
  retry?: () => void
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === "string") return error
  if (error === null || error === undefined) return "unknown error"
  try {
    return JSON.stringify(error)
  } catch {
    return String(error)
  }
}

export function ErrorView(props: ErrorProps) {
  const message = (): string => errorMessage(props.error)
  return (
    <box
      data-testid="goals-error-view"
      flexGrow={1}
      minHeight={0}
      flexDirection="column"
      alignItems="center"
      justifyContent="center"
    >
      <text fg={props.api.theme.current.error}>{`unable to load ${props.label}: ${message()}`}</text>
      <text fg={props.api.theme.current.textMuted}>
        {props.retry ? "press esc to close and retry from the route" : ""}
      </text>
    </box>
  )
}
