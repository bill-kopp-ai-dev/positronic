import { expect, test } from "bun:test"
import type { TuiPluginMeta } from "@opencode-ai/plugin/tui"
import { stubPluginApi } from "./plugin-api-fixtures"
import plugin from "../../../src/feature-plugins/positronic/routes"

test("MCP is reachable through a single /mcp-navigator palette command", async () => {
  const commands: { name: string; slashName?: string; title: string; run: () => void; namespace?: string }[] = []
  const navigations: { name: string; params?: Record<string, unknown> }[] = []
  const current = { name: "session", params: { sessionID: "ses_123" } }
  let cleared = 0
  await using fixture = stubPluginApi({
    route: {
      current,
      register: () => {},
      navigate: (name: string, params?: Record<string, unknown>) => navigations.push({ name, params }),
    },
    keymap: { registerLayer: (layer: { commands: typeof commands }) => commands.push(...layer.commands) },
    tuiConfig: { keybinds: { gather: () => [] } },
    ui: {
      dialog: {
        clear: () => {
          cleared++
        },
      },
    },
  })
  await plugin.tui(fixture.api, undefined, {} as TuiPluginMeta)

  const mcpCommands = commands.filter((item) => item.name.startsWith("positronic.mcp"))
  expect(mcpCommands).toHaveLength(1)
  expect(mcpCommands[0].name).toBe("positronic.mcp-navigator.open")
  expect(mcpCommands[0].slashName).toBe("mcp-navigator")
  expect(mcpCommands[0].title).toBe("Open MCP Navigator")
  expect(mcpCommands[0].namespace).toBe("palette")

  mcpCommands[0].run()
  expect(navigations.at(-1)).toEqual({
    name: "mcp-navigator",
    params: { sessionID: "ses_123", returnRoute: current },
  })
  expect(cleared).toBe(1)

  // The retired per-section aliases must not resurface in the palette.
  for (const retired of ["mcp", "mcp-catalogs", "mcp-profiles", "mcp-legacy"]) {
    expect(commands.some((item) => item.slashName === retired)).toBe(false)
  }
})
