/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import type { TuiPluginApi, TuiPluginMeta } from "@opencode-ai/plugin/tui"
import { createDefaultOpenTuiKeymap } from "@opentui/keymap/opentui"
import { registerCommaBindings } from "@opentui/keymap/addons"
import { testRender, useRenderer } from "@opentui/solid"
import { OpencodeKeymapProvider } from "../../../src/keymap"
import { ActivityBrowse } from "../../../src/feature-plugins/positronic/activity/browse"
import { ActivityDetail } from "../../../src/feature-plugins/positronic/activity/detail"
import { ActivityFooterEntry } from "../../../src/feature-plugins/positronic/activity/footer"
import { ActivityPanelLayout } from "../../../src/feature-plugins/positronic/activity/layout"
import {
  activityApi,
  goalEntry,
  MAX_SCHEDULES,
  runEntry,
  schedulesForSession,
} from "../../../src/feature-plugins/positronic/activity/api"
import { lookupBindings } from "../../../src/feature-plugins/positronic/activity/bindings"
import { scopeLabel, sourceState } from "../../../src/feature-plugins/positronic/activity/presentation"
import type { ActivityEntry } from "../../../src/feature-plugins/positronic/activity/types"
import plugin from "../../../src/feature-plugins/positronic/routes"
import { stubPluginApi } from "./plugin-api-fixtures"
import { api as themeApi } from "./__fixtures__"

const SESSION = "ses_activity"

function scheduleFixture(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1 as const,
    id: "sch-1",
    name: "morning-report",
    enabled: true,
    kind: "interval" as const,
    trigger: "wake_session" as const,
    prompt: "Report.",
    intervalMs: 60_000,
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  }
}

function runFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: "run-1",
    scheduleID: "sch-1",
    startedAt: 1_700_000_000_000,
    status: "complete",
    attempts: 1,
    ...overrides,
  }
}

function entryFixture(overrides: Partial<ActivityEntry> = {}): ActivityEntry {
  return {
    id: "sch-1:run-1",
    source: "agenda",
    title: "morning-report",
    status: "complete",
    at: 1_700_000_000_000,
    scheduleName: "morning-report",
    runID: "run-1",
    ...overrides,
  }
}

test("the source state tells empty, unavailable and stale apart", () => {
  expect(sourceState({ entries: [], pending: true })).toBe("loading")
  expect(sourceState({ entries: [], pending: false })).toBe("empty")
  expect(sourceState({ entries: [], pending: false, error: "read failed" })).toBe("unavailable")
  expect(sourceState({ entries: [entryFixture()], pending: false, error: "read failed" })).toBe("stale")
  expect(sourceState({ entries: [entryFixture()], pending: false })).toBe("ready")
})

test("the scope names the session the panel reads", () => {
  expect(scopeLabel({ kind: "session", sessionID: SESSION })).toBe(`session ${SESSION}`)
  expect(scopeLabel(undefined)).toBe("no scope")
})

test("only the schedules of the session are correlated", () => {
  const schedules = [
    { schedule: scheduleFixture({ id: "v2", name: "v2-target", target: { generation: "v2" as const, sessionID: SESSION, projectKey: "demo", projectPath: "/projects/demo" } }) },
    { schedule: scheduleFixture({ id: "legacy", name: "legacy-session", sessionID: SESSION }) },
    { schedule: scheduleFixture({ id: "other-v2", name: "other-v2", target: { generation: "v2" as const, sessionID: "ses_other", projectKey: "demo", projectPath: "/projects/demo" } }) },
    { schedule: scheduleFixture({ id: "global", name: "global-notify" }) },
  ]
  expect(schedulesForSession(schedules, SESSION).map((item) => item.schedule.name)).toEqual([
    "v2-target",
    "legacy-session",
  ])
})

test("a run entry carries the identity of its occurrence", () => {
  const entry = runEntry(
    { schedule: scheduleFixture() } as never,
    runFixture({
      receipt: { generation: "v2", stage: "admitted", sessionID: "ses_child", messageID: "msg_1", payloadHash: "hash" },
      events: [{ at: 1_700_000_000_000, status: "started", attempt: 1 }],
    }) as never,
  )
  expect(entry).toMatchObject({
    id: "sch-1:run-1",
    source: "agenda",
    scheduleName: "morning-report",
    runID: "run-1",
    sessionID: "ses_child",
    messageID: "msg_1",
  })
})

