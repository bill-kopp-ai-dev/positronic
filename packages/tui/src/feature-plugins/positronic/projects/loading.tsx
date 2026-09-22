/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"

export type LoadingProps = {
  api: TuiPluginApi
  /**
   * The action being awaited, e.g. `"projects"`, `"journal"`,
   * `"tree"`. The component renders `loading <label>...` so the
   * operator can see *what* the spinner is blocking.
   */
  label: string
}

/**
 * `<Loading>` renders a single muted line that the operator sees while
 * an async resource is being fetched. Use it in the same parent box
 * that would otherwise render the resource. When the resource returns
 * an error, switch to `<Error>` instead — never to empty space, since
 * the operator needs to know what went wrong.
 */
export function Loading(props: LoadingProps) {
  return (
    <box data-testid="loading" flexGrow={1} minHeight={0} alignItems="center" justifyContent="center">
      <text fg={props.api.theme.current.textMuted}>loading {props.label}...</text>
    </box>
  )
}

export type ErrorProps = {
  api: TuiPluginApi
  error: unknown
  /** The action that failed; included in the user-facing message. */
  label: string
  /**
   * Optional retry callback. When present, the component renders a
   * trailing `[r retry]` hint. The keymap (`r`) is wired through the
   * parent's bindings; this component is presentation-only.
   */
  retry?: () => void
}

/**
 * Normalise an unknown thrown value to a single user-facing message.
 * `Error.message` is preferred; non-`Error` values fall through to
 * `String(error)`.
 */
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

/**
 * `<Error>` renders an inline failure block. The default tone is the
 * theme `error` color, the operator sees `unable to load <label>: <msg>`
 * and (when `retry` is provided) a `[r retry]` hint.
 */
export function ErrorView(props: ErrorProps) {
  const message = (): string => errorMessage(props.error)
  return (
    <box data-testid="error-view" flexGrow={1} minHeight={0} flexDirection="column" alignItems="center" justifyContent="center">
      <text fg={props.api.theme.current.error}>
        unable to load {props.label}: {message()}
      </text>
      <text fg={props.api.theme.current.textMuted}>{props.retry ? "[r retry]" : ""}</text>
    </box>
  )
}
