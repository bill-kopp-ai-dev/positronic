/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
export function prompt(
  api: TuiPluginApi,
  title: string,
  value = "",
  description?: string,
): Promise<string | undefined> {
  return new Promise((resolve) =>
    api.ui.dialog.replace(
      () => (
        <api.ui.DialogPrompt
          title={title}
          value={value}
          description={description ? () => <text>{description}</text> : undefined}
          onConfirm={(value) => {
            resolve(value)
            api.ui.dialog.clear()
          }}
          onCancel={() => {
            resolve(undefined)
            api.ui.dialog.clear()
          }}
        />
      ),
      () => resolve(undefined),
    ),
  )
}
export function confirm(api: TuiPluginApi, title: string, message: string): Promise<boolean> {
  return new Promise((resolve) =>
    api.ui.dialog.replace(
      () => (
        <api.ui.DialogConfirm
          title={title}
          message={message}
          onConfirm={() => {
            resolve(true)
            api.ui.dialog.clear()
          }}
          onCancel={() => {
            resolve(false)
            api.ui.dialog.clear()
          }}
        />
      ),
      () => resolve(false),
    ),
  )
}
