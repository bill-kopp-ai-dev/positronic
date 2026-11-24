/** @jsxImportSource @opentui/solid */
import { afterEach, expect, test } from "bun:test"
import type { TuiHostSlotMap, TuiPluginApi, TuiSlotContext, TuiSlotPlugin } from "@opencode-ai/plugin/tui"
import { createSlot, createSolidSlotRegistry, testRender, useRenderer } from "@opentui/solid"
import { RGBA } from "@opentui/core"
import { createSignal, onCleanup, Show } from "solid-js"
import { createDefaultOpenTuiKeymap } from "@opentui/keymap/opentui"
import { OpencodeKeymapProvider } from "../../../src/keymap"
import { TuiPathsProvider } from "../../../src/context/runtime"
import { SyncContext } from "../../../src/context/sync"
import { partialSync } from "../../fixture/sync-mock"
import {
  HomeSessionDestinationProvider,
  useHomeSessionDestination,
  type HomeSessionDestination,
} from "../../../src/routes/home/session-destination"
import HomeFooter from "../../../src/feature-plugins/home/footer"
import SidebarFooter from "../../../src/feature-plugins/sidebar/footer"
import { projectIndicatorSlots } from "../../../src/feature-plugins/positronic/project-indicator"
import { createProjectIndicator } from "../../../src/feature-plugins/positronic/project-indicator/store"
import { ProjectsLayout } from "../../../src/feature-plugins/positronic/projects/layout"
import { createPlacementClient } from "../../../src/placement"
import { api, makeSummary } from "./__fixtures__"

const cleanup: (() => void)[] = []
afterEach(() => cleanup.splice(0).forEach((dispose) => dispose()))
const version = "0.1.0-native.abcdef123456.dirty.abcdef123456"
const project = makeSummary({
  displayName: "cevap-unesp",
  open: true,
  projectRoot: "/home/bill/Projects/cevap-unesp",
  stats: { fileCount: 1, dirCount: 1, sensitiveCount: 0, treeTruncated: false, branch: "main" },
})

async function settle(app: Awaited<ReturnType<typeof testRender>>) {
  await Bun.sleep(0)
  await app.renderOnce()
  await app.renderOnce()
}

