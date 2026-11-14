/** @jsxImportSource @opentui/solid */
import { afterEach, expect, test } from "bun:test"
import type { TuiHostSlotMap, TuiPluginApi, TuiSlotContext, TuiSlotPlugin } from "@opencode-ai/plugin/tui"
import { createSlot, createSolidSlotRegistry, testRender, useRenderer } from "@opentui/solid"
import { createDefaultOpenTuiKeymap } from "@opentui/keymap/opentui"
import { createSignal, Show } from "solid-js"
import { OpencodeKeymapProvider } from "../../../src/keymap"
import { TuiPathsProvider } from "../../../src/context/runtime"
import { SyncContext, useSync } from "../../../src/context/sync"
import { HomeSessionDestinationProvider } from "../../../src/routes/home/session-destination"
import { projectIndicatorSlots } from "../../../src/feature-plugins/positronic/project-indicator"
import { createProjectIndicator } from "../../../src/feature-plugins/positronic/project-indicator/store"
import { ProjectsLayout } from "../../../src/routes/projects-navigator"
import { createPlacementClient } from "../../../src/placement"
import { api, projectSelectionFixture as fixture } from "./__fixtures__"

const cleanup: (() => void)[] = []
afterEach(() => cleanup.splice(0).forEach((dispose) => dispose()))

async function settle(app: Awaited<ReturnType<typeof testRender>>) {
  for (let i = 0; i < 4; i++) {
    await Bun.sleep(0)
    await app.renderOnce()
  }
}

async function navigator(options: { empty?: boolean; failFirst?: boolean; invalid?: boolean; orphan?: boolean; detailFailure?: boolean; many?: boolean } = {}) {
  const state = { requests: 0, navigated: false }
  function Harness() {
    const renderer = useRenderer()
    const keymap = createDefaultOpenTuiKeymap(renderer)
    const local = {
      ...api,
      renderer,
      route: { current: { name: "projects", params: { sessionID: fixture.sessionA } }, navigate() { state.navigated = true } },
      request: async (path: string) => {
        if (path.endsWith("/projects")) {
          state.requests++
          if (options.failFirst && state.requests === 1) return new Response(null, { status: 503, statusText: "unavailable" })
          if (options.invalid) return Response.json({})
          const projects = options.empty ? [] : options.many ? Array.from({ length: 15 }, (_, i) => ({ ...fixture.weather, name: `project-${i}`, projectKey: `key-${i}`, displayName: `Project ${i}`, projectRoot: `/projects/project-${i}` })) : [fixture.operator, fixture.weather, fixture.research]
          return Response.json({ items: [...projects.map((summary) => ({ summary, projectRoot: summary.projectRoot })), ...(options.orphan ? [{ projectRoot: "/projects/broken", issue: "invalid capsule" }] : [])] })
        }
        if (options.detailFailure) return new Response(null, { status: 503, statusText: "details unavailable" })
        if (path.includes("/tree?")) return Response.json({ nodes: [], truncated: false, depth: 3 })
        if (path.includes("/journal/")) return Response.json({ entries: [], header: { displayName: fixture.operator.displayName } })
        return Response.json({ path: ".", content: "{}", size: 2, mtime: 0 })
      },
    } as unknown as TuiPluginApi
    return <OpencodeKeymapProvider keymap={keymap}><ProjectsLayout api={local} /></OpencodeKeymapProvider>
  }
  const app = await testRender(() => <Harness />, { width: 140, height: 45 })
  cleanup.push(() => app.renderer.destroy())
  await settle(app)
  return { app, state, frame: () => app.captureCharFrame() }
}

test("Navigator renders the successful registry response in the list and coherent details", async () => {
  const view = await navigator()
  const lines = view.frame().split("\n")
  const left = lines.map((line) => line.slice(0, 42)).join("\n")
  const right = lines.map((line) => line.slice(42)).join("\n")
  expect(view.frame()).toContain("3 projects")
  expect(right).toContain(fixture.operator.displayName)
  expect(left).toContain(fixture.operator.displayName)
  expect(left).toContain(fixture.weather.displayName)
  expect(left).toContain(fixture.research.displayName)
  expect(left).not.toContain("registry-unavailable")
})

test("Navigator distinguishes a successful empty registry from an error", async () => {
  const view = await navigator({ empty: true })
  expect(view.frame()).toContain("0 projects")
  expect(view.frame()).toContain("No projects registered.")
  expect(view.frame()).not.toContain("registry-unavailable")
})

