/** @jsxImportSource @opentui/solid */
import { afterEach, expect, test } from "bun:test"
import type { TuiHostSlotMap, TuiPluginApi, TuiSlotContext, TuiSlotPlugin } from "@opencode-ai/plugin/tui"
import { createSlot, createSolidSlotRegistry, testRender, useRenderer } from "@opentui/solid"
import { createDefaultOpenTuiKeymap } from "@opentui/keymap/opentui"
import { createSignal, Show } from "solid-js"
import { createHash, generateKeyPairSync, X509Certificate } from "node:crypto"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { PlacementSignature } from "../../../../opencode/src/server/placement-signature"
import { OpencodeKeymapProvider } from "../../../src/keymap"
import { TuiPathsProvider } from "../../../src/context/runtime"
import { SyncContext, useSync } from "../../../src/context/sync"
import { HomeSessionDestinationProvider, useHomeSessionDestination } from "../../../src/routes/home/session-destination"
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
  // Resolve in the opencode package so its own @/ alias applies to the attach transport.
  const attachModule = "../../../../opencode/src/cli/placement-attach.ts"
  const { placementFetch } = await import(attachModule)
  const dir = await mkdtemp(join(tmpdir(), "positronic-placement-tls-"))
  const cert = join(dir, "cert.pem")
  const key = join(dir, "key.pem")
  const generated = Bun.spawnSync(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost", "-keyout", key, "-out", cert], { stdout: "ignore", stderr: "ignore" })
  expect(generated.exitCode).toBe(0)
  const keys = generateKeyPairSync("ed25519", { privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } })
  const privateKeyFile = join(dir, "placement.pem")
  await writeFile(privateKeyFile, keys.privateKey)
  const authority = PlacementSignature.verifier(keys.publicKey)
  const signed: string[] = []
  const current = { projectKey: fixture.weather.projectKey, directory: fixture.weather.projectRoot, revision: 2 }
  const server = Bun.serve({ hostname: "localhost", port: 0, tls: { cert: await readFile(cert), key: await readFile(key) }, async fetch(request) {
    if (new URL(request.url).pathname.endsWith("/placement/instance")) return Response.json({ instance: authority.instance })
    if (!await authority.verify(request)) return new Response(null, { status: 403 })
    signed.push(new URL(request.url).pathname)
    if (request.method === "POST") {
      const input = await request.json() as { requestID: string; expectedRevision: number; selection: { keyOrName: string } }
      if (input.expectedRevision !== current.revision) return new Response(null, { status: 409 })
      const selected = [fixture.weather, fixture.research].find((item) => item.projectKey === input.selection.keyOrName)!
      current.projectKey = selected.projectKey
      current.directory = selected.projectRoot
      current.revision++
      return Response.json({ state: { selection: "project", ...current, projectID: "project", availability: "available" }, receipt: { requestID: input.requestID, revision: current.revision }, journal: { status: "not-configured" } })
    }
    return Response.json({ selection: "project", ...current, projectID: "project", availability: "available" })
  } })
  const vars = ["POSITRONIC_TLS_CA_FILE", "POSITRONIC_TLS_SERVER_NAME", "POSITRONIC_TLS_SERVER_CERT_SHA256", "POSITRONIC_TLS_SERVER_CERT_FILE"] as const
  const previous = vars.map((name) => process.env[name])
  process.env.POSITRONIC_TLS_CA_FILE = cert
  process.env.POSITRONIC_TLS_SERVER_NAME = "localhost"
  process.env.POSITRONIC_TLS_SERVER_CERT_SHA256 = createHash("sha256").update(new X509Certificate(await readFile(cert)).raw).digest("hex")
  process.env.POSITRONIC_TLS_SERVER_CERT_FILE = cert
  cleanup.push(() => { server.stop(true); vars.forEach((name, i) => { if (previous[i] === undefined) delete process.env[name]; else process.env[name] = previous[i] }); void rm(dir, { recursive: true, force: true }) })
  const base = `https://localhost:${server.port}`
  const transport = await placementFetch({ url: base, privateKeyFile })
  expect(transport).toBeDefined()
  const lifecycle = new AbortController()
  const disposers: (() => void | Promise<void>)[] = []
  const requests: string[] = []
  const privileged: string[] = []
  const placement = createPlacementClient({ request: async (path, init) => {
    privileged.push(path)
    return transport!(new URL(path, base), init)
  } })
  const [route, setRoute] = createSignal<{ name: "home" } | { name: "session"; params: { sessionID: string } } | { name: "projects"; params: { sessionID: string; returnRoute: { name: "session"; params: { sessionID: string } } } }>({ name: "home" })
  function Harness() {
    const renderer = useRenderer()
    const keymap = createDefaultOpenTuiKeymap(renderer)
    const registry = createSolidSlotRegistry<TuiHostSlotMap, TuiSlotContext>(renderer, { theme: api.theme })
    const Slot = createSlot(registry)
    const local = {
      ...api, renderer,
      app: { version: "0.1.0" },
      state: { path: { directory: "/home/bill/.positronic" }, vcs: {}, mcp: () => [], provider: [],
        session: { get: () => ({ directory: fixture.weather.projectRoot }) } },
      kv: { get: () => true, set() {} },
      route: { get current() { return route() }, navigate(name: string, params: { sessionID: string }) { if (name === "session") setRoute({ name, params }) } },
      lifecycle: { signal: lifecycle.signal, onDispose: (fn: () => void | Promise<void>) => { disposers.push(fn); return () => {} } },
      request: async (path: string) => {
        requests.push(path)
        if (path.includes("/sessions/")) return new Response(null, { status: 403 })
        if (path.endsWith("/opened")) return Response.json({ projects: [fixture.operator] })
        if (path.endsWith("/projects")) return Response.json({ items: [fixture.operator, fixture.weather, fixture.research].map((summary) => ({ summary, projectRoot: summary.projectRoot })) })
        if (path.includes("/tree?")) return Response.json({ nodes: [], truncated: false })
        if (path.includes("/journal/")) return Response.json({ entries: [] })
        return new Response(null, { status: 404 })
      },
      slots: { register: (plugin: TuiSlotPlugin) => { registry.register({ ...plugin, id: "indicator" }); return "indicator" } },
    } as unknown as TuiPluginApi
    const indicator = createProjectIndicator({ request: local.request, placement, signal: lifecycle.signal, route: () => route().name, sessionID: () => { const current = route(); return current.name === "session" ? current.params.sessionID : undefined } })
    registry.register(projectIndicatorSlots(local, indicator.state))
    return <OpencodeKeymapProvider keymap={keymap}><TuiPathsProvider value={{ home: "/home/bill", cwd: "/work", state: "/tmp/indicator", worktree: "/work" }}>
      <Show when={route().name === "projects"} fallback={
      <Show when={route().name === "session"} fallback={<SyncContext.Provider value={{ path: local.state.path } as ReturnType<typeof useSync>}><HomeSessionDestinationProvider><Slot name="home_footer" mode="single_winner" /></HomeSessionDestinationProvider></SyncContext.Provider>}>
        <box width={60}><Slot name="sidebar_content" session_id={fixture.sessionA} /><Slot name="sidebar_footer" mode="single_winner" session_id={fixture.sessionA} /></box>
      </Show>}><ProjectsLayout api={local} placement={placement} /></Show>
    </TuiPathsProvider></OpencodeKeymapProvider>
  }
  const app = await testRender(() => <Harness />, { width: 120, height: 35 })
  cleanup.push(() => { lifecycle.abort(); disposers.forEach((fn) => void fn()); app.renderer.destroy() })
  await settle(app)
  expect(app.captureCharFrame()).toContain("no explicit Home destination")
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
  expect(signed).toContain(`/experimental/positronic/sessions/${fixture.sessionA}/project`)
  setRoute({ name: "projects", params: { sessionID: fixture.sessionA, returnRoute: { name: "session", params: { sessionID: fixture.sessionA } } } })
  await settle(app)
  expect(app.captureCharFrame()).toContain("[session]")
  app.mockInput.pressArrow("down")
  await settle(app)
  app.mockInput.pressArrow("down")
  await settle(app)
  app.mockInput.pressEnter()
  await Bun.sleep(30)
  await settle(app)
  expect(current.projectKey).toBe(fixture.research.projectKey)
  expect(app.captureCharFrame()).toContain("[session]")
  app.mockInput.pressKey("q")
  await Bun.sleep(30)
  await settle(app)
  expect(app.captureCharFrame().match(new RegExp(fixture.research.displayName, "g"))?.length).toBeGreaterThanOrEqual(2)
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

