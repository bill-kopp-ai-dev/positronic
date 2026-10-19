/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"

export function ask(api: TuiPluginApi, title: string, value = ""): Promise<string | undefined> {
  return new Promise((done) =>
    api.ui.dialog.replace(
      () => (
        <api.ui.DialogPrompt
          title={title}
          value={value}
          onConfirm={(text) => {
            done(text.trim())
            api.ui.dialog.clear()
          }}
          onCancel={() => {
            done(undefined)
            api.ui.dialog.clear()
          }}
        />
      ),
      () => done(undefined),
    ),
  )
}