test("Navigator retries a real registry failure and renders recovered items", async () => {
  const view = await navigator({ failFirst: true })
  expect(view.frame()).toContain("503 unavailable")
  expect(view.frame()).toContain("retry")
  view.app.mockInput.pressKey("r")
  await settle(view.app)
  expect(view.state.requests).toBeGreaterThan(1)
  const left = view.frame().split("\n").map((line) => line.slice(0, 42)).join("\n")
  expect(left).toContain(fixture.weather.displayName)
  expect(left).not.toContain("registry-unavailable")
})

test("Navigator identifies malformed payload and permits exit on error", async () => {
  const view = await navigator({ invalid: true })
  expect(view.frame()).toContain("invalid-")
  expect(view.frame()).toContain("payload:")
  expect(view.frame()).not.toContain("No projects registered")
  view.app.mockInput.pressKey("q")
  await settle(view.app)
  expect(view.state.navigated).toBe(true)
})

test("Navigator retains valid entries alongside invalid capsules and failed details", async () => {
  const view = await navigator({ orphan: true, detailFailure: true })
  expect(view.frame()).toContain(fixture.weather.displayName)
  expect(view.frame()).toContain("invalid capsule")
  expect(view.frame()).not.toContain("registry-unavailable")
})

test("Navigator filters a registry of 15 projects and handles arrows", async () => {
  const view = await navigator({ many: true })
  expect(view.frame()).toContain("15 projects")
  view.app.mockInput.pressArrow("down")
  await settle(view.app)
  expect(view.frame().split("\n").map((line) => line.slice(42)).join("\n")).toContain("Project 1")
  for (let i = 0; i < 13; i++) view.app.mockInput.pressArrow("down")
  await settle(view.app)
  expect(view.frame().split("\n").map((line) => line.slice(0, 42)).join("\n")).toContain("Project 14")
  view.app.mockInput.pressKey("/")
  await settle(view.app)
  await view.app.mockInput.typeText("Project 14")
  await settle(view.app)
  expect(view.frame()).toContain("Project 14")
  expect(view.frame()).not.toContain("no matches")
  await view.app.mockInput.typeText("zzzz")
  await settle(view.app)
  expect(view.frame()).toContain("no matches")
  view.app.mockInput.pressEscape()
  await settle(view.app)
  expect(view.frame()).toContain("15 projects")
})

test("Home to Chat uses the internal session capability and both slots show Weather, not CEVAP", async () => {
  const lifecycle = new AbortController()
  const disposers: (() => void | Promise<void>)[] = []
  const requests: string[] = []
  const privileged: string[] = []
  const placement = createPlacementClient({ request: async (path) => {
    privileged.push(path)
    return Response.json({ selection: "project", projectKey: fixture.weather.projectKey, revision: 2,
      projectID: "weather-project", directory: fixture.weather.projectRoot, availability: "available" })
  } })
  const [route, setRoute] = createSignal<{ name: "home" } | { name: "session"; params: { sessionID: string } }>({ name: "home" })
  function Harness() {
    const renderer = useRenderer()
    const registry = createSolidSlotRegistry<TuiHostSlotMap, TuiSlotContext>(renderer, { theme: api.theme })
    const Slot = createSlot(registry)
    const local = {
      ...api, renderer,
      app: { version: "0.1.0" },
      state: { path: { directory: "/home/bill/.positronic" }, vcs: {}, mcp: () => [], provider: [],
        session: { get: () => ({ directory: fixture.weather.projectRoot }) } },
      kv: { get: () => true, set() {} },
      route: { get current() { return route() } },
      lifecycle: { signal: lifecycle.signal, onDispose: (fn: () => void | Promise<void>) => { disposers.push(fn); return () => {} } },
      request: async (path: string) => {
        requests.push(path)
        if (path.includes("/sessions/")) return new Response(null, { status: 403 })
        if (path.endsWith("/opened")) return Response.json({ projects: [fixture.operator] })
        if (path.endsWith("/projects")) return Response.json({ items: [fixture.operator, fixture.weather, fixture.research].map((summary) => ({ summary, projectRoot: summary.projectRoot })) })
        return new Response(null, { status: 404 })
      },
      slots: { register: (plugin: TuiSlotPlugin) => { registry.register({ ...plugin, id: "indicator" }); return "indicator" } },
    } as unknown as TuiPluginApi
    const indicator = createProjectIndicator({ request: local.request, placement, signal: lifecycle.signal, route: () => route().name, sessionID: () => { const current = route(); return current.name === "session" ? current.params.sessionID : undefined } })
    registry.register(projectIndicatorSlots(local, indicator.state))
    return <TuiPathsProvider value={{ home: "/home/bill", cwd: "/work", state: "/tmp/indicator", worktree: "/work" }}>
      <Show when={route().name === "session"} fallback={<SyncContext.Provider value={{ path: local.state.path } as ReturnType<typeof useSync>}><HomeSessionDestinationProvider><Slot name="home_footer" mode="single_winner" /></HomeSessionDestinationProvider></SyncContext.Provider>}>
        <box width={60}><Slot name="sidebar_content" session_id={fixture.sessionA} /><Slot name="sidebar_footer" mode="single_winner" session_id={fixture.sessionA} /></box>
      </Show>
    </TuiPathsProvider>
  }
  const app = await testRender(() => <Harness />, { width: 120, height: 35 })
  cleanup.push(() => { lifecycle.abort(); disposers.forEach((fn) => void fn()); app.renderer.destroy() })
  await settle(app)
  expect(app.captureCharFrame()).toContain("no project")
  // The host has a working privileged capability; ordinary plugin requests are refused.
  expect((await placement.read(fixture.sessionA)).projectKey).toBe(fixture.weather.projectKey)
  setRoute({ name: "session", params: { sessionID: fixture.sessionA } })
  await settle(app)
  const frame = app.captureCharFrame()
  expect(frame.match(/percival-weather-mcp/g)?.length).toBeGreaterThanOrEqual(2)
  expect(frame).not.toContain(fixture.operator.displayName)
  expect(frame).not.toContain(fixture.weather.projectKey)
  expect(requests.filter((path) => path.includes("/sessions/"))).toEqual([])
  expect(privileged).toContain(`/experimental/positronic/sessions/${fixture.sessionA}/project`)
})