async function setup(
  options: {
    screen?: "home" | "chat"
    width?: number
    projects?: unknown[]
    status?: number
    pending?: boolean
    onboarding?: boolean
    destination?: HomeSessionDestination
    mcp?: { name: string; status: "connected" | "failed" }[]
    light?: boolean
  } = {},
) {
  const response = { projects: options.projects ?? [project], status: options.status ?? 200, pending: options.pending }
  const commands: string[] = []
  const lifecycle = new AbortController()
  const disposers: (() => void | Promise<void>)[] = []
  const control = { refresh: () => {}, deactivate: () => {}, calls: 0 }
  const [dismissed, setDismissed] = createSignal(false)
  const meta = {
    id: "native",
    source: "internal" as const,
    spec: "native",
    target: "native",
    first_time: 0,
    last_time: 0,
    time_changed: 0,
    load_count: 1,
    fingerprint: "",
    state: "first" as const,
  }

  function Harness() {
    const renderer = useRenderer()
    const theme = options.light
      ? {
          ...api.theme,
          current: {
            ...api.theme.current,
            text: RGBA.fromHex("#111111"),
            textMuted: RGBA.fromHex("#555555"),
            primary: RGBA.fromHex("#0000aa"),
          },
        }
      : api.theme
    const registry = createSolidSlotRegistry<TuiHostSlotMap, TuiSlotContext>(renderer, { theme })
    const Slot = createSlot(registry)
    const native = (plugin: TuiSlotPlugin, id: string) => registry.register({ ...plugin, id })
    const local = {
      theme,
      renderer,
      app: { version },
      state: {
        path: { directory: "/home/bill/.positronic" },
        vcs: { branch: "session-branch" },
        mcp: () => options.mcp ?? [{ name: "fixture", status: "connected" }],
        provider: options.onboarding ? [] : [{ id: "paid", models: {} }],
        session: { get: () => ({ directory: "/home/bill/.positronic" }) },
      },
      kv: { get: () => dismissed(), set: (_key: string, value: boolean) => setDismissed(value) },
      keymap: {
        dispatchCommand: (command: string) => {
          commands.push(command)
        },
      },
      route: { current: options.screen === "chat" ? { name: "session", params: { sessionID: "ses_wireframe" } } : { name: "home" } },
      lifecycle: {
        signal: lifecycle.signal,
        onDispose(fn: () => void | Promise<void>) {
          disposers.push(fn)
          return () => {}
        },
      },
      request: async (path: string) => {
        control.calls++
        if (response.pending) return new Promise<Response>(() => {})
        if (path.endsWith("/opened")) return Response.json({ projects: response.projects }, { status: response.status })
        if (path.endsWith("/sessions/ses_wireframe/project")) {
          const selected = response.projects[0] as typeof project | undefined
          return Response.json(selected
            ? { selection: "project", projectKey: selected.projectKey, revision: 1, projectID: "fixture", directory: selected.projectRoot, availability: "available" }
            : { selection: "global", revision: 1, projectID: "global", directory: "/home/bill/.positronic", availability: "available" }, { status: response.status })
        }
        if (path.endsWith("/projects")) return Response.json({ items: response.projects.map((summary) => ({ summary })) })
        return new Response(null, { status: 404 })
      },
      slots: {
        register(plugin: TuiSlotPlugin) {
          native(plugin, "native-" + Math.random())
          return "native"
        },
      },
    } as unknown as TuiPluginApi
    void HomeFooter.tui(local, undefined, meta)
    void SidebarFooter.tui(local, undefined, meta)
    registry.register({ id: "context", order: 100, slots: { sidebar_content: () => <text>Context</text> } })
    // Mimic the host's scope ownership while exercising the real slot registry.
    local.slots.register = (plugin: TuiSlotPlugin) => {
      const remove = native(plugin, "indicator")
      control.deactivate = () => {
        lifecycle.abort()
        remove()
        disposers.forEach((fn) => void fn())
      }
      return "indicator"
    }
    const indicator = createProjectIndicator({ request: local.request, placement: createPlacementClient(local), signal: lifecycle.signal, route: () => local.route.current.name, sessionID: () => options.screen === "chat" ? "ses_wireframe" : undefined })
    control.refresh = indicator.refresh
    const removeIndicator = registry.register(projectIndicatorSlots(local, indicator.state))
    control.deactivate = () => { lifecycle.abort(); removeIndicator(); disposers.forEach((fn) => void fn()) }
    onCleanup(() => control.deactivate())
    function Home() {
      const selected = useHomeSessionDestination()
      if (options.destination) selected?.setDestination(options.destination)
      return <Slot name="home_footer" mode="single_winner" />
    }
    return (
      <TuiPathsProvider value={{ home: "/home/bill", cwd: "/work", state: "/tmp/indicator", worktree: "/work" }}>
        <Show
          when={options.screen === "chat"}
          fallback={
            <SyncContext.Provider value={partialSync(local.state.path)}>
              <HomeSessionDestinationProvider>
                <Home />
              </HomeSessionDestinationProvider>
            </SyncContext.Provider>
          }
        >
          <box width={42} paddingLeft={2} paddingRight={2}>
            <text>Session title</text>
            <box paddingRight={1}>
              <Slot name="sidebar_content" session_id="session" />
            </box>
            <Slot name="sidebar_footer" mode="single_winner" session_id="session" />
          </box>
        </Show>
      </TuiPathsProvider>
    )
  }

  const app = await testRender(() => <Harness />, {
    width: options.width ?? 160,
    height: options.width === 60 ? 20 : 45,
  })
  cleanup.push(() => app.renderer.destroy())
  await settle(app)
  return { app, control, response, commands, frame: () => app.captureCharFrame() }
}

test("Home shows the selected destination and full build", async () => {
  const view = await setup({ destination: { type: "directory", directory: project.projectRoot, subdirectory: false, projectKey: project.projectKey, displayName: project.displayName } })
  expect(view.frame()).toContain("● cevap-unesp")
  expect(view.frame()).toContain("~/Projects/cevap-unesp")
  expect(view.frame()).not.toContain(".positronic")
  expect(view.frame()).toContain("1 MCP /status")
  expect(view.frame()).toContain("<positronic>_")
  expect(view.frame()).toContain(version)
  expect(view.control.calls).toBe(1)
  view.control.deactivate()
  await settle(view.app)
  expect(view.frame()).not.toContain("● cevap-unesp")
  expect(view.frame()).toContain("~/Projects/cevap-unesp")
})

