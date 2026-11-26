/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import type { TuiPluginApi, TuiPluginMeta } from "@opencode-ai/plugin/tui"
import { createDefaultOpenTuiKeymap } from "@opentui/keymap/opentui"
import { testRender, useRenderer } from "@opentui/solid"
import { createSignal, Show, type JSX } from "solid-js"
import { OpencodeKeymapProvider } from "../../../src/keymap"
import { ScheduleWorkshopLayout } from "../../../src/feature-plugins/positronic/schedules/layout"
import { schedulesApi } from "../../../src/feature-plugins/positronic/schedules/api"
import { scheduleBindings } from "../../../src/feature-plugins/positronic/schedules/bindings"
import { ScheduleGrantsView } from "../../../src/feature-plugins/positronic/schedules/grants-view"
import { ScheduleDetail } from "../../../src/feature-plugins/positronic/schedules/detail"
import { reconcileSelection } from "../../../src/feature-plugins/positronic/schedules/reconcile"
import plugin from "../../../src/feature-plugins/positronic/routes"
import { stubPluginApi } from "./plugin-api-fixtures"
import { defaultValue } from "../../../src/config/keybind"
import { api as themeApi } from "./__fixtures__"

test("schedule route and default binding use the same command name", async () => {
  const routes: { name: string }[] = []
  let gathered: readonly string[] = []
  await using fixture = stubPluginApi({
    route: {
      current: { name: "home" },
      register(value: typeof routes) {
        routes.push(...value)
      },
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
  })
  await plugin.tui(fixture.api, undefined, {} as TuiPluginMeta)
  expect(routes.map((route) => route.name)).toContain("schedule-workshop")
  expect(gathered).toContain("positronic.schedule-workshop.open")
  expect(defaultValue("positronic_schedule")).toBe("ctrl+shift+s")
})

test("schedule API sends snapshot updates and fetches bounded history over TuiPluginApi", async () => {
  const calls: { path: string; init?: RequestInit }[] = []
  const api = {
    request: async (path: string, init?: RequestInit) => {
      calls.push({ path, init })
      return new Response(JSON.stringify({ schedule: { name: "review" }, runs: [] }), { status: 200 })
    },
  } as unknown as TuiPluginApi
  const expected = {
    schemaVersion: 1 as const,
    id: "id",
    name: "review",
    enabled: true,
    kind: "interval" as const,
    trigger: "notify_only" as const,
    prompt: "Before.",
    intervalMs: 60_000,
    createdAt: 1,
    updatedAt: 1,
  }
  await schedulesApi.update(api, "review", "After.", expected, true)
  const target = { generation: "v2" as const, sessionID: "ses_target", projectKey: "sample", projectPath: "/projects/sample" }
  await schedulesApi.updateTarget(api, "review", target, expected)
  await schedulesApi.history(api, "review")
  expect(calls[0]?.path).toBe("/experimental/positronic/schedule/review")
  expect(calls[0]?.init?.method).toBe("PUT")
  expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({ prompt: "After.", expected, confirmAuthorizationInvalidation: true })
  expect(calls[1]?.path).toBe("/experimental/positronic/schedule/review/target")
  expect(JSON.parse(String(calls[1]?.init?.body))).toEqual({ target, expected })
  expect(calls[2]?.path).toBe("/experimental/positronic/schedule/review/runs?limit=50")
})

test("schedule API sends duplicate acknowledgement on retry", async () => {
  const calls: { path: string; init?: RequestInit }[] = []
  const api = {
    request: async (path: string, init?: RequestInit) => {
      calls.push({ path, init })
      return new Response(JSON.stringify({ schedule: { name: "mail" }, run: { id: "run-1" } }), { status: 200 })
    },
  } as unknown as TuiPluginApi
  await schedulesApi.retry(api, "mail", "run-1", true)
  expect(calls[0]?.path).toBe("/experimental/positronic/schedule/mail/runs/run-1/retry")
  expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({ confirmPossibleDuplicate: true })
})

test("selection follows a schedule name when its ID changes externally", () => {
  const items = [
    {
      schedule: {
        id: "new",
        name: "review",
        enabled: true,
        kind: "interval" as const,
        trigger: "notify_only" as const,
        prompt: "Review.",
      },
    },
    {
      schedule: {
        id: "other",
        name: "other",
        enabled: true,
        kind: "once" as const,
        trigger: "notify_only" as const,
        prompt: "Other.",
      },
    },
  ]
  expect(reconcileSelection(items, { id: "old", name: "review" }, 1)?.schedule.id).toBe("new")
})

test("schedule keys are inactive in heartbeat and modal modes", () => {
  expect(scheduleBindings("browse", "schedules").some((entry) => entry.cmd.endsWith(".pause"))).toBeTrue()
  expect(scheduleBindings("browse", "schedules").some((entry) => entry.key === "a" && entry.cmd.endsWith(".grants"))).toBeTrue()
  expect(scheduleBindings("browse", "schedules").some((entry) => entry.key === "n" || entry.cmd.endsWith(".create"))).toBeFalse()
  expect(scheduleBindings("browse", "schedules").some((entry) => entry.key === "shift+r" && entry.cmd.endsWith(".retryBlocked"))).toBeTrue()
  expect(scheduleBindings("browse", "schedules").some((entry) => entry.key === "o" && entry.cmd.endsWith(".prompt"))).toBeTrue()
  expect(scheduleBindings("browse", "schedules").some((entry) => entry.key === "e" && entry.cmd.endsWith(".edit"))).toBeTrue()
  expect(scheduleBindings("browse", "heartbeats").some((entry) => entry.cmd.endsWith(".pause"))).toBeFalse()
  expect(scheduleBindings("dialog", "schedules")).toEqual([])
  expect(scheduleBindings("edit", "schedules")).toEqual([])
  expect(scheduleBindings("grants-view", "schedules").map((entry) => entry.key)).toEqual(["escape", "ctrl+c", "q"])
  expect(scheduleBindings("grants-view", "schedules").every((entry) => entry.cmd.endsWith(".cancelGrantsView"))).toBeTrue()
  expect(scheduleBindings("confirm-delete", "schedules").some((entry) => entry.cmd.endsWith(".confirmDelete"))).toBeTrue()
  expect(scheduleBindings("confirm-delete", "schedules").find((entry) => entry.cmd.endsWith(".cancelDelete"))?.key.split(",").map((k) => k.trim())).toEqual([
    "escape",
    "ctrl+c",
    "q",
  ])
  expect(scheduleBindings("confirm-delete", "schedules").some((entry) => entry.cmd.endsWith(".pause"))).toBeFalse()
  expect(scheduleBindings("confirm-delete", "schedules").some((entry) => entry.cmd.endsWith(".edit"))).toBeFalse()
  expect(scheduleBindings("browse", "heartbeats").some((entry) => entry.key.includes("escape"))).toBeTrue()
})

test("stored grants panel distinguishes grants, empty state, loading, and read errors", async () => {
  const schedule = {
    schemaVersion: 1 as const,
    id: "id",
    name: "first",
    enabled: true,
    kind: "interval" as const,
    trigger: "wake_session" as const,
    prompt: "Review.",
    intervalMs: 60_000,
    grants: [{ permission: "agentmail_send_email", pattern: "*@example.com" }],
    createdAt: 1,
    updatedAt: 1,
  }
  const loaded = await testRender(() => <ScheduleGrantsView api={themeApi} name="first" compact={false} loading={false} schedule={schedule} />, { width: 110, height: 32 })
  try {
    await loaded.renderOnce()
    expect(loaded.captureCharFrame()).toContain("agentmail_send_email → *@example.com")
    expect(loaded.captureCharFrame()).toContain("positronic schedule authorize first")
    expect(loaded.captureCharFrame()).toContain("--revoke")
  } finally {
    loaded.renderer.destroy()
  }
  const empty = await testRender(() => <ScheduleGrantsView api={themeApi} name="first" compact={true} loading={false} schedule={{ ...schedule, grants: [] }} />, { width: 70, height: 32 })
  try {
    await empty.renderOnce()
    expect(empty.captureCharFrame()).toContain("No grants stored.")
  } finally {
    empty.renderer.destroy()
  }
  const loading = await testRender(() => <ScheduleGrantsView api={themeApi} name="first" compact={false} loading={true} schedule={schedule} />, { width: 110, height: 32 })
  try {
    await loading.renderOnce()
    expect(loading.captureCharFrame()).toContain("Loading stored grants...")
    expect(loading.captureCharFrame()).not.toContain("agentmail_send_email →")
  } finally {
    loading.renderer.destroy()
  }
  const failed = await testRender(() => <ScheduleGrantsView api={themeApi} name="first" compact={false} loading={false} error="read failed" />, { width: 110, height: 32 })
  try {
    await failed.renderOnce()
    expect(failed.captureCharFrame()).toContain("Unable to load grants: read failed")
    expect(failed.captureCharFrame()).not.toContain("No grants stored.")
  } finally {
    failed.renderer.destroy()
  }
})

test("schedule detail shows stale approval and the reauthorization step", async () => {
  const schedule = {
    schemaVersion: 1 as const,
    id: "id",
    name: "mail",
    enabled: true,
    kind: "once" as const,
    trigger: "wake_session" as const,
    prompt: "Send the revised message.",
    runAt: 1_800_000_000_000,
    grants: [{ permission: "agentmail_mail_send_email", pattern: "to=recipient@example.com" }],
    approvalFingerprint: "old",
    createdAt: 1,
    updatedAt: 2,
  }
  const app = await testRender(() => <ScheduleDetail
    api={themeApi}
    selected={{ schedule }}
    read={{ schedule, authorization: "approval-stale" }}
    tab="definition"
    onTab={() => {}}
    runsLoading={false}
  />, { width: 110, height: 32 })
  try {
    await app.renderOnce()
    expect(app.captureCharFrame()).toContain("Authorization: approval-stale")
    expect(app.captureCharFrame()).toContain("reauthorize in the CLI")
  } finally {
    app.renderer.destroy()
  }
})

test("schedule detail shows a stale fixed shell and its run history", async () => {
  const schedule = {
    schemaVersion: 1 as const,
    id: "id",
    name: "fixture-report",
    enabled: true,
    kind: "once" as const,
    trigger: "fixed_shell" as const,
    action: "shell" as const,
    prompt: "",
    command: "printf ready",
    shell: "/bin/sh",
    projectKey: "fixture",
    projectPath: "/projects/fixture",
    location: "local",
    directory: "/tmp/fixture",
    deadlineMs: 60_000,
    directoryIdentity: "1:2",
    runAt: 1_800_000_000_000,
    approvalFingerprint: "old",
    createdAt: 1,
    updatedAt: 2,
  }
  const definition = await testRender(() => <ScheduleDetail
    api={themeApi}
    selected={{ schedule }}
    read={{ schedule, authorization: "approval-stale" }}
    tab="definition"
    onTab={() => {}}
    runsLoading={false}
  />, { width: 120, height: 40 })
  try {
    await definition.renderOnce()
    const frame = definition.captureCharFrame()
    expect(frame).toContain("will not spawn")
    expect(frame).toContain("printf ready")
    expect(frame).toContain("Authorization: approval-stale")
  } finally {
    definition.renderer.destroy()
  }
  const runs = await testRender(() => <ScheduleDetail
    api={themeApi}
    selected={{ schedule }}
    read={{ schedule, authorization: "approval-stale" }}
    tab="runs"
    onTab={() => {}}
    runsLoading={false}
    runs={{ runs: [
      { id: "run-overlap", scheduleID: "id", startedAt: 10, status: "skipped", attempts: 1, detail: "overlap: run-active" },
      { id: "run-exit", scheduleID: "id", startedAt: 20, status: "failed", attempts: 1, detail: "shell error exit 3 reason exit\nhi" },
      { id: "run-uncertain", scheduleID: "id", startedAt: 30, status: "uncertain", attempts: 1, detail: "shell uncertain reason restart\nA execução pode ter tido efeito e não será relançada." },
    ] }}
  />, { width: 120, height: 40 })
  try {
    await runs.renderOnce()
    const frame = runs.captureCharFrame()
    expect(frame).toContain("overlap: run-active")
    expect(frame).toContain("exit 3")
    expect(frame).toContain("não será relançada")
    expect(frame).toContain("positronic schedule cancel fixture-report")
  } finally {
    runs.renderer.destroy()
  }
})

test("grants view refetches the selected schedule, ignores selection clicks, and closes without mutations", async () => {
  const calls: { path: string; method?: string }[] = []
  let keymap: ReturnType<typeof createDefaultOpenTuiKeymap> | undefined
  const schedules = ["first", "second"].map((name, index) => ({
    schemaVersion: 1 as const,
    id: `id-${index}`,
    name,
    enabled: true,
    kind: "interval" as const,
    trigger: "wake_session" as const,
    prompt: "Review.",
    intervalMs: 60_000,
    grants: index === 0 ? [{ permission: "agentmail_send_email", pattern: "*@example.com" }] : [],
    createdAt: 1,
    updatedAt: 1,
  }))
  function Harness() {
    const renderer = useRenderer()
    keymap = createDefaultOpenTuiKeymap(renderer)
    const api = {
      ...themeApi,
      renderer,
      route: { current: { name: "schedule-workshop", params: {} }, navigate() {} },
      request: async (path: string, init?: RequestInit) => {
        calls.push({ path, method: init?.method })
        const schedule = schedules.find((item) => path.endsWith(`/${item.name}`))
        return new Response(JSON.stringify(schedule ? { schedule } : { schedules: schedules.map((item) => ({ schedule: item })) }), { status: 200 })
      },
    } as unknown as TuiPluginApi
    return <OpencodeKeymapProvider keymap={keymap}><ScheduleWorkshopLayout api={api} /></OpencodeKeymapProvider>
  }
  const app = await testRender(() => <Harness />, { width: 110, height: 32 })
  try {
    await Bun.sleep(30)
    await app.renderOnce()
    app.mockInput.pressKey("n")
    app.mockInput.pressKey("a")
    await Bun.sleep(30)
    await app.renderOnce()
    expect(app.captureCharFrame()).toContain("agentmail_send_email → *@example.com")
    expect(calls.filter((call) => call.path.endsWith("/first"))).toHaveLength(2)
    expect(keymap?.getActiveKeys({ includeMetadata: true }).map((entry) => entry.display)).toContain("q")
    expect(keymap?.hasPendingSequence()).toBeFalse()
    app.mockInput.pressEscape()
    await Bun.sleep(100)
    await app.renderOnce()
    expect(app.captureCharFrame()).not.toContain("╭─ Stored grants")
    app.mockInput.pressKey("a")
    await Bun.sleep(30)
    await app.renderOnce()
    const frame = app.captureCharFrame().split("\n")
    const row = frame.findIndex((line) => line.includes("● second"))
    expect(row).toBeGreaterThan(-1)
    await app.mockMouse.click(frame[row].indexOf("● second") + 2, row)
    app.mockInput.pressArrow("down")
    await app.renderOnce()
    expect(app.captureCharFrame()).toContain("agentmail_send_email → *@example.com")
    app.mockInput.pressCtrlC()
    await Bun.sleep(15)
    await app.renderOnce()
    expect(app.captureCharFrame()).not.toContain("╭─ Stored grants")
    await app.mockMouse.click(frame[row].indexOf("● second") + 2, row)
    await Bun.sleep(15)
    await app.renderOnce()
    expect(calls.some((call) => call.path.endsWith("/second"))).toBeTrue()
    app.mockInput.pressKey("a")
    await Bun.sleep(30)
    await app.renderOnce()
    expect(app.captureCharFrame()).toContain("No grants stored.")
    app.mockInput.pressKey("q")
    await Bun.sleep(15)
    await app.renderOnce()
    expect(app.captureCharFrame()).not.toContain("╭─ Stored grants")
    expect(calls.some((call) => call.method === "PUT" || call.method === "POST")).toBeFalse()
  } finally {
    app.renderer.destroy()
  }
})

test("grants key has no effect without a selected schedule", async () => {
  function Harness() {
    const renderer = useRenderer()
    const keymap = createDefaultOpenTuiKeymap(renderer)
    const api = {
      ...themeApi,
      renderer,
      route: { current: { name: "schedule-workshop", params: {} }, navigate() {} },
      request: async () => new Response(JSON.stringify({ schedules: [] }), { status: 200 }),
    } as unknown as TuiPluginApi
    return <OpencodeKeymapProvider keymap={keymap}><ScheduleWorkshopLayout api={api} /></OpencodeKeymapProvider>
  }
  const app = await testRender(() => <Harness />, { width: 110, height: 32 })
  try {
    await Bun.sleep(30)
    app.mockInput.pressKey("a")
    await app.renderOnce()
    expect(app.captureCharFrame()).toContain("No schedules yet.")
    expect(app.captureCharFrame()).not.toContain("Stored grants")
  } finally {
    app.renderer.destroy()
  }
})

test("grants view shows a failed refetch instead of stale grants and remains closable", async () => {
  const calls: { path: string; method?: string }[] = []
  function Harness() {
    const renderer = useRenderer()
    const keymap = createDefaultOpenTuiKeymap(renderer)
    const schedule = {
      schemaVersion: 1,
      id: "id",
      name: "first",
      enabled: true,
      kind: "interval",
      trigger: "wake_session",
      prompt: "Review.",
      intervalMs: 60_000,
      grants: [{ permission: "agentmail_send_email", pattern: "*" }],
      createdAt: 1,
      updatedAt: 1,
    }
    const api = {
      ...themeApi,
      renderer,
      route: { current: { name: "schedule-workshop", params: {} }, navigate() {} },
      request: async (path: string, init?: RequestInit) => {
        calls.push({ path, method: init?.method })
        if (path.endsWith("/first") && calls.filter((call) => call.path.endsWith("/first")).length > 1)
          return new Response("read failed", { status: 500 })
        return new Response(JSON.stringify(path.endsWith("/first") ? { schedule } : { schedules: [{ schedule }] }), { status: 200 })
      },
    } as unknown as TuiPluginApi
    return <OpencodeKeymapProvider keymap={keymap}><ScheduleWorkshopLayout api={api} /></OpencodeKeymapProvider>
  }
  const app = await testRender(() => <Harness />, { width: 110, height: 32 })
  try {
    await Bun.sleep(30)
    app.mockInput.pressKey("a")
    await Bun.sleep(30)
    await app.renderOnce()
    expect(app.captureCharFrame()).toContain("Unable to load grants")
    expect(app.captureCharFrame()).not.toContain("agentmail_send_email → *")
    expect(app.captureCharFrame()).not.toContain("No grants stored.")
    app.mockInput.pressKey("q")
    await Bun.sleep(15)
    await app.renderOnce()
    expect(app.captureCharFrame()).not.toContain("╭─ Stored grants")
    expect(calls.some((call) => call.method === "PUT")).toBeFalse()
  } finally {
    app.renderer.destroy()
  }
})

test("workshop presets stay inside the Heartbeats browse tab and outside help", async () => {
  const prompts: { value: string; onCancel: () => void }[] = []
  function Harness() {
    const renderer = useRenderer()
    const keymap = createDefaultOpenTuiKeymap(renderer)
    const [dialog, setDialog] = createSignal<(() => JSX.Element)>()
    const api = {
      ...themeApi,
      renderer,
      route: { current: { name: "schedule-workshop", params: { sessionID: "ses_abc" } }, navigate() {} },
      request: async (path: string) => new Response(JSON.stringify(
        path.includes("/heartbeat")
          ? path.endsWith("/history") ? { runs: [] } : { heartbeat: null }
          : { schedules: [] },
      ), { status: 200 }),
      ui: { dialog: {
        replace(render: () => JSX.Element) { setDialog(() => render) },
        clear() { setDialog(undefined) },
      }, DialogPrompt: (props: { value: string; onCancel: () => void }) => {
        prompts.push(props)
        return <text>Prompt</text>
      } },
    } as unknown as TuiPluginApi
    return <OpencodeKeymapProvider keymap={keymap}>
      <ScheduleWorkshopLayout api={api} />
      <Show when={dialog()}>{(render) => render()()}</Show>
    </OpencodeKeymapProvider>
  }
  const app = await testRender(() => <Harness />, { width: 110, height: 32 })
  try {
    await Bun.sleep(30)
    app.mockInput.pressKey("2")
    await Bun.sleep(30)
    await app.renderOnce()
    expect(app.captureCharFrame()).toContain("OpenClaw (every 30m)")
    expect(app.captureCharFrame()).toContain("o OpenClaw")
    app.mockInput.pressKey("o")
    await Bun.sleep(10)
    expect(prompts[0]?.value).toBe("30m")
    app.mockInput.pressKey("1")
    await Bun.sleep(10)
    expect(app.captureCharFrame()).toContain("Heartbeats")
    prompts[0].onCancel()
    await Bun.sleep(10)
    app.mockInput.pressKey("1")
    await Bun.sleep(10)
    await app.renderOnce()
    expect(app.captureCharFrame()).toContain("SCHEDULES")
    app.mockInput.pressKey("o")
    await Bun.sleep(10)
    expect(prompts).toHaveLength(1)
    app.mockInput.pressKey("2")
    await Bun.sleep(10)
    app.mockInput.pressKey("?")
    await Bun.sleep(10)
    await app.renderOnce()
    expect(app.captureCharFrame()).toContain("KEYBOARD SHORTCUTS")
    app.mockInput.pressKey("o")
    await Bun.sleep(10)
    expect(prompts).toHaveLength(1)
    app.mockInput.pressKey("1")
    await Bun.sleep(10)
    await app.renderOnce()
    expect(app.captureCharFrame()).toContain("Schedule Workshop › Heartbeats")
  } finally {
    app.renderer.destroy()
  }
})

test("workshop renders schedules and heartbeat fallback in one frame", async () => {
  const calls: string[] = []
  let keymap: ReturnType<typeof createDefaultOpenTuiKeymap> | undefined
  function Harness() {
    const renderer = useRenderer()
    keymap = createDefaultOpenTuiKeymap(renderer)
    const api = {
      ...themeApi,
      theme: { current: { ...themeApi.theme.current, background: "#000000" } },
      renderer,
      route: { current: { name: "schedule-workshop", params: {} }, navigate() {} },
      request: async (path: string) => {
        calls.push(path)
        if (path.startsWith("/experimental/positronic/heartbeat"))
          return new Response(JSON.stringify(path.endsWith("/history") ? { runs: [] } : { heartbeat: null }), { status: 200 })
        const schedule = {
          schemaVersion: 1,
          id: "schedule-1",
          name: "review",
          enabled: true,
          kind: "interval",
          trigger: "notify_only",
          prompt: "Review notes.",
          intervalMs: 60_000,
          createdAt: 1,
          updatedAt: 1,
        }
        const body = path.includes("/runs?")
          ? { runs: [] }
          : path.endsWith("/review") || path.endsWith("/pause") || path.endsWith("/resume")
            ? { schedule }
            : { schedules: [{ schedule, nextRunAt: 60_001 }] }
        return new Response(JSON.stringify(body), { status: 200 })
      },
    } as unknown as TuiPluginApi
    return (
      <OpencodeKeymapProvider keymap={keymap}>
        <ScheduleWorkshopLayout api={api} />
      </OpencodeKeymapProvider>
    )
  }
  const app = await testRender(() => <Harness />, { width: 110, height: 32 })
  try {
    await Bun.sleep(30)
    await app.renderOnce()
    expect(app.captureCharFrame()).toContain("review")
    expect(app.captureCharFrame()).toContain("SCHEDULES")
    app.mockInput.pressKey("p")
    await Bun.sleep(20)
    expect(calls).toContain("/experimental/positronic/schedule/review/pause")
    app.mockInput.pressKey("r")
    await Bun.sleep(20)
    expect(calls).toContain("/experimental/positronic/schedule/review/resume")
    app.mockInput.pressKey("h")
    await Bun.sleep(20)
    expect(calls).toContain("/experimental/positronic/schedule/review/runs?limit=50")
    app.mockInput.pressKey("2")
    await Bun.sleep(20)
    await app.renderOnce()
    expect(app.captureCharFrame()).toContain("No heartbeat configured")
    expect(calls.some((path) => path.includes("/heartbeat"))).toBeTrue()
    expect(app.captureCharFrame().split("❮ Schedule Workshop").length - 1).toBe(1)
  } finally {
    app.renderer.destroy()
  }
})

test("confirm-delete renders the typed-phrase dialog and keeps the destructive key disabled until the phrase matches", async () => {
  const calls: string[] = []
  let keymap: ReturnType<typeof createDefaultOpenTuiKeymap> | undefined
  function Harness() {
    const renderer = useRenderer()
    keymap = createDefaultOpenTuiKeymap(renderer)
    const api = {
      ...themeApi,
      renderer,
      route: { current: { name: "schedule-workshop", params: {} }, navigate() {} },
      request: async (path: string) => {
        calls.push(path)
        if (path.startsWith("/experimental/positronic/heartbeat")) {
          return new Response(JSON.stringify(path.endsWith("/history") ? { runs: [] } : { heartbeat: null }), { status: 200 })
        }
        const schedule = {
          schemaVersion: 1,
          id: "sched-1",
          name: "email-willkopp",
          enabled: true,
          kind: "once",
          trigger: "wake_session",
          prompt: "Send email.",
          runAt: 1,
          createdAt: 1,
          updatedAt: 1,
        }
        return new Response(JSON.stringify({ schedules: [{ schedule }] }), { status: 200 })
      },
    } as unknown as TuiPluginApi
    return (
      <OpencodeKeymapProvider keymap={keymap}>
        <ScheduleWorkshopLayout api={api} />
      </OpencodeKeymapProvider>
    )
  }
  const app = await testRender(() => <Harness />, { width: 110, height: 32 })
  try {
    await Bun.sleep(30)
    await app.renderOnce()
    expect(app.captureCharFrame()).toContain("email-willkopp")

    // press 'x' → switches into confirm-delete mode and shows the phrase
    app.mockInput.pressKey("x")
    await Bun.sleep(20)
    await app.renderOnce()
    const frame = app.captureCharFrame()
    expect(frame).toContain("Delete schedule?")
    expect(frame).toContain("email-willkopp")
    expect(frame).toContain("Type exactly: delete email-willkopp")
    expect(frame).toContain("↵ disabled")
    expect(frame).toContain("Type 'delete <name>' to confirm")

    // only the LIST call was made — no DELETE was sent yet because the
// confirmation input has not matched the typed phrase
    expect(calls).toContain("/experimental/positronic/schedule")
    expect(calls.filter((c) => c === "/experimental/positronic/schedule/email-willkopp").length).toBe(1) // the GET for the detail view
  } finally {
    app.renderer.destroy()
  }
})
