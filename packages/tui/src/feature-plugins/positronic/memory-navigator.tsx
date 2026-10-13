/** @jsxImportSource @opentui/solid */
import type { TuiPlugin } from "@opencode-ai/plugin/tui"
import type { BuiltinTuiPlugin } from "../builtins"
import { MemoryWorkspace } from "./memory/workspace"
const tui: TuiPlugin = async (api) => {
  api.route.register([{ name: "memory-navigator", render: () => <MemoryWorkspace api={api} /> }])
  api.keymap.registerLayer({
    commands: [
      {
        name: "positronic.memory-navigator.open",
        title: "Open Memory Navigator",
        slashName: "memory-navigator",
        category: "Positronic",
        namespace: "palette",
        run() {
          const current = api.route.current
          const params = "params" in current ? (current.params as Record<string, unknown>) : undefined
          api.route.navigate("memory-navigator", {
            projectKey: typeof params?.projectKey === "string" ? params.projectKey : undefined,
            sessionID: typeof params?.sessionID === "string" ? params.sessionID : undefined,
            returnRoute: current,
          })
          api.ui.dialog.clear()
        },
      },
    ],
    bindings: api.tuiConfig.keybinds.gather("positronic.memory-navigator", ["positronic.memory-navigator.open"]),
  })
}
const plugin: BuiltinTuiPlugin = { id: "internal:positronic-memory-explorer", tui }
export default plugin