test("Navigator keeps inspection separate from session selection and closes the effective project", async () => {
  const operations: string[] = []
  const navigations: { name: string; params?: Record<string, unknown> }[] = []
  const state = { failNext: false, loseClose: true, revisions: [] as number[], current: { selection: "project", projectKey: fixture.weather.projectKey, revision: 1, projectID: "weather", directory: fixture.weather.projectRoot, availability: "available" } }
  const placement = createPlacementClient({ request: async (path, init) => {
    operations.push(`${init?.method ?? "GET"} ${path}`)
    if (path.includes("/requests/")) return new Response(null, { status: 503 })
    if (!init?.method) return Response.json(state.current)
    if (state.failNext) { state.failNext = false; return new Response(null, { status: 409, statusText: "busy" }) }
    const input = JSON.parse(String(init.body)) as { selection: { kind: string; keyOrName?: string }; expectedRevision: number }
    state.revisions.push(input.expectedRevision)
    const summary = [fixture.weather, fixture.research].find((item) => item.projectKey === input.selection.keyOrName)
    state.current = input.selection.kind === "global"
      ? { selection: "global", projectKey: "", revision: input.expectedRevision + 1, projectID: "global", directory: "/home", availability: "available" }
      : { selection: "project", projectKey: summary!.projectKey, revision: input.expectedRevision + 1, projectID: "project", directory: summary!.projectRoot, availability: "available" }
    if (input.selection.kind === "global" && state.loseClose) {
      state.loseClose = false
      return new Response(null, { status: 503 })
    }
    return Response.json({ state: state.current, receipt: { requestID: "request", revision: state.current.revision }, journal: { status: "not-configured" } })
  } })
  function Harness() {
    const renderer = useRenderer()
    const keymap = createDefaultOpenTuiKeymap(renderer)
    const local = { ...api, renderer,
      route: { current: { name: "projects", params: { sessionID: fixture.sessionA, returnRoute: { name: "session", params: { sessionID: fixture.sessionA } } } }, navigate(name: string, params?: Record<string, unknown>) { navigations.push({ name, params }) } },
      request: async (path: string) => {
        if (path.endsWith("/projects")) return Response.json({ items: [fixture.operator, fixture.weather, fixture.research].map((summary) => ({ summary, projectRoot: summary.projectRoot })) })
        if (path.includes("/tree?")) return Response.json({ nodes: [], truncated: false })
        if (path.includes("/journal/")) return Response.json({ entries: [] })
        return Response.json({ path: ".", content: "{}", size: 2, mtime: 0 })
      },
    } as unknown as TuiPluginApi
    return <OpencodeKeymapProvider keymap={keymap}><ProjectsLayout api={local} placement={placement} /></OpencodeKeymapProvider>
  }
  const app = await testRender(() => <Harness />, { width: 140, height: 45 })
  cleanup.push(() => app.renderer.destroy())
  await settle(app)
  expect(app.captureCharFrame()).toContain("[session]")
  expect(app.captureCharFrame().split("\n").map((line) => line.slice(42)).join("\n")).toContain(fixture.weather.displayName)
  app.mockInput.pressArrow("down")
  await settle(app)
  expect(state.current.projectKey).toBe(fixture.weather.projectKey)
  app.mockInput.pressKey("c")
  await settle(app)
  expect(app.captureCharFrame()).toContain(fixture.weather.displayName)
  app.mockInput.pressKey("y")
  await settle(app)
  expect(state.current.selection).toBe("global")
  expect(app.captureCharFrame()).toContain("unable to close")
  app.mockInput.pressKey("y")
  await settle(app)
  expect(state.revisions.slice(0, 2)).toEqual([1, 1])
  expect(app.captureCharFrame()).not.toContain("[session]")
  state.failNext = true
  app.mockInput.pressEnter()
  await settle(app)
  expect(state.current.selection).toBe("global")
  expect(app.captureCharFrame()).toContain("busy-or-conflict")
  app.mockInput.pressEnter()
  await settle(app)
  expect(state.current.projectKey).toBe(fixture.research.projectKey)
  expect(app.captureCharFrame()).toContain("[session]")
  app.mockInput.pressKey("q")
  await settle(app)
  expect(navigations).toEqual([{ name: "session", params: { sessionID: fixture.sessionA } }])
  expect(operations.filter((value) => value.startsWith("POST"))).toHaveLength(4)
  expect(operations.every((value) => value.includes(fixture.sessionA))).toBe(true)
})

