import { describe, expect, test } from "bun:test"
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

function makeApi(initial: { name: string; params?: Record<string, unknown> }) {
  const routes: RegisteredRoute[] = []
  const commands: unknown[] = []
  const navigations: { name: string; params?: Record<string, unknown> }[] = []
  let cleared = false
  const fixture = stubPluginApi({
    route: {
      current: initial,
      register(value: RegisteredRoute[]) {
        routes.push(...value)
      },
      navigate(name: string, params?: Record<string, unknown>) {
        navigations.push({ name, params })
      },
    },
    keymap: {
      registerLayer(value: { commands: unknown[]; bindings: unknown[] }) {
        commands.push(...value.commands)
      },
    },
    tuiConfig: {
      keybinds: {
        gather(_name: string, commands: readonly string[]) {
          return commands
        },
      },
    },
    ui: { dialog: { clear: () => (cleared = true) } },
  })

  return { ...fixture, routes, commands, navigations, markCleared: () => cleared }
}

describe("positronic routes — goal workshop", () => {
  test("registers the goal-workshop route and no legacy goal slash command", async () => {
    await using env = makeApi({ name: "home" })
    await plugin.tui(env.api, undefined, {} as TuiPluginMeta)

    const names = env.routes.map((r) => r.name)
    expect(names).toContain("goal-workshop")
    expect(names).not.toContain("goal")

    const slashNames = env.commands
      .filter(isRouteCommand)
      .map((c) => c.slashName)
      .filter((value): value is string => typeof value === "string")
    expect(slashNames).toContain("goal-workshop")
    expect(slashNames).not.toContain("goal")
  })

  test("the goal-workshop command exposes name, title and slash", async () => {
    await using env = makeApi({ name: "home" })
    await plugin.tui(env.api, undefined, {} as TuiPluginMeta)

    const command = env.commands.find(
      (value) => isRouteCommand(value) && value.name === "positronic.goal-workshop.open",
    )
    expect(command).toMatchObject({
      name: "positronic.goal-workshop.open",
      title: "Open Goal Workshop",
      slashName: "goal-workshop",
    })
  })

  test("run() preserves returnRoute and sessionID when opening the workshop", async () => {
    await using env = makeApi({
      name: "session",
      params: { sessionID: "ses_abc" },
    })
    await plugin.tui(env.api, undefined, {} as TuiPluginMeta)

    const command = env.commands.find(
      (value) => isRouteCommand(value) && value.name === "positronic.goal-workshop.open",
    )
    if (!isRouteCommand(command)) throw new Error("positronic.goal-workshop.open was not registered")

    command.run()

    expect(env.navigations).toEqual([
      {
        name: "goal-workshop",
        params: { sessionID: "ses_abc", returnRoute: { name: "session", params: { sessionID: "ses_abc" } } },
      },
    ])
    expect(env.markCleared()).toBe(true)
  })
})
