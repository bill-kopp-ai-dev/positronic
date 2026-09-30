import { expect, test } from "bun:test"
import type { TuiPluginApi, TuiPluginMeta } from "@opencode-ai/plugin/tui"
import plugin from "../../../src/feature-plugins/positronic/routes"
import { mcpSection } from "../../../src/feature-plugins/positronic/mcp/layout"

test("MCP palette aliases navigate to the correct section and preserve return route", async () => {
  const commands: { slashName?: string; run: () => void; namespace?: string }[] = []
  const navigations: { name: string; params?: Record<string, unknown> }[] = []
  const current = { name: "session", params: { sessionID: "ses_123" } }
  let cleared = 0
  const api = {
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
  } as unknown as TuiPluginApi
  await plugin.tui(api, undefined, {} as TuiPluginMeta)
  for (const [slashName, section] of [
    ["mcp", "overview"],
    ["mcp-catalogs", "catalogs"],
    ["mcp-profiles", "profiles"],
    ["mcp-legacy", "legacy"],
  ]) {
    const command = commands.find((item) => item.slashName === slashName)
    expect(command?.namespace).toBe("palette")
    command?.run()
    expect(navigations.at(-1)).toEqual({ name: "mcp", params: { section, sessionID: "ses_123", returnRoute: current } })
  }
  expect(cleared).toBe(4)
  expect(mcpSection(undefined)).toBe("overview")
  expect(mcpSection("servers")).toBe("overview")
})
