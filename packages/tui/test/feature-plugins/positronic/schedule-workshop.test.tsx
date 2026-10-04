/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import type { TuiPluginApi, TuiPluginMeta } from "@opencode-ai/plugin/tui"
import { createDefaultOpenTuiKeymap } from "@opentui/keymap/opentui"
import { testRender, useRenderer } from "@opentui/solid"
import { createSignal, Show, type JSX } from "solid-js"
import { OpencodeKeymapProvider } from "../../../src/keymap"
import { ScheduleWorkshopLayout } from "../../../src/feature-plugins/positronic/schedules/layout"
import { schedulesApi } from "../../../src/feature-plugins/positronic/schedules/api"
import { timingFor } from "../../../src/feature-plugins/positronic/schedules/actions"
import { scheduleBindings } from "../../../src/feature-plugins/positronic/schedules/bindings"
import { reconcileSelection } from "../../../src/feature-plugins/positronic/schedules/reconcile"
import plugin from "../../../src/feature-plugins/positronic/routes"
import { defaultValue } from "../../../src/config/keybind"
import { api as themeApi } from "./__fixtures__"

test("schedule route and default binding use the same command name", async () => {
  const routes: { name: string }[] = []
  let gathered: readonly string[] = []
  const api = {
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
  } as unknown as TuiPluginApi
  await plugin.tui(api, undefined, {} as TuiPluginMeta)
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
  await schedulesApi.update(api, "review", "After.", expected)
  await schedulesApi.history(api, "review")
  expect(calls[0]?.path).toBe("/experimental/positronic/schedule/review")
  expect(calls[0]?.init?.method).toBe("PUT")
  expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({ prompt: "After.", expected })
  expect(calls[1]?.path).toBe("/experimental/positronic/schedule/review/runs?limit=50")
})

test("schedule API requires an explicit grant update and sends duplicate acknowledgement on retry", async () => {
  const calls: { path: string; init?: RequestInit }[] = []
  const api = {
    request: async (path: string, init?: RequestInit) => {
      calls.push({ path, init })
      return new Response(JSON.stringify({ schedule: { name: "mail" }, run: { id: "run-1" } }), { status: 200 })
    },
  } as unknown as TuiPluginApi
  const expected = {
    schemaVersion: 1 as const,
    id: "id",
    name: "mail",
    enabled: true,
    kind: "once" as const,
    trigger: "wake_session" as const,
    prompt: "Send report.",
    runAt: 1,
    sessionID: "ses_1",
    createdAt: 1,
    updatedAt: 1,
  }
  await schedulesApi.authorize(api, "mail", [{ permission: "agentmail_send_email", pattern: "*" }], expected)
  await schedulesApi.retry(api, "mail", "run-1", true)
  expect(calls[0]?.path).toBe("/experimental/positronic/schedule/mail/authorization")
  expect(JSON.parse(String(calls[0]?.init?.body))).toMatchObject({ grants: [{ permission: "agentmail_send_email", pattern: "*" }], expected })
  expect(calls[1]?.path).toBe("/experimental/positronic/schedule/mail/runs/run-1/retry")
  expect(JSON.parse(String(calls[1]?.init?.body))).toEqual({ confirmPossibleDuplicate: true })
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

test("schedule keys are inactive in heartbeat and dialog modes", () => {
  expect(scheduleBindings("browse", "schedules").some((entry) => entry.cmd.endsWith(".pause"))).toBeTrue()
  expect(scheduleBindings("browse", "schedules").some((entry) => entry.key === "a" && entry.cmd.endsWith(".authorize"))).toBeTrue()
  expect(scheduleBindings("browse", "schedules").some((entry) => entry.key === "shift+r" && entry.cmd.endsWith(".retryBlocked"))).toBeTrue()
  expect(scheduleBindings("browse", "schedules").some((entry) => entry.key === "o" && entry.cmd.endsWith(".prompt"))).toBeTrue()
  expect(scheduleBindings("browse", "schedules").some((entry) => entry.key === "e" && entry.cmd.endsWith(".edit"))).toBeTrue()
  expect(scheduleBindings("browse", "heartbeats").some((entry) => entry.cmd.endsWith(".pause"))).toBeFalse()
  expect(scheduleBindings("dialog", "schedules")).toEqual([])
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

test("guided timing accepts cron, intervals, and one-time dates", () => {
  expect(timingFor("cron", "*/5 * * * *")).toEqual({ cron: "*/5 * * * *" })
  expect(timingFor("interval", "60000")).toEqual({ intervalMs: 60_000 })
  expect(timingFor("interval", "59000")).toBeUndefined()
  expect(timingFor("once", "2026-10-04T12:00:00Z")).toEqual({ runAt: Date.parse("2026-10-04T12:00:00Z") })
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
