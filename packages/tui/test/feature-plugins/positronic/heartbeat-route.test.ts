import { expect, test } from "bun:test"
import type { TuiPluginMeta } from "@opencode-ai/plugin/tui"
import { stubPluginApi } from "./plugin-api-fixtures"
import plugin from "../../../src/feature-plugins/positronic/routes"
import { defaultValue } from "../../../src/config/keybind"

test("registers the heartbeat monitor route without claiming the conversational slash", async () => {
  const routes: { name: string; render: () => unknown }[] = []
  const commands: unknown[] = []
  const navigations: { name: string; params?: Record<string, unknown> }[] = []
  await using fixture = stubPluginApi({
    route: {
      current: { name: "session", params: { sessionID: "ses_abc" } },
      register(value: typeof routes) { routes.push(...value) },
      navigate(name: string, params?: Record<string, unknown>) { navigations.push({ name, params }) },
    },
    keymap: { registerLayer(value: { commands: unknown[] }) { commands.push(...value.commands) } },
    tuiConfig: { keybinds: { gather: (_name: string, value: readonly string[]) => value } },
    ui: { dialog: { clear() {} } },
  })

  await plugin.tui(fixture.api, undefined, {} as TuiPluginMeta)
  expect(routes.map((route) => route.name)).toContain("heartbeat-monitor")
  const command = commands.find((item) => typeof item === "object" && item !== null &&
    "name" in item && item.name === "positronic.heartbeat-monitor.open")
  expect(command).toMatchObject({
    name: "positronic.heartbeat-monitor.open",
    slashName: "heartbeat-monitor",
    title: "Open Heartbeat Monitor",
  })
  if (!command || typeof command !== "object" || !("run" in command) || typeof command.run !== "function") {
    throw new Error("heartbeat monitor command was not registered")
  }
  command.run()
  expect(navigations).toEqual([{
    name: "heartbeat-monitor",
    params: { returnRoute: { name: "session", params: { sessionID: "ses_abc" } } },
  }])
  expect(defaultValue("positronic_heartbeat")).toBe("ctrl+shift+h")
})
