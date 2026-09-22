/** @jsxImportSource @opentui/solid */
import type { TuiPlugin, TuiPluginApi, TuiRouteCurrent } from "@opencode-ai/plugin/tui"
import { TextAttributes } from "@opentui/core"
import { createResource, For, type JSX, Match, Show, Switch } from "solid-js"
import { useBindings } from "../../keymap"
import type { BuiltinTuiPlugin } from "../builtins"

type Project = {
  name: string
  displayName: string
  projectKey: string
  projectRoot: string
  trust: string
  open: boolean
  description?: string
}

type ProjectsResponse = { items: { projectRoot: string; summary?: Project; issue?: string }[] }
type JournalResponse = {
  header: { displayName: string }
  entries: { timestamp: number; author: string; preview: string }[]
}
type GoalResponse = {
  goal?: {
    objective: string
    status: string
    progress: { turns: number; tokens: number; noProgressTurns: number }
    reason?: string
  }
}
type ScheduleResponse = {
  schedules: {
    schedule: { name: string; enabled: boolean; kind: string; trigger: string; prompt: string }
    nextRunAt?: number
  }[]
}
type McpResponse = {
  manifests: { id: string; displayName: string; scope: string; capabilities?: string[] }[]
  containers: { id: string; manifestID: string; status: string }[]
}
type WorkshopResponse = {
  proposals: {
    id: string
    agentID: string
    name: string
    scope: string
    scopeLabel: "Global Skill" | "Local Skill"
    status: string
    createdAt: string
  }[]
}
type AgentResponse = {
  identity: { soul?: string; user?: string }
  tokens: { id: string; label?: string; createdAt: string; revokedAt?: string }[]
}

const ROUTES = ["projects", "journal", "goal", "schedule", "mcp", "skill-workshop", "workshop", "agent"] as const

