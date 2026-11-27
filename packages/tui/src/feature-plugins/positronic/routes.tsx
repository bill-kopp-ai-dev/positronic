/** @jsxImportSource @opentui/solid */
import type { TuiPlugin, TuiPluginApi } from "@opencode-ai/plugin/tui"
import { Match, Switch } from "solid-js"
import type { BuiltinTuiPlugin } from "../builtins"
import { AgentHarnessLayout } from "./agent-harness/layout"
import { AgentStatsLayout } from "./agent-stats/layout"
import { SkillsLayout } from "./skills/layout"
import { ActivityPanelLayout } from "./activity/layout"
import { ActivityFooterEntry } from "./activity/footer"
import { GoalWorkshopLayout } from "./goals/layout"
import { McpLayout } from "./mcp/layout"
import { HeartbeatLayout } from "./heartbeat/layout"
import { ScheduleWorkshopLayout } from "./schedules/layout"
import { JournalWorkspace } from "./journal/workspace"

const ROUTES = [
  "journal-navigator",
  "goal-workshop",
  "schedule-workshop",
  "activity-panel",
  "heartbeat-monitor",
  "mcp-navigator",
  "skill-workshop",
  "agent",
  "agent-stats",
] as const

function titleCase(name: string): string {
  return name
    .split(/[-_]+/)
    .filter((part) => part.length > 0)
    .map((part) => part[0]!.toUpperCase() + part.slice(1))
    .join(" ")
}

const TITLE_OVERRIDES: Record<string, string> = {
  "mcp-navigator": "MCP Navigator",
  agent: "Agent Harness",
}

function routeTitle(route: string): string {
  return TITLE_OVERRIDES[route] ?? titleCase(route)
}

function sessionID(api: TuiPluginApi) {
  const value: Record<string, unknown> | undefined =
    "params" in api.route.current ? api.route.current.params : undefined
  return typeof value?.sessionID === "string" ? value.sessionID : undefined
}

function RouteView(props: { api: TuiPluginApi; route: (typeof ROUTES)[number] }) {
  return (
    <Switch>
      <Match when={props.route === "journal-navigator"}>
        <JournalWorkspace api={props.api} />
      </Match>
      <Match when={props.route === "goal-workshop"}>
        <GoalWorkshopLayout api={props.api} />
      </Match>
      <Match when={props.route === "schedule-workshop"}>
        <ScheduleWorkshopLayout api={props.api} />
      </Match>
      <Match when={props.route === "activity-panel"}>
        <ActivityPanelLayout api={props.api} />
      </Match>
      <Match when={props.route === "heartbeat-monitor"}>
        <HeartbeatLayout api={props.api} />
      </Match>
      <Match when={props.route === "mcp-navigator"}>
        <McpLayout api={props.api} />
      </Match>
      <Match when={props.route === "skill-workshop"}>
        <SkillsLayout api={props.api} />
      </Match>
      <Match when={props.route === "agent"}>
        <AgentHarnessLayout api={props.api} />
      </Match>
      <Match when={props.route === "agent-stats"}>
        <AgentStatsLayout api={props.api} />
      </Match>
    </Switch>
  )
}

const tui: TuiPlugin = async (api) => {
  api.route.register(
    ROUTES.map((route) => ({
      name: route,
      render: () => <RouteView api={api} route={route} />,
    })),
  )
  api.keymap.registerLayer({
    commands: [
      ...ROUTES.map((route) => ({
        name: route === "heartbeat-monitor"
          ? "positronic.heartbeat-monitor.open"
          : route === "journal-navigator" ? "positronic.journal.open" : `positronic.${route}.open`,
        title: `Open ${routeTitle(route)}`,
        slashName: route === "agent" ? "agent-harness" : route,
        ...(route === "journal-navigator" ? { slashAliases: ["journal"] } : {}),
        category: "Positronic",
        namespace: "palette" as const,
        run() {
          const current = api.route.current
          if (route === "agent" && current.name === "agent") {
            api.ui.dialog.clear()
            return
          }
          const params: Record<string, unknown> | undefined = "params" in current ? current.params : undefined
          // Reopening a route that is already on screen keeps the origin it was
          // opened from, so the panel never stacks itself as its own parent.
          const origin =
            current.name === route &&
            typeof params?.returnRoute === "object" &&
            params.returnRoute !== null &&
            "name" in params.returnRoute &&
            typeof params.returnRoute.name === "string"
              ? params.returnRoute
              : current
          api.route.navigate(
            route,
            route === "heartbeat-monitor"
              ? { returnRoute: current }
              : {
                  sessionID: sessionID(api),
                  ...(route === "journal-navigator" && typeof params?.projectKey === "string"
                    ? { projectKey: params.projectKey }
                    : {}),
                  returnRoute: origin,
                },
          )
          api.ui.dialog.clear()
        },
      })),
    ],
    bindings: api.tuiConfig.keybinds.gather("positronic.routes", [
      "positronic.journal.open",
      "positronic.goal-workshop.open",
      "positronic.schedule-workshop.open",
      "positronic.activity-panel.open",
      "positronic.heartbeat-monitor.open",
      "positronic.mcp-navigator.open",
      "positronic.skill-workshop.open",
      "positronic.agent.open",
      "positronic.agent-stats.open",
    ]),
  })
  api.slots.register({
    order: 60,
    slots: {
      session_prompt_right(_ctx, props) {
        return <ActivityFooterEntry api={api} sessionID={props.session_id} />
      },
    },
  })
}

const plugin: BuiltinTuiPlugin = { id: "internal:positronic-routes", tui }

export default plugin