test("Chat real slots precede Context, shorten version and restore native footer on deactivation", async () => {
  const view = await setup({ screen: "chat" })
  const frame = view.frame()
  expect(frame.indexOf("Project")).toBeLessThan(frame.indexOf("Context"))
  expect(frame.indexOf("Session title")).toBeLessThan(frame.indexOf("Project"))
  expect(frame).toContain("~/Projects/cevap-unesp:main")
  expect(frame).not.toContain(".positronic")
  expect(frame).toContain("• <positronic>_ 0.1.0")
  expect(frame).not.toContain("OpenCode")
  expect(frame).not.toContain("-native")
  expect(view.control.calls).toBe(2)
  view.control.deactivate()
  await settle(view.app)
  expect(view.frame()).toContain("OpenCode")
  expect(view.frame()).toContain("~/.positronic:session-branch")
})

test("Home absence preserves selected destination and clickable Navigator command", async () => {
  const view = await setup({
    projects: [],
    destination: { type: "directory", directory: "/other/destination", subdirectory: false },
  })
  expect(view.frame()).toContain("○ directory destination")
  expect(view.frame()).toContain("/other/destination")
  expect(view.frame()).not.toContain("session-branch")
  const lines = view.frame().split("\n")
  const row = lines.findIndex((line) => line.includes("/projects-navigator"))
  expect(row).toBeGreaterThanOrEqual(0)
  await view.app.mockMouse.click(lines[row]!.indexOf("/projects-navigator") + 1, row)
  expect(view.commands).toEqual(["positronic.projects-navigator.open"])
})

test("Home new-session destination has no invented path, empty MCP has no block", async () => {
  const view = await setup({ projects: [], destination: { type: "new" }, mcp: [] })
  expect(view.frame()).toContain("new session destination")
  expect(view.frame()).not.toContain(".positronic")
  expect(view.frame()).not.toContain("/status")
  expect(view.frame()).toContain(version)
})

test.each([{ pending: true }, { status: 503 }])(
  "Home retains identity and failed MCP during loading/failure %j",
  async (options) => {
    const view = await setup({ ...options, mcp: [{ name: "failed", status: "failed" }] })
    expect(view.frame()).toContain("no explicit Home destination")
    expect(view.frame()).toContain("0 MCP /status")
    expect(view.frame()).toContain(version)
    expect(view.frame()).toContain("<positronic>_")
  },
)

test("Chat confirmed absence preserves session path/branch and onboarding can be dismissed", async () => {
  const view = await setup({ screen: "chat", projects: [], onboarding: true })
  expect(view.frame()).toContain("~/.positronic:session-branch")
  expect(view.frame()).not.toContain("Project")
  expect(view.frame()).toContain("Getting started")
  expect(view.frame()).toContain("Connect provider")
  const lines = view.frame().split("\n")
  const row = lines.findIndex((line) => line.includes("✕"))
  await view.app.mockMouse.click(lines[row]!.indexOf("✕"), row)
  await settle(view.app)
  expect(view.frame()).not.toContain("Getting started")
  expect(view.frame()).toContain("• <positronic>_ 0.1.0")
})

test("Chat failed initial read remains unavailable and stale selection recovers", async () => {
  const view = await setup({ screen: "chat", status: 503 })
  expect(view.frame()).toContain("Project unavailable")
  expect(view.frame()).toContain("~/.positronic:session-branch")
  expect(view.frame()).not.toContain("no explicit Home destination")
  view.response.status = 200
  view.control.refresh()
  await settle(view.app)
  expect(view.frame()).toContain("● cevap-unesp")
  expect(view.frame()).not.toContain("unavailable")
  view.response.status = 503
  view.control.refresh()
  await settle(view.app)
  expect(view.frame()).toContain("● cevap-unesp")
  expect(view.frame()).toContain("Project unavailable · stale")
})

test.each([false, true])(
  "60×20 Home clips wide Unicode and controls while keeping complete version (light=%s)",
  async (light) => {
    const view = await setup({
      width: 60,
      light,
      destination: { type: "directory", directory: "/home/bill/Projects/" + "界".repeat(60), subdirectory: false, projectKey: "wide" },
      projects: [
        {
          ...project,
          displayName: "\x1b[31m界á👨‍👩‍👧‍👦".repeat(30) + "\n\x00",
          projectRoot: "/home/bill/Projects/" + "界".repeat(60),
        },
      ],
    })
    expect(view.frame()).toContain("…")
    expect(view.frame()).not.toContain("\x1b")
    expect(view.frame()).toContain("<positronic>_")
    expect(view.frame().replaceAll(/\s/g, "")).toContain(version)
    expect(view.frame()).toContain("1 MCP /status")
  },
)

