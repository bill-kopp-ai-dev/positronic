import { expect, test } from "bun:test"
import type { TuiPluginMeta } from "@opencode-ai/plugin/tui"
import { stubPluginApi } from "./plugin-api-fixtures"
import plugin from "../../../src/feature-plugins/positronic/routes"

type RouteCommand = {
  name: string
  title: string
  slashName?: string
  run: () => void
}

type RegisteredRoute = {
  name: string
  render: () => unknown
}

function isRouteCommand(value: unknown): value is RouteCommand {
  return (
    typeof value === "object" &&
    value !== null &&
    "name" in value &&
    typeof value.name === "string" &&
    "title" in value &&
    typeof value.title === "string" &&
    "run" in value &&
    typeof value.run === "function"
  )
}

test("Projects Navigator keeps projects as its internal route", async () => {
  const routes: RegisteredRoute[] = []
  const commands: unknown[] = []
  const navigations: { name: string; params?: Record<string, unknown> }[] = []
  let cleared = false
  await using fixture = stubPluginApi({
    route: {
      current: { name: "home" },
      register(value: RegisteredRoute[]) {
        routes.push(...value)
      },
      navigate(name: string, params?: Record<string, unknown>) {
        navigations.push({ name, params })
      },
    },
    keymap: {
      registerLayer(value: { commands: unknown[] }) {
        commands.push(...value.commands)
      },
    },
    tuiConfig: { keybinds: { gather: () => [] } },
    ui: { dialog: { clear: () => (cleared = true) } },
  })

  await plugin.tui(fixture.api, undefined, {} as TuiPluginMeta)

  expect(routes).toContainEqual({ name: "projects", render: expect.any(Function) })
  const command = commands.find(
    (value) => isRouteCommand(value) && value.name === "positronic.projects-navigator.open",
  )
  expect(command).toMatchObject({
    name: "positronic.projects-navigator.open",
    title: "Open Projects Navigator",
    slashName: "projects-navigator",
  })
  if (!isRouteCommand(command)) throw new Error("Projects Navigator command was not registered")

  command.run()

  expect(navigations).toEqual([{ name: "projects", params: { sessionID: undefined, returnRoute: { name: "home" } } }])
  expect(cleared).toBe(true)
})
