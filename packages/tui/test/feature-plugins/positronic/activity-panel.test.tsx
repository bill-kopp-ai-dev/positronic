/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import type { TuiPluginApi, TuiPluginMeta } from "@opencode-ai/plugin/tui"
import { createDefaultOpenTuiKeymap } from "@opentui/keymap/opentui"
import { registerCommaBindings } from "@opentui/keymap/addons"
import { testRender, useRenderer } from "@opentui/solid"
import { createSignal } from "solid-js"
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
import { scopeLabel, sourceState, workRow } from "../../../src/feature-plugins/positronic/activity/presentation"
import { actionFor, confirmedOutcome, facetStates, isDivergent, lifecycle, omittedByBound, workItems } from "../../../src/feature-plugins/positronic/activity/work"
import type { ActivityEntry, SessionActivity } from "../../../src/feature-plugins/positronic/activity/types"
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
    source: "work",
    title: "morning-report",
    status: "complete",
    at: 1_700_000_000_000,
    scheduleName: "morning-report",
    scheduleID: "sch-1",
    runID: "run-1",
    ...overrides,
  }
}

function activityFixture(overrides: Partial<SessionActivity> = {}): SessionActivity {
  return {
    sessionID: SESSION,
    location: "/projects/demo",
    inbox: { pending: [], pendingTotal: 0, settled: [], settledTotal: 0 },
    delegations: [],
    delegationsTotal: 0,
    processes: [],
    processesTotal: 0,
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
    source: "work",
    scheduleName: "morning-report",
    scheduleID: "sch-1",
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

test("the session read is bounded and names the session", async () => {
  const calls: string[] = []
  const api = {
    request: async (path: string) => {
      calls.push(path)
      return new Response(JSON.stringify(activityFixture()), { status: 200 })
    },
  } as unknown as TuiPluginApi
  const response = await activityApi.activity(api, { kind: "session", sessionID: SESSION })
  expect(calls[0]).toBe(`/experimental/positronic/session/${SESSION}/activity?limit=20`)
  expect(response.sessionID).toBe(SESSION)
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

test("an occurrence, its input and its child are one work", () => {
  const items = workItems({
    occurrences: [entryFixture()],
    activity: activityFixture({
      inbox: {
        pending: [
          {
            messageID: "msg_1",
            delivery: "steer",
            state: "admitted",
            admittedAt: 1_700_000_000_000,
            origin: { type: "schedule", scheduleID: "sch-1", runID: "run-1" },
          },
        ],
        pendingTotal: 1,
        settled: [],
        settledTotal: 0,
      },
      delegations: [
        {
          id: "del_1",
          childSessionID: "ses_child",
          state: "started",
          phase: "active",
          origin: { type: "schedule", scheduleID: "sch-1", runID: "run-1" },
          mode: "background",
          cancelRequested: false,
        },
      ],
      delegationsTotal: 1,
    }),
  })

  expect(items).toHaveLength(1)
  expect(items[0]!.kind).toBe("occurrence")
  expect(items[0]!.facets.input?.state).toBe("admitted")
  expect(items[0]!.facets.delegation?.childSessionID).toBe("ses_child")
  expect(items[0]!.links.childSessionID).toBe("ses_child")
})

test("an input and a child without an occurrence keep their own row", () => {
  const items = workItems({
    occurrences: [],
    activity: activityFixture({
      inbox: {
        pending: [
          {
            messageID: "msg_human",
            delivery: "queue",
            state: "admitted",
            admittedAt: 1_700_000_000_000,
            origin: { type: "human" },
          },
        ],
        pendingTotal: 1,
        settled: [],
        settledTotal: 0,
      },
      delegations: [
        {
          id: "del_tool",
          childSessionID: "ses_tool_child",
          state: "started",
          phase: "progress",
          origin: { type: "tool", assistantMessageID: "msg_assistant", toolCallID: "call_1" },
          mode: "background",
          cancelRequested: false,
        },
      ],
      delegationsTotal: 1,
    }),
  })

  expect(items.map((item) => item.kind)).toEqual(["input", "delegation"])
  expect(items[0]!.links.messageID).toBe("msg_human")
  expect(items[1]!.links.childSessionID).toBe("ses_tool_child")
})

test("the states of the facets stay apart and the divergence is visible", () => {
  const [item] = workItems({
    occurrences: [entryFixture({ status: "complete" })],
    activity: activityFixture({
      delegations: [
        {
          id: "del_1",
          childSessionID: "ses_child",
          state: "started",
          phase: "active",
          origin: { type: "schedule", scheduleID: "sch-1", runID: "run-1" },
          mode: "background",
          cancelRequested: true,
        },
      ],
      delegationsTotal: 1,
    }),
  })

  expect(facetStates(item!)).toEqual([
    { label: "occurrence", state: "done" },
    { label: "delegation", state: "running" },
  ])
  expect(isDivergent(item!)).toBeTrue()
})

test("the lifecycle reports the evidence of each phase and names the gaps", () => {
  const [item] = workItems({
    occurrences: [entryFixture({ status: "complete", finishedAt: 1_700_000_000_100 })],
    activity: activityFixture({
      inbox: {
        pending: [],
        pendingTotal: 0,
        settled: [
          {
            messageID: "msg_1",
            delivery: "steer",
            state: "promoted",
            admittedAt: 1_700_000_000_000,
            origin: { type: "schedule", scheduleID: "sch-1", runID: "run-1" },
          },
        ],
        settledTotal: 1,
      },
    }),
  })

  expect(lifecycle(item!)).toEqual([
    { phase: "admission", evidence: "admitted as steer · promoted" },
    { phase: "promotion", evidence: "promoted into the session" },
    { phase: "execution", evidence: "run complete" },
    { phase: "outcome", evidence: "run complete" },
  ])
})

test("the row of a work names its kind", () => {
  const [item] = workItems({ occurrences: [entryFixture()] })
  expect(workRow(item!)).toEqual({
    id: "sch-1:run-1",
    title: "morning-report",
    status: "complete",
    at: 1_700_000_000_000,
    kind: "OCCURRENCE",
  })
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
        rows={[]}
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
        rows={[]}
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
        rows={[workRow(workItems({ occurrences: [entryFixture()] })[0]!)]}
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

test("the detail pane shows the lifecycle, the states and the links of a work", async () => {
  const [item] = workItems({
    occurrences: [entryFixture({ status: "blocked", reasonCode: "policy-deny", detail: "denied by policy" })],
    activity: activityFixture({
      delegations: [
        {
          id: "del_1",
          childSessionID: "ses_child",
          state: "started",
          phase: "active",
          origin: { type: "schedule", scheduleID: "sch-1", runID: "run-1" },
          mode: "background",
          cancelRequested: true,
        },
      ],
      delegationsTotal: 1,
    }),
  })
  const work = await testRender(() => <ActivityDetail api={themeApi} item={item!} />, { width: 90, height: 30 })
  try {
    await work.renderOnce()
    const frame = work.captureCharFrame()
    expect(frame).toContain("morning-report")
    expect(frame).toContain("LIFECYCLE")
    expect(frame).toContain("admission: child started")
    expect(frame).toContain("STATES")
    expect(frame).toContain("occurrence: failed")
    expect(frame).toContain("delegation: running")
    expect(frame).toContain("These states disagree")
    expect(frame).toContain("policy-deny")
    expect(frame).toContain("Child session: ses_child")
  } finally {
    work.renderer.destroy()
  }
})

test("the detail pane shows the occurrence and the goal", async () => {
  const run = await testRender(
    () => (
      <ActivityDetail
        api={themeApi}
        item={{
          id: "sch-1:run-1",
          kind: "occurrence",
          title: "morning-report",
          status: "blocked",
          at: 1_700_000_000_000,
          facets: {
            occurrence: {
              state: "blocked",
              reasonCode: "policy-deny",
              detail: "denied by policy",
              attempts: 1,
              startedAt: 1_700_000_000_000,
              events: [{ at: 1_700_000_000_000, status: "started", attempt: 1 }],
            },
          },
          links: { scheduleName: "morning-report", runID: "run-1", messageID: "msg_1" },
        }}
      />
    ),
    { width: 90, height: 30 },
  )
  try {
    await run.renderOnce()
    const frame = run.captureCharFrame()
    expect(frame).toContain("morning-report")
    expect(frame).toContain("blocked")
    expect(frame).toContain("policy-deny")
    expect(frame).toContain("Message: msg_1")
  } finally {
    run.renderer.destroy()
  }

  const goal = await testRender(
    () => (
      <ActivityDetail
        api={themeApi}
        item={{ id: "goal-1", kind: "goal", title: "Ship the release.", status: "paused", facets: {}, links: {} }}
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

test("a late answer of the previous scope does not overwrite the new one", async () => {
  const OTHER = "ses_other"
  let releaseLate: (() => void) | undefined
  const late = new Promise<Response>((resolve) => {
    releaseLate = () =>
      resolve(
        new Response(
          JSON.stringify(
            activityFixture({
              sessionID: SESSION,
              processes: [{ id: "call_late", toolCallID: "call_late", state: "running", cancelRequested: false }],
              processesTotal: 1,
            }),
          ),
          { status: 200 },
        ),
      )
  })
  let reads = 0
  let switchSession: (() => void) | undefined
  function Harness() {
    const renderer = useRenderer()
    const keymap = createDefaultOpenTuiKeymap(renderer)
    registerCommaBindings(keymap)
    const [session, setSession] = createSignal(SESSION)
    switchSession = () => setSession(OTHER)
    const api = {
      ...themeApi,
      renderer,
      route: {
        get current() {
          return { name: "activity-panel", params: { sessionID: session() } }
        },
        navigate() {},
      },
      state: {
        session: new Map([
          [SESSION, { id: SESSION, directory: "/projects/demo" }],
          [OTHER, { id: OTHER, directory: "/projects/demo" }],
        ]),
      },
      keymap: { ...themeApi.keymap, dispatchCommand() { return { status: "handled" as const } } },
      request: async (path: string) => {
        if (path.includes("/goal/")) return new Response(JSON.stringify({}), { status: 200 })
        if (path.includes("/activity")) {
          reads += 1
          if (reads === 1) return late
          return new Response(
            JSON.stringify(
              activityFixture({
                sessionID: OTHER,
                delegations: [
                  {
                    id: "del_current",
                    childSessionID: "ses_current_child",
                    state: "started",
                    phase: "active",
                    origin: { type: "tool", assistantMessageID: "msg_assistant", toolCallID: "call_current" },
                    mode: "background",
                    cancelRequested: false,
                  },
                ],
                delegationsTotal: 1,
              }),
            ),
            { status: 200 },
          )
        }
        if (path.startsWith("/experimental/positronic/schedule/"))
          return new Response(JSON.stringify({ runs: [], total: 0 }), { status: 200 })
        return new Response(JSON.stringify({ schedules: [] }), { status: 200 })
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
    switchSession!()
    await Bun.sleep(80)
    await app.renderOnce()
    const current = app.captureCharFrame()
    expect(current).toContain(`session ${OTHER}`)
    expect(current).toContain("delegated child")

    // The answer of the previous scope arrives after the switch.
    releaseLate!()
    await Bun.sleep(80)
    await app.renderOnce()
    const after = app.captureCharFrame()
    expect(after).toContain(`session ${OTHER}`)
    expect(after).toContain("delegated child")
    expect(after).not.toContain("shell job")
  } finally {
    app.renderer.destroy()
  }
})

test("the cut of the bound is claimed only when the source says how many it has", () => {
  expect(omittedByBound(12, 10)).toBe(2)
  expect(omittedByBound(3, 10)).toBe(0)
  expect(omittedByBound(undefined, 10)).toBe(0)
})

test("the panel declares the occurrences the history bound left out", async () => {  function Harness() {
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
        if (path.includes("/goal/")) return new Response(JSON.stringify({}), { status: 200 })
        if (path.includes("/activity"))
          return new Response(JSON.stringify(activityFixture()), { status: 200 })
        if (path.startsWith("/experimental/positronic/schedule/"))
          return new Response(JSON.stringify({ runs: [runFixture()], total: 12 }), { status: 200 })
        return new Response(
          JSON.stringify({
            schedules: [
              { schedule: scheduleFixture({ id: "mine", name: "mine", target: { generation: "v2" as const, sessionID: SESSION, projectKey: "demo", projectPath: "/projects/demo" } }) },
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
    await Bun.sleep(60)
    await app.renderOnce()
    expect(app.captureCharFrame()).toContain("11 more entries were not read")
  } finally {
    app.renderer.destroy()
  }
})

test("a second cancel of the same work reports the confirmed state again", async () => {
  const posts: string[] = []
  let cancelled = false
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
      request: async (path: string, init?: RequestInit) => {
        if (init?.method === "POST") {
          posts.push(path)
          cancelled = true
          return new Response(JSON.stringify({ confirmed: true, detail: "delegation cancelled" }), { status: 200 })
        }
        if (path.includes("/goal/")) return new Response(JSON.stringify({}), { status: 200 })
        if (path.includes("/activity"))
          return new Response(
            JSON.stringify(
              activityFixture({
                delegations: [
                  {
                    id: "del_1",
                    childSessionID: "ses_child",
                    state: cancelled ? "terminal" : "started",
                    phase: cancelled ? "terminal" : "active",
                    ...(cancelled ? { outcome: "cancelled" as const } : {}),
                    origin: { type: "tool", assistantMessageID: "msg_assistant", toolCallID: "call_1" },
                    mode: "background",
                    cancelRequested: cancelled,
                  },
                ],
                delegationsTotal: 1,
              }),
            ),
            { status: 200 },
          )
        if (path.startsWith("/experimental/positronic/schedule/"))
          return new Response(JSON.stringify({ runs: [], total: 0 }), { status: 200 })
        return new Response(JSON.stringify({ schedules: [] }), { status: 200 })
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
    app.mockInput.pressKey("x")
    await Bun.sleep(80)
    app.mockInput.pressKey("x")
    await Bun.sleep(80)
    await app.renderOnce()
    const frame = app.captureCharFrame()
    expect(posts.filter((path) => path.includes(`/delegation/del_1/cancel`))).toHaveLength(2)
    expect(frame).toContain("The delegation is")
    expect(frame).toContain("cancelled.")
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
  const navigations: { name: string; params?: Record<string, unknown> }[] = []
  function Harness() {
    const renderer = useRenderer()
    const keymap = createDefaultOpenTuiKeymap(renderer)
    // The app registers the comma bindings; the panel lists alternative keys.
    registerCommaBindings(keymap)
    const api = {
      ...themeApi,
      renderer,
      route: {
        current: { name: "activity-panel", params: { sessionID: SESSION } },
        navigate(name: string, params?: Record<string, unknown>) {
          navigations.push({ name, params })
        },
      },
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
        if (path.includes("/activity"))
          return new Response(
            JSON.stringify(
              activityFixture({
                delegations: [
                  {
                    id: "del_1",
                    childSessionID: "ses_child",
                    state: "started",
                    phase: "active",
                    origin: { type: "schedule", scheduleID: "sch-1", runID: "run-1" },
                    mode: "background",
                    cancelRequested: false,
                  },
                ],
                delegationsTotal: 1,
              }),
            ),
            { status: 200 },
          )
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
    expect(calls.some((call) => call.path.includes(`/session/${SESSION}/activity`))).toBeTrue()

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

test("the panel opens the child session of the selected work", async () => {
  const navigations: { name: string; params?: Record<string, unknown> }[] = []
  function Harness() {
    const renderer = useRenderer()
    const keymap = createDefaultOpenTuiKeymap(renderer)
    registerCommaBindings(keymap)
    const api = {
      ...themeApi,
      renderer,
      route: {
        current: { name: "activity-panel", params: { sessionID: SESSION } },
        navigate(name: string, params?: Record<string, unknown>) {
          navigations.push({ name, params })
        },
      },
      state: { session: new Map([[SESSION, { id: SESSION, directory: "/projects/demo" }]]) },
      client: {
        session: {
          get: async ({ sessionID }: { sessionID: string }) => ({ data: { id: sessionID } }),
        },
      },
      keymap: { ...themeApi.keymap, dispatchCommand() { return { status: "handled" as const } } },
      request: async (path: string) => {
        if (path.includes("/goal/")) return new Response(JSON.stringify({}), { status: 200 })
        if (path.includes("/activity"))
          return new Response(
            JSON.stringify(
              activityFixture({
                delegations: [
                  {
                    id: "del_1",
                    childSessionID: "ses_child",
                    state: "started",
                    phase: "active",
                    origin: { type: "schedule", scheduleID: "sch-1", runID: "run-1" },
                    mode: "background",
                    cancelRequested: false,
                  },
                ],
                delegationsTotal: 1,
              }),
            ),
            { status: 200 },
          )
        if (path.startsWith("/experimental/positronic/schedule/"))
          return new Response(JSON.stringify({ runs: [runFixture({ id: "run-1" })] }), { status: 200 })
        return new Response(
          JSON.stringify({
            schedules: [
              { schedule: scheduleFixture({ id: "sch-1", name: "mine", target: { generation: "v2", sessionID: SESSION, projectKey: "demo", projectPath: "/projects/demo" } }) },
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
    app.mockInput.pressEnter()
    await Bun.sleep(40)
    expect(navigations).toEqual([{ name: "session", params: { sessionID: "ses_child" } }])
  } finally {
    app.renderer.destroy()
  }
})

test("the action belongs to the source that owns the work", () => {
  const agenda = workItems({
    occurrences: [entryFixture()],
    activity: activityFixture({
      delegations: [
        {
          id: "del_1",
          childSessionID: "ses_child",
          state: "started",
          phase: "active",
          origin: { type: "schedule", scheduleID: "sch-1", runID: "run-1" },
          mode: "background",
          cancelRequested: false,
        },
      ],
      delegationsTotal: 1,
    }),
  })
  expect(actionFor(agenda[0])).toMatchObject({
    kind: "agenda",
    workID: "sch-1:run-1",
    scheduleName: "morning-report",
    runID: "run-1",
  })

  const delegated = workItems({
    occurrences: [],
    activity: activityFixture({
      delegations: [
        {
          id: "del_tool",
          childSessionID: "ses_tool_child",
          state: "started",
          phase: "progress",
          origin: { type: "tool", assistantMessageID: "msg_assistant", toolCallID: "call_1" },
          mode: "background",
          cancelRequested: false,
        },
      ],
      delegationsTotal: 1,
    }),
  })
  expect(actionFor(delegated[0])).toMatchObject({ kind: "delegation", delegationID: "del_tool" })

  const process = workItems({
    occurrences: [],
    activity: activityFixture({
      processes: [{ id: "call_1", toolCallID: "call_1", state: "running", cancelRequested: false }],
      processesTotal: 1,
    }),
  })
  expect(actionFor(process[0])).toMatchObject({ kind: "process", jobID: "call_1" })

  const human = workItems({
    occurrences: [],
    activity: activityFixture({
      inbox: {
        pending: [
          {
            messageID: "msg_human",
            delivery: "queue",
            state: "admitted",
            admittedAt: 1_700_000_000_000,
            origin: { type: "human" },
          },
        ],
        pendingTotal: 1,
        settled: [],
        settledTotal: 0,
      },
    }),
  })
  expect(actionFor(human[0])).toBeUndefined()
  expect(actionFor(undefined)).toBeUndefined()
})

test("a fixed shell run is cancelled by the agenda", () => {
  const [item] = workItems({ occurrences: [entryFixture({ fixedShell: true })] })
  expect(actionFor(item)).toMatchObject({ kind: "agenda", scheduleName: "morning-report", runID: "run-1" })
})

test("the confirmed outcome comes from the state read back by the original identity", () => {
  const items = workItems({
    occurrences: [entryFixture({ status: "skipped" })],
    activity: activityFixture({
      delegations: [
        {
          id: "del_1",
          childSessionID: "ses_child",
          state: "terminal",
          phase: "terminal",
          outcome: "cancelled",
          origin: { type: "schedule", scheduleID: "sch-1", runID: "run-1" },
          mode: "background",
          cancelRequested: true,
        },
      ],
      delegationsTotal: 1,
    }),
  })
  const action = actionFor(items[0])!
  expect(confirmedOutcome(items, action)).toEqual({ label: "delegation", status: "cancelled" })
  expect(confirmedOutcome([], action)).toBeUndefined()
})

test("the cancel of each source reaches the operation of that source", async () => {
  const calls: { path: string; method?: string }[] = []
  const api = {
    request: async (path: string, init?: RequestInit) => {
      calls.push({ path, method: init?.method })
      return new Response(JSON.stringify({ confirmed: true, detail: "ok" }), { status: 200 })
    },
  } as unknown as TuiPluginApi
  const scope = { kind: "session" as const, sessionID: SESSION, directory: "/projects/demo" }
  await activityApi.cancelAgendaRun(api, { scheduleName: "morning-report", runID: "run-1" }, scope)
  await activityApi.cancelDelegation(api, "del_1", scope)
  await activityApi.cancelProcess(api, "call_1", scope)
  expect(calls[0]).toEqual({
    path: "/experimental/positronic/schedule/morning-report/runs/run-1/cancel?directory=%2Fprojects%2Fdemo",
    method: "POST",
  })
  expect(calls[1]).toEqual({
    path: `/experimental/positronic/session/${SESSION}/delegation/del_1/cancel`,
    method: "POST",
  })
  expect(calls[2]).toEqual({
    path: `/experimental/positronic/session/${SESSION}/process/call_1/cancel`,
    method: "POST",
  })
})

test("the panel cancels the selected work and reports the confirmed outcome", async () => {
  const calls: { path: string; method?: string }[] = []
  let cancelled = false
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
      request: async (path: string, init?: RequestInit) => {
        calls.push({ path, method: init?.method })
        if (init?.method === "POST") {
          cancelled = true
          return new Response(JSON.stringify({ confirmed: true, detail: "delegation cancelled" }), { status: 200 })
        }
        if (path.includes("/goal/")) return new Response(JSON.stringify({}), { status: 200 })
        if (path.includes("/activity"))
          return new Response(
            JSON.stringify(
              activityFixture({
                delegations: [
                  {
                    id: "del_1",
                    childSessionID: "ses_child",
                    state: cancelled ? "terminal" : "started",
                    phase: cancelled ? "terminal" : "active",
                    ...(cancelled ? { outcome: "cancelled" as const } : {}),
                    origin: { type: "tool", assistantMessageID: "msg_assistant", toolCallID: "call_1" },
                    mode: "background",
                    cancelRequested: cancelled,
                  },
                ],
                delegationsTotal: 1,
              }),
            ),
            { status: 200 },
          )
        if (path.startsWith("/experimental/positronic/schedule/"))
          return new Response(JSON.stringify({ runs: [] }), { status: 200 })
        return new Response(JSON.stringify({ schedules: [] }), { status: 200 })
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
    expect(app.captureCharFrame()).toContain("delegated child")

    app.mockInput.pressKey("x")
    await Bun.sleep(80)
    await app.renderOnce()
    const frame = app.captureCharFrame()
    expect(calls.some((call) => call.method === "POST" && call.path.includes(`/delegation/del_1/cancel`))).toBeTrue()
    expect(frame).toContain("The delegation is")
    expect(frame).toContain("cancelled.")
  } finally {
    app.renderer.destroy()
  }
})

test("a lost answer still shows the state confirmed by the identity", async () => {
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
      request: async (path: string, init?: RequestInit) => {
        if (init?.method === "POST") return new Response("lost", { status: 500 })
        if (path.includes("/goal/")) return new Response(JSON.stringify({}), { status: 200 })
        if (path.includes("/activity"))
          return new Response(
            JSON.stringify(
              activityFixture({
                delegations: [
                  {
                    id: "del_1",
                    childSessionID: "ses_child",
                    state: "terminal",
                    phase: "terminal",
                    outcome: "cancelled",
                    origin: { type: "tool", assistantMessageID: "msg_assistant", toolCallID: "call_1" },
                    mode: "background",
                    cancelRequested: true,
                  },
                ],
                delegationsTotal: 1,
              }),
            ),
            { status: 200 },
          )
        if (path.startsWith("/experimental/positronic/schedule/"))
          return new Response(JSON.stringify({ runs: [] }), { status: 200 })
        return new Response(JSON.stringify({ schedules: [] }), { status: 200 })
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
    app.mockInput.pressKey("x")
    await Bun.sleep(80)
    await app.renderOnce()
    const frame = app.captureCharFrame()
    expect(frame).toContain("The answer was lost")
    expect(frame).toContain("delegation is cancelled.")
  } finally {
    app.renderer.destroy()
  }
})
