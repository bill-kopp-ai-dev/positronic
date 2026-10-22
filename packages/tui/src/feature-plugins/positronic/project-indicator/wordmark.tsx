import type { TuiPluginApi } from "@opencode-ai/plugin/tui"

export function Wordmark(props: { api: TuiPluginApi }) {
  return (
    <>
      <span style={{ fg: props.api.theme.current.textMuted }}>{"<posit"}</span>
      <span style={{ fg: props.api.theme.current.primary }}>ronic</span>
      <span style={{ fg: props.api.theme.current.textMuted }}>{">"}</span>
      <span style={{ fg: props.api.theme.current.primary }}>_</span>
    </>
  )
}
