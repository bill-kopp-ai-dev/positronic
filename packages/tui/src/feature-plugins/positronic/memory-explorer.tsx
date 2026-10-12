/** @jsxImportSource @opentui/solid */
import type { TuiPlugin } from "@opencode-ai/plugin/tui"
import type { BuiltinTuiPlugin } from "../builtins"
import { MemoryWorkspace } from "./memory/workspace"
const tui: TuiPlugin = async (api) => {
  api.route.register([
    { name: "memory", render: () => <MemoryWorkspace api={api} /> },
    { name: "dream", render: () => <MemoryWorkspace api={api} initialTab="dream" /> },
  ])
  api.keymap.registerLayer({
    commands: ["memory", "dream"].map((name) => ({
      name: `positronic.${name}.open`,
      title: `Open ${name === "memory" ? "Memory Explorer" : "Dream"}`,
      slashName: name,
      category: "Positronic",
      namespace: "palette" as const,
      run() {
        const current = api.route.current
        api.route.navigate(name, {
          scope: "project",
          sessionID: "params" in current ? current.params?.sessionID : undefined,
          returnRoute: current,
        })
        api.ui.dialog.clear()
      },
    })),
    bindings: api.tuiConfig.keybinds.gather("positronic.memory", ["positronic.memory.open"]),
  })
}
const plugin: BuiltinTuiPlugin = { id: "internal:positronic-memory-explorer", tui }
export default plugin
