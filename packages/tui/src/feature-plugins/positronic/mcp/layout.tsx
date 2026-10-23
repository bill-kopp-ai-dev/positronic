/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { McpManagedLayout } from "./manage"

export function McpLayout(props: { api: TuiPluginApi }) {
  return <McpManagedLayout api={props.api} />
}