test("Navigator on Home opens the operator project and selects the destination", async () => {
  const requests: string[] = []
  const navigations: string[] = []
  const sessionSnapshots = {
    [fixture.sessionA]: { selection: "project", projectKey: fixture.weather.projectKey, revision: 7, directory: fixture.weather.projectRoot },
    [fixture.sessionB]: { selection: "project", projectKey: fixture.research.projectKey, revision: 4, directory: fixture.research.projectRoot },
  }
  const operator = { key: fixture.operator.projectKey }
  function Harness() {
    const renderer = useRenderer()
    const keymap = createDefaultOpenTuiKeymap(renderer)
    const local = { ...api, renderer,
      route: { current: { name: "projects", params: { returnRoute: { name: "home" } } }, navigate(name: string) { navigations.push(name) } },
      request: async (path: string, init?: RequestInit) => {
        requests.push(`${init?.method ?? "GET"} ${path}`)
        if (path.endsWith("/open") && init?.method === "POST") { operator.key = decodeURIComponent(path.split("/").at(-2)!); return new Response(null, { status: 204 }) }
        if (path.endsWith("/projects")) return Response.json({ items: [fixture.operator, fixture.weather, fixture.research].map((summary) => ({ summary: { ...summary, open: summary.projectKey === operator.key }, projectRoot: summary.projectRoot })) })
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
  const initialFrame = app.captureCharFrame().replaceAll(/\s+/g, " ")
  expect(initialFrame).toContain("HOME DESTINATION · NOT SET")
  expect(initialFrame).toContain("OPERATOR SELECTION · PERSISTED")
  expect(app.captureCharFrame()).toContain(fixture.operator.displayName)
  expect(app.captureCharFrame()).not.toContain("[destination]")
  expect(requests.filter((request) => request.startsWith("POST "))).toEqual([])
  expect(sessionSnapshots[fixture.sessionA]).toMatchObject({ projectKey: fixture.weather.projectKey, revision: 7 })
  expect(sessionSnapshots[fixture.sessionB]).toMatchObject({ projectKey: fixture.research.projectKey, revision: 4 })
  app.mockInput.pressArrow("down")
  await settle(app)
  app.mockInput.pressEnter()
  await settle(app)
  expect(app.captureCharFrame()).toContain("[destination]")
  expect(operator.key).toBe(fixture.weather.projectKey)
  expect(app.captureCharFrame()).toContain("operator selected")
  app.mockInput.pressArrow("down")
  app.mockInput.pressKey("c")
  await settle(app)
  expect(app.captureCharFrame()).toContain(fixture.weather.displayName)
  app.mockInput.pressKey("y")
  await settle(app)
  const reopenedFrame = app.captureCharFrame().replaceAll(/\s+/g, " ")
  expect(reopenedFrame).not.toContain("[destination]")
  expect(reopenedFrame).toContain("HOME DESTINATION · NOT SET")
  expect(reopenedFrame).toContain("operator selected")
  expect(sessionSnapshots[fixture.sessionA]).toMatchObject({ projectKey: fixture.weather.projectKey, revision: 7 })
  expect(sessionSnapshots[fixture.sessionB]).toMatchObject({ projectKey: fixture.research.projectKey, revision: 4 })
  app.mockInput.pressEnter()
  await settle(app)
  expect(app.captureCharFrame()).toContain("[destination]")
  app.mockInput.pressKey("q")
  await settle(app)
  expect(navigations).toEqual(["home"])
  expect(requests.some((request) => request.startsWith("POST ") && request.endsWith("/open"))).toBe(true)
  expect(requests.every((request) => !request.includes("/sessions/"))).toBe(true)
})

test("Navigator reconciles a lost operator response without repeating the confirmed session selection", async () => {
  const calls = { placementPosts: 0, operatorPosts: 0, openedReads: 0 }
  const current = { selection: "project" as const, projectKey: fixture.weather.projectKey, revision: 1, projectID: "project", directory: fixture.weather.projectRoot, availability: "available" as const }
  const operator = { key: fixture.operator.projectKey }
  const placement = createPlacementClient({ request: async (path, init) => {
    if (path.includes("/requests/")) return new Response(null, { status: 404 })
    if (init?.method === "POST") {
      calls.placementPosts++
      const input = JSON.parse(String(init.body)) as { expectedRevision: number; selection: { kind: string; keyOrName?: string } }
      current.projectKey = input.selection.keyOrName ?? current.projectKey
      current.directory = [fixture.operator, fixture.weather, fixture.research].find((summary) => summary.projectKey === current.projectKey)!.projectRoot
      current.revision = input.expectedRevision + 1
      return Response.json({ receipt: { requestID: "placement", revision: current.revision }, state: current, journal: { status: "not-configured" } })
    }
    return Response.json(current)
  } })
  function Harness() {
    const renderer = useRenderer()
    const keymap = createDefaultOpenTuiKeymap(renderer)
    const local = { ...api, renderer,
      route: { current: { name: "projects", params: { sessionID: fixture.sessionA } }, navigate() {} },
      request: async (path: string, init?: RequestInit) => {
        if (path.endsWith("/open") && init?.method === "POST") {
          calls.operatorPosts++
          operator.key = decodeURIComponent(path.split("/").at(-2)!)
          // The server commits before losing the response. The client must
          // reconcile through /opened instead of blindly repeating the POST.
          return new Response(null, { status: 503, statusText: "lost after commit" })
        }
        if (path.endsWith("/opened")) {
          calls.openedReads++
          const selected = [fixture.operator, fixture.weather, fixture.research].find((summary) => summary.projectKey === operator.key)!
          return Response.json({ projects: [{ ...selected, open: true }] })
        }
        if (path.endsWith("/projects")) {
          return Response.json({ items: [fixture.operator, fixture.weather, fixture.research].map((summary) => ({ summary: { ...summary, open: summary.projectKey === operator.key }, projectRoot: summary.projectRoot })) })
        }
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
  app.mockInput.pressArrow("down")
  await settle(app)
  app.mockInput.pressArrow("down")
  await settle(app)
  app.mockInput.pressEnter()
  await settle(app)
  expect(current.projectKey).toBe(fixture.research.projectKey)
  expect(calls.placementPosts).toBe(1)
  expect(calls.operatorPosts).toBe(1)
  expect(calls.openedReads).toBe(0)
  const uncertainFrame = app.captureCharFrame().replaceAll(/\s+/g, " ")
  expect(uncertainFrame).toContain("[session]")
  expect(uncertainFrame).toContain("persisted operator selection")
  expect(uncertainFrame).toContain("result uncertain")
  app.mockInput.pressEnter()
  await settle(app)
  expect(calls.placementPosts).toBe(1)
  expect(calls.operatorPosts).toBe(1)
  expect(calls.openedReads).toBeGreaterThanOrEqual(1)
  expect(app.captureCharFrame()).toContain("[session]")
  expect(app.captureCharFrame()).toContain(fixture.research.displayName)
  expect(app.captureCharFrame()).toContain("operator selected")
  expect(app.captureCharFrame()).not.toContain("result uncertain")
})

test("Navigator retry after confirmed Home open refreshes the registry without repeating the open", async () => {
  const calls = { registryReads: 0, operatorPosts: 0 }
  const operator = { key: fixture.operator.projectKey }
  let home: ReturnType<typeof useHomeSessionDestination>
  function Harness() {
    const renderer = useRenderer()
    const keymap = createDefaultOpenTuiKeymap(renderer)
    const local = { ...api, renderer,
      route: { current: { name: "projects", params: { returnRoute: { name: "home" } } }, navigate() {} },
      request: async (path: string, init?: RequestInit) => {
        if (path.endsWith("/open") && init?.method === "POST") {
          calls.operatorPosts++
          operator.key = decodeURIComponent(path.split("/").at(-2)!)
          return new Response(null, { status: 204 })
        }
        if (path.endsWith("/projects")) {
          calls.registryReads++
          if (calls.registryReads === 2) return new Response(null, { status: 503, statusText: "refresh unavailable" })
          return Response.json({ items: [fixture.operator, fixture.weather, fixture.research].map((summary) => ({ summary: { ...summary, open: summary.projectKey === operator.key }, projectRoot: summary.projectRoot })) })
        }
        if (path.includes("/tree?")) return Response.json({ nodes: [], truncated: false })
        if (path.includes("/journal/")) return Response.json({ entries: [] })
        return Response.json({ path: ".", content: "{}", size: 2, mtime: 0 })
      },
    } as unknown as TuiPluginApi
    function Capture() {
      home = useHomeSessionDestination()
      return <ProjectsLayout api={local} />
    }
    return <TuiPathsProvider value={{ home: "/home/bill", cwd: "/work", state: "/tmp/indicator", worktree: "/work" }}>
      <SyncContext.Provider value={{ path: { directory: "/work" } } as ReturnType<typeof useSync>}>
        <HomeSessionDestinationProvider><OpencodeKeymapProvider keymap={keymap}><Capture /></OpencodeKeymapProvider></HomeSessionDestinationProvider>
      </SyncContext.Provider>
    </TuiPathsProvider>
  }
  const app = await testRender(() => <Harness />, { width: 140, height: 45 })
  cleanup.push(() => app.renderer.destroy())
  await settle(app)
  app.mockInput.pressArrow("down")
  await settle(app)
  app.mockInput.pressEnter()
  await settle(app)
  expect(calls.operatorPosts).toBe(1)
  expect(calls.registryReads).toBe(2)
  expect(home!.explicitDestination()).toMatchObject({ type: "directory", projectKey: fixture.weather.projectKey })
  expect(app.captureCharFrame().replaceAll(/\s+/g, " ")).toContain("Persisted operator selection and Home destination confirmed; registry refresh failed")
  app.mockInput.pressKey("r")
  await settle(app)
  expect(calls.operatorPosts).toBe(1)
  expect(calls.registryReads).toBe(3)
  expect(home!.explicitDestination()).toMatchObject({ type: "directory", projectKey: fixture.weather.projectKey })
  expect(app.captureCharFrame()).toContain("[destination]")
  expect(app.captureCharFrame()).toContain("operator selected")
  expect(app.captureCharFrame()).not.toContain("registry refresh failed")
})

test("Home creation intent preserves destination while clear preserves uncertain identity", async () => {
  let home: ReturnType<typeof useHomeSessionDestination>
  function Harness() {
    function Capture() {
      home = useHomeSessionDestination()
      return <box />
    }
    return <TuiPathsProvider value={{ home: "/home/bill", cwd: "/work", state: "/tmp/indicator", worktree: "/work" }}>
      <SyncContext.Provider value={{ path: { directory: "/work" } } as ReturnType<typeof useSync>}>
        <HomeSessionDestinationProvider><Capture /></HomeSessionDestinationProvider>
      </SyncContext.Provider>
    </TuiPathsProvider>
  }
  const app = await testRender(() => <Harness />, { width: 80, height: 24 })
  cleanup.push(() => app.renderer.destroy())
  await settle(app)
  home!.setDestination({ type: "directory", directory: fixture.weather.projectRoot, subdirectory: false, projectKey: fixture.weather.projectKey, displayName: fixture.weather.displayName })
  home!.mark("uncertain")
  const beforeBegin = home!.capture()
  home!.begin()
  await settle(app)
  expect(home!.destination()).toMatchObject({ type: "directory", projectKey: fixture.weather.projectKey })
  expect(home!.state()).toBe("ready")
  const afterBegin = home!.capture()
  expect(afterBegin.token).not.toBe(beforeBegin.token)
  expect(afterBegin.sessionID).not.toBe(beforeBegin.sessionID)
  expect(afterBegin.messageID).not.toBe(beforeBegin.messageID)
  home!.mark("uncertain")
  const beforeClear = home!.capture()
  home!.clear()
  await settle(app)
  const afterClear = home!.capture()
  expect(afterClear.token).toBe(beforeClear.token)
  expect(afterClear.sessionID).toBe(beforeClear.sessionID)
  expect(afterClear.messageID).toBe(beforeClear.messageID)
  expect(afterClear.destination).toMatchObject({ type: "directory", directory: "/work" })
  if (afterClear.destination.type === "directory") expect(afterClear.destination.projectKey).toBeUndefined()
  expect(home!.state()).toBe("uncertain")
})