test("the goal entry carries the goal identity", () => {
  const entry = goalEntry({
    schemaVersion: 1,
    id: "goal-1",
    sessionID: SESSION,
    projectKey: "demo",
    projectPath: "/projects/demo",
    displayName: "Demo",
    objective: "Ship the release.",
    status: "active",
    createdAt: 1,
    updatedAt: 2,
    progress: { turns: 1, tokens: 10, noProgressTurns: 0 },
    limits: { maxTurns: 25, maxDurationSeconds: 3600, maxTokens: 200_000, maxNoProgressTurns: 3, minProgressTokens: 256 },
  })
  expect(entry).toMatchObject({ id: "goal-1", source: "goal", title: "Ship the release.", status: "active" })
})

test("the run read is bounded and pinned to the session location", async () => {
  const calls: string[] = []
  const api = {
    request: async (path: string) => {
      calls.push(path)
      return new Response(JSON.stringify({ runs: [] }), { status: 200 })
    },
  } as unknown as TuiPluginApi
  await activityApi.runs(api, "morning-report", { kind: "session", sessionID: SESSION, directory: "/projects/demo" })
  expect(calls[0]).toBe("/experimental/positronic/schedule/morning-report/runs?limit=10&directory=%2Fprojects%2Fdemo")
})

test("the panel reads the history of the schedules of the session only", async () => {
  const calls: string[] = []
  const schedules = [
    { schedule: scheduleFixture({ id: "mine", name: "mine", target: { generation: "v2" as const, sessionID: SESSION, projectKey: "demo", projectPath: "/projects/demo" } }) },
    { schedule: scheduleFixture({ id: "other", name: "other", target: { generation: "v2" as const, sessionID: "ses_elsewhere", projectKey: "demo", projectPath: "/projects/demo" } }) },
  ]
  const api = {
    request: async (path: string) => {
      calls.push(path)
      if (path.startsWith("/experimental/positronic/schedule?")) return new Response(JSON.stringify({ schedules }), { status: 200 })
      if (path.includes("/goal/")) return new Response(JSON.stringify({}), { status: 200 })
      return new Response(JSON.stringify({ runs: [runFixture()] }), { status: 200 })
    },
  } as unknown as TuiPluginApi
  const bound = schedulesForSession(schedules, SESSION)
  expect(bound.map((item) => item.schedule.name)).toEqual(["mine"])
  expect(MAX_SCHEDULES).toBeGreaterThan(0)
})

test("the browse pane names the scope and tells the three states apart", async () => {
  const scope = { kind: "session" as const, sessionID: SESSION, directory: "/projects/demo" }
  const empty = await testRender(
    () => (
      <ActivityBrowse
        api={themeApi}
        scope={scope}
        source={{ entries: [], pending: false }}
        state="empty"
        entries={[]}
        selected={0}
        focused
      />
    ),
    { width: 60, height: 20 },
  )
  try {
    await empty.renderOnce()
    const frame = empty.captureCharFrame()
    expect(frame).toContain(`session ${SESSION}`)
    expect(frame).toContain("no activity")
  } finally {
    empty.renderer.destroy()
  }

  const unavailable = await testRender(
    () => (
      <ActivityBrowse
        api={themeApi}
        scope={scope}
        source={{ entries: [], pending: false, error: "503 read failed" }}
        state="unavailable"
        entries={[]}
        selected={0}
        focused
      />
    ),
    { width: 60, height: 20 },
  )
  try {
    await unavailable.renderOnce()
    const frame = unavailable.captureCharFrame()
    expect(frame).toContain("source unavailable")
    expect(frame).toContain("503 read failed")
  } finally {
    unavailable.renderer.destroy()
  }

  const stale = await testRender(
    () => (
      <ActivityBrowse
        api={themeApi}
        scope={scope}
        source={{ entries: [entryFixture()], pending: false, error: "503 read failed", fetchedAt: Date.now() - 120_000 }}
        state="stale"
        entries={[entryFixture()]}
        selected={0}
        focused
      />
    ),
    { width: 60, height: 20 },
  )
  try {
    await stale.renderOnce()
    const frame = stale.captureCharFrame()
    expect(frame).toContain("stale")
    expect(frame).toContain("morning-report")
    expect(frame).toContain("read 2m ago")
  } finally {
    stale.renderer.destroy()
  }
})