test("Navigator on Home selects and clears only the local destination", async () => {
  const requests: string[] = []
  const navigations: string[] = []
  function Harness() {
    const renderer = useRenderer()
    const keymap = createDefaultOpenTuiKeymap(renderer)
    const local = { ...api, renderer,
      route: { current: { name: "projects", params: { returnRoute: { name: "home" } } }, navigate(name: string) { navigations.push(name) } },
      request: async (path: string, init?: RequestInit) => {
        requests.push(`${init?.method ?? "GET"} ${path}`)
        if (path.endsWith("/projects")) return Response.json({ items: [fixture.weather, fixture.research].map((summary) => ({ summary, projectRoot: summary.projectRoot })) })
        if (path.includes("/tree?")) return Response.json({ nodes: [], truncated: false })
        if (path.includes("/journal/")) return Response.json({ entries: [] })
        return Response.json({ path: ".", content: "{}", size: 2, mtime: 0 })
      },
    } as unknown as TuiPluginApi
    return <TuiPathsProvider value={{ home: "/home/bill", cwd: "/work", state: "/tmp/indicator", worktree: "/work" }}>
      <SyncContext.Provider value={{ path: { directory: "/work" } } as ReturnType<typeof useSync>}>
        <HomeSessionDestinationProvider><OpencodeKeymapProvider keymap={keymap}><ProjectsLayout api={local} /></OpencodeKeymapProvider></HomeSessionDestinationProvider>
      </SyncContext.Provider>
    </TuiPathsProvider>
  }
  const app = await testRender(() => <Harness />, { width: 140, height: 45 })
  cleanup.push(() => app.renderer.destroy())
  await settle(app)
  app.mockInput.pressEnter()
  await settle(app)
  expect(app.captureCharFrame()).toContain("[destination]")
  app.mockInput.pressArrow("down")
  app.mockInput.pressKey("c")
  await settle(app)
  expect(app.captureCharFrame()).toContain(fixture.weather.displayName)
  app.mockInput.pressKey("y")
  await settle(app)
  expect(app.captureCharFrame()).not.toContain("[destination]")
  app.mockInput.pressEnter()
  await settle(app)
  expect(app.captureCharFrame()).toContain("[destination]")
  app.mockInput.pressKey("q")
  await settle(app)
  expect(navigations).toEqual(["home"])
  expect(requests.every((request) => request.startsWith("GET ") && !request.includes("/sessions/") && !request.endsWith("/opened"))).toBe(true)
})