async function request<T>(api: TuiPluginApi, path: string): Promise<T> {
  const response = await api.request(path)
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`)
  return (await response.json()) as T
}

function returnRoute(api: TuiPluginApi) {
  const value: Record<string, unknown> | undefined =
    "params" in api.route.current ? api.route.current.params : undefined
  return isRoute(value?.returnRoute) ? value.returnRoute : undefined
}

function isRoute(value: unknown): value is TuiRouteCurrent {
  return typeof value === "object" && value !== null && "name" in value && typeof value.name === "string"
}

function sessionID(api: TuiPluginApi) {
  const value: Record<string, unknown> | undefined =
    "params" in api.route.current ? api.route.current.params : undefined
  return typeof value?.sessionID === "string" ? value.sessionID : undefined
}

function Frame(props: { api: TuiPluginApi; title: string; children: JSX.Element }) {
  useBindings(() => ({
    commands: [
      {
        name: "positronic.close",
        title: "Close Positronic route",
        category: "Positronic",
        run() {
          const route = returnRoute(props.api)
          props.api.route.navigate(route?.name ?? "home", route && "params" in route ? route.params : undefined)
        },
      },
    ],
    bindings: [{ key: "q,escape", cmd: "positronic.close", desc: "Close Positronic route" }],
  }))

  return (
    <box flexDirection="column" width="100%" height="100%" paddingLeft={1} paddingRight={1}>
      <box flexShrink={0} justifyContent="space-between">
        <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.text}>
          {props.title}
        </text>
        <text fg={props.api.theme.current.textMuted}>q close</text>
      </box>
      <box flexGrow={1} minHeight={0} flexDirection="column">
        {props.children}
      </box>
    </box>
  )
}

function Loading(props: { error?: unknown }) {
  return (
    <text fg={props.error ? "red" : undefined}>
      {props.error ? `Unable to load: ${String(props.error)}` : "Loading..."}
    </text>
  )
}

function ProjectsView(props: { api: TuiPluginApi }) {
  const [data] = createResource(() => request<ProjectsResponse>(props.api, "/experimental/positronic/projects"))
  return (
    <Frame api={props.api} title="Projects">
      <Show when={data()} fallback={<Loading error={data.error} />}>
        <For each={data()!.items}>
          {(item) => (
            <text>
              {item.summary
                ? `${item.summary.open ? "* " : "  "}${item.summary.displayName} [${item.summary.trust}]\n   ${item.summary.projectRoot}`
                : `! ${item.projectRoot}: ${item.issue}`}
            </text>
          )}
        </For>
      </Show>
    </Frame>
  )
}

function JournalView(props: { api: TuiPluginApi }) {
  const [data] = createResource(async () => {
    const projects = await request<ProjectsResponse>(props.api, "/experimental/positronic/projects")
    const project =
      projects.items.find((item) => item.summary?.open)?.summary ?? projects.items.find((item) => item.summary)?.summary
    if (!project) return undefined
    return request<JournalResponse>(
      props.api,
      `/experimental/positronic/journal/${encodeURIComponent(project.projectKey)}`,
    )
  })
  return (
    <Frame api={props.api} title="Journal">
      <Show when={!data.loading && !data.error} fallback={<Loading error={data.error} />}>
        <Show
          when={data()}
          fallback={<text fg={props.api.theme.current.textMuted}>No Positronic project is available.</text>}
        >
          <For each={data()!.entries}>
            {(entry) => (
              <text>
                {new Date(entry.timestamp).toLocaleString()} {entry.author}: {entry.preview}
              </text>
            )}
          </For>
        </Show>
      </Show>
    </Frame>
  )
}

function GoalView(props: { api: TuiPluginApi }) {
  const id = sessionID(props.api)
  const [data] = createResource(() =>
    id ? request<GoalResponse>(props.api, `/experimental/positronic/goal/${encodeURIComponent(id)}`) : undefined,
  )
  return (
    <Frame api={props.api} title="Goal">
      <Show
        when={id}
        fallback={
          <text fg={props.api.theme.current.textMuted}>Open this route from a session to inspect its goal.</text>
        }
      >
        <Show when={data()} fallback={<Loading error={data.error} />}>
          <Show
            when={data()!.goal}
            fallback={<text fg={props.api.theme.current.textMuted}>No goal for this session.</text>}
          >
            {(goal) => (
              <>
                <text>
                  {goal().status}: {goal().objective}
                </text>
                <text>
                  Turns {goal().progress.turns} | Tokens {goal().progress.tokens} | No progress{" "}
                  {goal().progress.noProgressTurns}
                </text>
                <Show when={goal().reason}>
                  <text>{goal().reason}</text>
                </Show>
              </>
            )}
          </Show>
        </Show>
      </Show>
    </Frame>
  )
}

function ScheduleView(props: { api: TuiPluginApi }) {
  const [data] = createResource(() => request<ScheduleResponse>(props.api, "/experimental/positronic/schedule"))
  return (
    <Frame api={props.api} title="Schedule">
      <Show when={data()} fallback={<Loading error={data.error} />}>
        <For each={data()!.schedules}>
          {(item) => (
            <text>
              {item.schedule.enabled ? "on " : "off"} {item.schedule.name} [{item.schedule.kind}/{item.schedule.trigger}
              ] {item.nextRunAt ? new Date(item.nextRunAt).toLocaleString() : "no next run"}
            </text>
          )}
        </For>
      </Show>
    </Frame>
  )
}

function McpView(props: { api: TuiPluginApi }) {
  const [data] = createResource(() => request<McpResponse>(props.api, "/experimental/positronic/mcp"))
  return (
    <Frame api={props.api} title="MCP Docker">
      <Show when={data()} fallback={<Loading error={data.error} />}>
        <For each={data()!.manifests}>
          {(item) => (
            <text>
              {item.displayName} ({item.id}) [{item.scope}] {item.capabilities?.join(", ")}
            </text>
          )}
        </For>
        <Show when={data()!.containers.length > 0}>
          <text attributes={TextAttributes.BOLD}>Containers</text>
          <For each={data()!.containers}>
            {(item) => (
              <text>
                {item.manifestID}: {item.status} ({item.id})
              </text>
            )}
          </For>
        </Show>
      </Show>
    </Frame>
  )
}

function WorkshopView(props: { api: TuiPluginApi; deprecated?: boolean }) {
  const [data] = createResource(() => request<WorkshopResponse>(props.api, "/experimental/positronic/workshop"))
  return (
    <Frame api={props.api} title={props.deprecated ? "Skill Workshop — use /skill-workshop" : "Skill Workshop"}>
      <Show when={data()} fallback={<Loading error={data.error} />}>
        <For each={data()!.proposals}>
          {(item) => (
            <text>
              {item.status} {item.name} by {item.agentID} [{item.scopeLabel}]
            </text>
          )}
        </For>
      </Show>
    </Frame>
  )
}

function AgentView(props: { api: TuiPluginApi }) {
  const [data] = createResource(async () => ({
    identity: await request<AgentResponse["identity"]>(props.api, "/experimental/positronic/agent/identity"),
    tokens: (await request<{ tokens: AgentResponse["tokens"] }>(props.api, "/experimental/positronic/agent/tokens"))
      .tokens,
  }))
  return (
    <Frame api={props.api} title="Global Agent">
      <Show when={data()} fallback={<Loading error={data.error} />}>
        <text attributes={TextAttributes.BOLD}>SOUL</text>
        <text>{data()!.identity.soul ?? "not configured"}</text>
        <Show when={data()!.identity.user}>
          <text attributes={TextAttributes.BOLD}>USER</text>
          <text>{data()!.identity.user}</text>
        </Show>
        <text attributes={TextAttributes.BOLD}>Remote tokens</text>
        <For each={data()!.tokens}>
          {(token) => (
            <text>
              {token.label ?? "unlabeled"} ({token.id}) {token.revokedAt ? "revoked" : "active"}
            </text>
          )}
        </For>
      </Show>
    </Frame>
  )
}

function RouteView(props: { api: TuiPluginApi; route: (typeof ROUTES)[number] }) {
  return (
    <Switch>
      <Match when={props.route === "projects"}>
        <ProjectsView api={props.api} />
      </Match>
      <Match when={props.route === "journal"}>
        <JournalView api={props.api} />
      </Match>
      <Match when={props.route === "goal"}>
        <GoalView api={props.api} />
      </Match>
      <Match when={props.route === "schedule"}>
        <ScheduleView api={props.api} />
      </Match>
      <Match when={props.route === "mcp"}>
        <McpView api={props.api} />
      </Match>
      <Match when={props.route === "skill-workshop"}>
        <WorkshopView api={props.api} />
      </Match>
      <Match when={props.route === "workshop"}>
        <WorkshopView api={props.api} deprecated />
      </Match>
      <Match when={props.route === "agent"}>
        <AgentView api={props.api} />
      </Match>
    </Switch>
  )
}

const tui: TuiPlugin = async (api) => {
  api.route.register(ROUTES.map((route) => ({ name: route, render: () => <RouteView api={api} route={route} /> })))
  api.keymap.registerLayer({
    commands: [
      ...ROUTES.map((route) => ({
        name: route === "projects" ? "positronic.projects-navigator.open" : `positronic.${route}.open`,
        title: route === "projects" ? "Open Projects Navigator" : `Open ${route}`,
        slashName: route === "projects" ? "projects-navigator" : route,
        category: "Positronic",
        namespace: "palette" as const,
        run() {
          const current = api.route.current
          api.route.navigate(route, { sessionID: sessionID(api), returnRoute: current })
          api.ui.dialog.clear()
        },
      })),
      {
        name: "positronic.memory.open",
        title: "Open Memory Explorer",
        category: "Positronic",
        namespace: "palette",
        run() {
          const current = api.route.current
          api.route.navigate("memory", { scope: "project", sessionID: sessionID(api), returnRoute: current })
          api.ui.dialog.clear()
        },
      },
    ],
    bindings: api.tuiConfig.keybinds.gather("positronic.routes", [
      "positronic.projects-navigator.open",
      "positronic.journal.open",
      "positronic.goal.open",
      "positronic.schedule.open",
      "positronic.mcp.open",
      "positronic.skill-workshop.open",
      "positronic.memory.open",
      "positronic.agent.open",
    ]),
  })
}

const plugin: BuiltinTuiPlugin = { id: "internal:positronic-routes", tui }

export default plugin