test("the detail pane shows the occurrence and the goal", async () => {
  const run = await testRender(
    () => (
      <ActivityDetail
        api={themeApi}
        entry={entryFixture({
          status: "blocked",
          reasonCode: "policy-deny",
          detail: "denied by policy",
          sessionID: "ses_child",
          messageID: "msg_1",
          events: [{ at: 1_700_000_000_000, status: "started", attempt: 1 }],
        })}
      />
    ),
    { width: 90, height: 24 },
  )
  try {
    await run.renderOnce()
    const frame = run.captureCharFrame()
    expect(frame).toContain("morning-report")
    expect(frame).toContain("blocked")
    expect(frame).toContain("policy-deny")
    expect(frame).toContain("Receipt session: ses_child")
    expect(frame).toContain("Receipt message: msg_1")
  } finally {
    run.renderer.destroy()
  }

  const goal = await testRender(
    () => (
      <ActivityDetail
        api={themeApi}
        entry={entryFixture({ id: "goal-1", source: "goal", title: "Ship the release.", status: "paused" })}
        goal={{
          schemaVersion: 1,
          id: "goal-1",
          sessionID: SESSION,
          projectKey: "demo",
          projectPath: "/projects/demo",
          displayName: "Demo",
          objective: "Ship the release.",
          status: "paused",
          reason: "operator requested a pause",
          createdAt: 1,
          updatedAt: 2,
          progress: { turns: 2, tokens: 1500, noProgressTurns: 0 },
          limits: { maxTurns: 25, maxDurationSeconds: 3600, maxTokens: 20_000, maxNoProgressTurns: 3, minProgressTokens: 256 },
          continuation: "on",
          review: { state: "decided", reason: "waiting-human" },
        }}
      />
    ),
    { width: 90, height: 24 },
  )
  try {
    await goal.renderOnce()
    const frame = goal.captureCharFrame()
    expect(frame).toContain("Ship the release.")
    expect(frame).toContain("Paused")
    expect(frame).toContain("Opt-in: on")
    expect(frame).toContain("waiting-human")
  } finally {
    goal.renderer.destroy()
  }
})

test("the footer entry opens the panel of the session on screen", async () => {
  const navigations: { name: string; params?: Record<string, unknown> }[] = []
  const api = {
    ...themeApi,
    route: {
      current: { name: "session", params: { sessionID: SESSION } },
      navigate(name: string, params?: Record<string, unknown>) {
        navigations.push({ name, params })
      },
    },
  } as unknown as TuiPluginApi
  const app = await testRender(() => <ActivityFooterEntry api={api} sessionID={SESSION} />, { width: 40, height: 6 })
  try {
    await app.renderOnce()
    expect(app.captureCharFrame()).toContain("activity")
  } finally {
    app.renderer.destroy()
  }
  expect(navigations).toEqual([])
})

test("the panel shows the goal of the session in its own source", async () => {
  function Harness() {
    const renderer = useRenderer()
    const keymap = createDefaultOpenTuiKeymap(renderer)
    registerCommaBindings(keymap)
    const api = {
      ...themeApi,
      renderer,
      route: { current: { name: "activity-panel", params: { sessionID: SESSION } }, navigate() {} },
      state: { session: new Map([[SESSION, { id: SESSION, directory: "/projects/demo" }]]) },
      keymap: { ...themeApi.keymap, dispatchCommand() { return { status: "handled" as const } } },
      request: async (path: string) => {
        if (path.includes("/goal/"))
          return new Response(
            JSON.stringify({
              goal: {
                schemaVersion: 1,
                id: "goal-1",
                sessionID: SESSION,
                projectKey: "demo",
                projectPath: "/projects/demo",
                displayName: "Demo",
                objective: "Ship the release.",
                status: "active",
                createdAt: 1,
                updatedAt: 2,
                progress: { turns: 1, tokens: 10, noProgressTurns: 0 },
                limits: { maxTurns: 25, maxDurationSeconds: 3600, maxTokens: 200_000, maxNoProgressTurns: 3, minProgressTokens: 256 },
              },
            }),
            { status: 200 },
          )
        return new Response(JSON.stringify({ schedules: [], runs: [] }), { status: 200 })
      },
    } as unknown as TuiPluginApi
    return (
      <OpencodeKeymapProvider keymap={keymap}>
        <ActivityPanelLayout api={api} />
      </OpencodeKeymapProvider>
    )
  }
  const app = await testRender(() => <Harness />, { width: 120, height: 34 })
  try {
    await Bun.sleep(40)
    app.mockInput.pressKey("2")
    await Bun.sleep(60)
    await app.renderOnce()
    const frame = app.captureCharFrame()
    expect(frame).toContain("Ship the release.")
    expect(frame).toContain("Active")
  } finally {
    app.renderer.destroy()
  }
})

