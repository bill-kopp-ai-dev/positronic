import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { openEditor } from "../../../editor"

export function editSchedulePrompt(api: TuiPluginApi, name: string, prompt: string) {
  return openEditor({ renderer: api.renderer, value: prompt, extension: "md", filename: `${name || "schedule"}.md` })
}
