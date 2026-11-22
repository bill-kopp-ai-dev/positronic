import { expect, test } from "bun:test"
import { stubPluginApi } from "./plugin-api-fixtures"
import plugin from "../../../src/feature-plugins/positronic/routes"

test("the agent stats route opens from the palette and keeps the origin on reopen", async () => {
  const commands: { name: string; title?: string; slashName?: string; run: () => void }[] = []
  const moves: unknown[] = []
  const route = {
    current: { name: "home" } as { name: string; params?: Record<string, unknown> },
    register() {},
    navigate(name: string, params?: Record<string, unknown>) {
      moves.push({ name, params })
      route.current = { name, params }
    },
  }
  await using fixture = stubPluginApi({
    route,
    keymap: {
      registerLayer(layer: { commands: typeof commands }) {
        commands.push(...layer.commands)
      },
    },
    tuiConfig: { keybinds: { gather: () => [] } },
    ui: { dialog: { clear() {} } },
  })
  await plugin.tui!(fixture.api, undefined, {} as Parameters<typeof plugin.tui>[2])
  const command = commands.find((c) => c.name === "positronic.agent-stats.open")!
  expect(command).toMatchObject({ title: "Open Agent Stats", slashName: "agent-stats", category: "Positronic" })
  command.run()
  expect(route.current).toMatchObject({ name: "agent-stats", params: { returnRoute: { name: "home" } } })
  // Reopening while the panel is on screen keeps the original origin instead of
  // stacking the panel as its own parent.
  command.run()
  expect(route.current.params?.returnRoute).toEqual({ name: "home" })
  expect(moves).toHaveLength(2)
})
