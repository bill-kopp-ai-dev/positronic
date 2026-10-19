import { expect, test } from "bun:test"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createNavigationGuards } from "../../../src/context/route"
import plugin from "../../../src/feature-plugins/positronic/routes"

test("navigation guards block before navigation and cleanup restores other routes", () => {
  const guards = createNavigationGuards()
  expect(guards.allows({ type: "home" })).toBe(true)
  const captured: string[] = []
  const remove = guards.add((route) => {
    captured.push(route.type)
    return false
  })
  expect(guards.allows({ type: "session", sessionID: "session" })).toBe(false)
  expect(captured).toEqual(["session"])
  remove()
  remove()
  expect(guards.allows({ type: "plugin", id: "projects" })).toBe(true)
})
test("slash/palette retains agent route identity and original return route on reopen", async () => {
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
  await plugin.tui!(
    {
      route,
      keymap: {
        registerLayer(layer: { commands: typeof commands }) {
          commands.push(...layer.commands)
        },
      },
      tuiConfig: { keybinds: { gather: () => [] } },
      ui: { dialog: { clear() {} } },
    } as unknown as TuiPluginApi,
    undefined,
    {} as Parameters<typeof plugin.tui>[2],
  )
  const command = commands.find((c) => c.name === "positronic.agent.open")!
  expect(command).toMatchObject({ title: "Open Agent Harness", slashName: "agent-harness" })
  command.run()
  expect(route.current).toMatchObject({ name: "agent", params: { returnRoute: { name: "home" } } })
  command.run()
  expect(moves).toHaveLength(1)
  expect(route.current.params?.returnRoute).toEqual({ name: "home" })
})

test("local slash and alias win exact matches while server command arguments remain distinct", async () => {
  const { matchCommandSlash } = await import("../../../src/keymap")
  let opened = 0
  const local = {
    display: "/agent-harness",
    description: "Open Agent Harness",
    onSelect() {
      opened++
    },
  }
  const other = { display: "/journal-navigator", description: "Journal", aliases: ["/journal"], onSelect() {} }
  matchCommandSlash([local, other], " /agent-harness ")?.onSelect?.()
  expect(opened).toBe(1)
  expect(matchCommandSlash([local, other], "/journal")).toBe(other)
  expect(matchCommandSlash([local], "/agent-harness explain")).toBeUndefined()
  expect(matchCommandSlash([local], "/agent-harness\nprivate content")).toBeUndefined()
})