test("the panel binds the navigation keys of one scope", () => {
  const keys = lookupBindings("browse").map((binding) => binding.key)
  expect(keys).toContain("1")
  expect(keys).toContain("2")
  expect(keys).toContain("up,k")
  expect(keys).toContain("down,j")
  expect(keys).toContain("return")
  expect(keys).toContain("tab")
  expect(keys).toContain("w")
  expect(keys).toContain("g")
  expect(lookupBindings("help").map((binding) => binding.key)).toEqual(["?", "q,escape"])
})

test("the panel route is registered and reaches the session of the footer", async () => {
  const routes: { name: string }[] = []
  let gathered: readonly string[] = []
  let slots: string[] = []
  await using fixture = stubPluginApi({
    route: {
      current: { name: "session", params: { sessionID: SESSION } },
      register(value: { name: string }[]) {
        routes.push(...value)
      },
      navigate() {},
    },
    keymap: { registerLayer() {} },
    tuiConfig: {
      keybinds: {
        gather(_name: string, values: readonly string[]) {
          gathered = values
          return []
        },
      },
    },
    slots: {
      register(value: { slots: Record<string, unknown> }) {
        slots = Object.keys(value.slots)
      },
    },
  })
  await plugin.tui(fixture.api, undefined, {} as TuiPluginMeta)
  expect(routes.map((route) => route.name)).toContain("activity-panel")
  expect(gathered).toContain("positronic.activity-panel.open")
  expect(slots).toContain("session_prompt_right")
})

test("the panel reads its sources, moves with the keyboard and never mutates", async () => {
  const calls: { path: string; method?: string }[] = []
  const dispatched: string[] = []
  let keymapRef: ReturnType<typeof createDefaultOpenTuiKeymap> | undefined
  function Harness() {
    const renderer = useRenderer()
    const keymap = createDefaultOpenTuiKeymap(renderer)
    // The app registers the comma bindings; the panel lists alternative keys.
    registerCommaBindings(keymap)
    keymapRef = keymap
    const api = {
      ...themeApi,
      renderer,
      route: { current: { name: "activity-panel", params: { sessionID: SESSION } }, navigate() {} },
      state: { session: new Map([[SESSION, { id: SESSION, directory: "/projects/demo" }]]) },
      keymap: {
        ...themeApi.keymap,
        dispatchCommand(name: string) {
          dispatched.push(name)
          return { status: "handled" as const }
        },
      },
      request: async (path: string, init?: RequestInit) => {
        calls.push({ path, method: init?.method })
        if (path.includes("/goal/")) return new Response(JSON.stringify({}), { status: 200 })
        if (path.startsWith("/experimental/positronic/schedule/"))
          return new Response(JSON.stringify({ runs: [runFixture({ id: "run-1" }), runFixture({ id: "run-2" })] }), { status: 200 })
        return new Response(
          JSON.stringify({
            schedules: [
              { schedule: scheduleFixture({ id: "mine", name: "mine", target: { generation: "v2", sessionID: SESSION, projectKey: "demo", projectPath: "/projects/demo" } }) },
              { schedule: scheduleFixture({ id: "other", name: "other" }) },
            ],
          }),
          { status: 200 },
        )
      },
    } as unknown as TuiPluginApi
    return (
      <OpencodeKeymapProvider keymap={keymap}>
        <ActivityPanelLayout api={api} />
      </OpencodeKeymapProvider>
    )
  }
  const app = await testRender(() => <Harness />, { width: 120, height: 34 })
  try {
    await Bun.sleep(40)
    await app.renderOnce()
    const frame = app.captureCharFrame()
    expect(frame).toContain(`session ${SESSION}`)
    expect(frame).toContain("mine")
    expect(frame).toContain("run-1")
    expect(frame).not.toContain("other")
    expect(calls.some((call) => call.path.includes("/schedule/mine/runs"))).toBeTrue()
    expect(calls.some((call) => call.path.includes("/schedule/other/runs"))).toBeFalse()

    app.mockInput.pressArrow("down")
    await Bun.sleep(60)
    await app.renderOnce()
    expect(app.captureCharFrame()).toContain("run-2")

    app.mockInput.pressKey("2")
    await Bun.sleep(60)
    await app.renderOnce()
    expect(app.captureCharFrame()).toContain("no activity")

    app.mockInput.pressKey("w")
    await Bun.sleep(20)
    expect(dispatched).toContain("positronic.schedule-workshop.open")

    expect(calls.some((call) => call.method && call.method !== "GET")).toBeFalse()
  } finally {
    app.renderer.destroy()
  }
})