test("42-column sidebar clips within content/footer budgets", async () => {
  const view = await setup({
    screen: "chat",
    width: 60,
    projects: [
      {
        ...project,
        displayName: "界".repeat(50),
        projectRoot: "/home/bill/Projects/" + "wide".repeat(40),
      },
    ],
  })
  const lines = view
    .frame()
    .split("\n")
    .map((line) => line.trimEnd())
  expect(view.frame()).toContain("…")
  expect(view.frame()).toContain("• <positronic>_ 0.1.0")
  lines.forEach((line) => expect(Bun.stringWidth(line)).toBeLessThanOrEqual(40))
  const names = lines.filter((line) => line.includes("界"))
  expect(names).toHaveLength(2)
  expect(Bun.stringWidth(names[0]!.trim())).toBeLessThanOrEqual(37)
  expect(Bun.stringWidth(names[1]!.trim())).toBeLessThanOrEqual(38)
})

test("Navigator in a session fails closed without changing global project state", async () => {
  const calls: { path: string; method: string }[] = []
  const summary = makeSummary({ ...project, open: false })
  function Harness() {
    const renderer = useRenderer()
    const keymap = createDefaultOpenTuiKeymap(renderer)
    const local = {
      ...api,
      renderer,
      route: { current: { name: "projects", params: { sessionID: "ses_alpha" } }, navigate() {} },
      request: async (path: string, init?: RequestInit) => {
        calls.push({ path, method: init?.method ?? "GET" })
        if (path.includes("/sessions/")) return new Response(null, { status: 403 })
        if (path.endsWith("/projects")) return Response.json({ items: [{ summary, projectRoot: summary.projectRoot }] })
        if (path.includes("/tree?")) return Response.json({ nodes: [], truncated: false, projectRoot: summary.projectRoot, depth: 3 })
        if (path.includes("/journal/")) return Response.json({ entries: [], header: { displayName: summary.displayName } })
        return Response.json({ path: ".", content: "{}", size: 2, mtime: 0 })
      },
    } as unknown as TuiPluginApi
    return <OpencodeKeymapProvider keymap={keymap}><ProjectsLayout api={local} /></OpencodeKeymapProvider>
  }
  const app = await testRender(() => <Harness />, { width: 140, height: 45 })
  cleanup.push(() => app.renderer.destroy())
  await settle(app)
  app.mockInput.pressEnter()
  await settle(app)
  expect(calls.filter((call) => call.path.includes("/sessions/"))).toEqual([
    { path: "/experimental/positronic/sessions/ses_alpha/project", method: "GET" },
    { path: "/experimental/positronic/sessions/ses_alpha/project", method: "GET" },
  ])
  expect(calls.filter((call) => call.method !== "GET")).toEqual([])
})

test("Navigator uses its internal placement capability instead of plugin requests", async () => {
  const requests: string[] = []
  const operations: string[] = []
  const summary = makeSummary({ ...project, open: false })
  const placement = createPlacementClient({
    request: async (_path, init) => {
      operations.push(init?.method ?? "GET")
      if (!init?.method) return Response.json({ revision: 1, selection: "global" })
      return Response.json({ state: { selection: "project", projectKey: summary.projectKey, availability: "available" } })
    },
  })
  function Harness() {
    const renderer = useRenderer()
    const keymap = createDefaultOpenTuiKeymap(renderer)
    const local = {
      ...api,
      renderer,
      route: { current: { name: "projects", params: { sessionID: "ses_alpha" } }, navigate() {} },
      request: async (path: string) => {
        requests.push(path)
        if (path.endsWith("/projects")) return Response.json({ items: [{ summary, projectRoot: summary.projectRoot }] })
        if (path.includes("/tree?")) return Response.json({ nodes: [], truncated: false, projectRoot: summary.projectRoot, depth: 3 })
        if (path.includes("/journal/")) return Response.json({ entries: [], header: { displayName: summary.displayName } })
        return Response.json({ path: ".", content: "{}", size: 2, mtime: 0 })
      },
    } as unknown as TuiPluginApi
    return <OpencodeKeymapProvider keymap={keymap}><ProjectsLayout api={local} placement={placement} /></OpencodeKeymapProvider>
  }
  const app = await testRender(() => <Harness />, { width: 140, height: 45 })
  cleanup.push(() => app.renderer.destroy())
  await settle(app)
  app.mockInput.pressEnter()
  await settle(app)
  expect(operations).toEqual(["GET", "GET", "POST"])
  expect(requests.filter((path) => path.includes("/sessions/"))).toEqual([])
})
