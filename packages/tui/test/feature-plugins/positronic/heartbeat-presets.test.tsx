/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createDefaultOpenTuiKeymap } from "@opentui/keymap/opentui"
import { testRender, useRenderer } from "@opentui/solid"
import { createSignal, Show, type JSX } from "solid-js"
import { OpencodeKeymapProvider } from "../../../src/keymap"
import { HeartbeatLayout } from "../../../src/feature-plugins/positronic/heartbeat/layout"
import { heartbeatPresets, presetHumanInterval } from "../../../src/feature-plugins/positronic/heartbeat/presets"
import { api as themeApi } from "./__fixtures__"

type Prompt = { title: string; value: string; onConfirm: (value: string) => void; onCancel: () => void }

test("heartbeat presets keep the reviewed IDs, keys, intervals, and instructions", () => {
  expect(heartbeatPresets.map(({ id, shortcut, everyMs }) => ({ id, shortcut, everyMs }))).toEqual([
    { id: "openclaw", shortcut: "o", everyMs: 1_800_000 },
    { id: "hermes-agent", shortcut: "e", everyMs: 900_000 },
  ])
  expect(heartbeatPresets[0].prompt).toContain("Read ~/.positronic/HEARTBEAT.md (if present) and MEMORY.md")
  expect(heartbeatPresets[0].prompt).toContain("reply only with HEARTBEAT_OK")
  expect(heartbeatPresets[1].prompt).toContain("Review pending subagent runs and queued cron schedules for this session")
  expect(heartbeatPresets[1].prompt).toContain("reply with HEARTBEAT_OK")
  expect(heartbeatPresets.map((preset) => presetHumanInterval(preset.everyMs))).toEqual(["30m", "15m"])
  expect(presetHumanInterval(90_000)).toBe("90s")
  expect(presetHumanInterval(60_001)).toBe("60001ms")
})

test("dedicated heartbeat route offers editable presets only for a confirmed empty session", async () => {
  const prompts: Prompt[] = []
  const writes: { everyMs: number; prompt: string }[] = []
  let heartbeat: object | null = null
  function Harness() {
    const renderer = useRenderer()
    const keymap = createDefaultOpenTuiKeymap(renderer)
    const [dialog, setDialog] = createSignal<(() => JSX.Element)>()
    const api = {
      ...themeApi,
      renderer,
      route: { current: { name: "heartbeat-monitor", params: { sessionID: "ses_abc" } }, navigate() {} },
      request: async (path: string, init?: RequestInit) => {
        if (init?.method === "PUT") {
          const body = JSON.parse(String(init.body)) as { everyMs: number; prompt: string }
          writes.push(body)
          heartbeat = { heartbeat: { id: "hb", ...body, enabled: true, revision: 1 }, nextRunAt: null, lastRunAt: null }
        }
        return new Response(JSON.stringify(path.endsWith("/history") ? { runs: [] } : { heartbeat }), { status: 200 })
      },
      ui: { dialog: {
        replace(render: () => JSX.Element) { setDialog(() => render) },
        clear() { setDialog(undefined) },
      }, DialogPrompt: (props: Prompt) => { prompts.push(props); return <text>{props.title}</text> } },
    } as unknown as TuiPluginApi
    return <OpencodeKeymapProvider keymap={keymap}>
      <HeartbeatLayout api={api} />
      <Show when={dialog()}>{(render) => render()()}</Show>
    </OpencodeKeymapProvider>
  }
  const app = await testRender(() => <Harness />, { width: 55, height: 28 })
  try {
    await Bun.sleep(30)
    await app.renderOnce()
    expect(app.captureCharFrame()).toContain("OpenClaw (every 30m)")
    expect(app.captureCharFrame()).toContain("Hermes Agent (every 15m)")
    app.mockInput.pressKey("o")
    await Bun.sleep(10)
    expect(prompts[0]).toMatchObject({ title: "Heartbeat interval (90s, 10m, 2h, 1d)", value: "30m" })
    app.mockInput.pressKey("e")
    await Bun.sleep(10)
    expect(prompts).toHaveLength(1)
    prompts[0].onConfirm("45m")
    await Bun.sleep(10)
    expect(prompts[1]).toMatchObject({ title: "Recurring instruction", value: heartbeatPresets[0].prompt })
    prompts[1].onConfirm("  Edited instruction.  ")
    await Bun.sleep(30)
    expect(writes).toEqual([{ everyMs: 2_700_000, prompt: "Edited instruction." }])
    await app.renderOnce()
    expect(app.captureCharFrame()).not.toContain("OpenClaw (every 30m)")
    expect(app.captureCharFrame()).not.toContain("o OpenClaw")
    app.mockInput.pressKey("e")
    await Bun.sleep(10)
    expect(prompts).toHaveLength(2)
    app.mockInput.pressKey("s")
    await Bun.sleep(10)
    expect(prompts[2]?.value).toBe("45m")
    prompts[2].onConfirm("45m")
    await Bun.sleep(10)
    expect(prompts[3]?.value).toBe("Edited instruction.")
    prompts[3].onCancel()
  } finally {
    app.renderer.destroy()
  }
})

test("manual editing keeps a ninety-second interval valid", async () => {
  const prompts: Prompt[] = []
  const writes: { everyMs: number; prompt: string }[] = []
  function Harness() {
    const renderer = useRenderer()
    const keymap = createDefaultOpenTuiKeymap(renderer)
    const [dialog, setDialog] = createSignal<(() => JSX.Element)>()
    const api = {
      ...themeApi,
      renderer,
      route: { current: { name: "heartbeat-monitor", params: { sessionID: "ses_abc" } }, navigate() {} },
      request: async (path: string, init?: RequestInit) => {
        if (init?.method === "PUT") writes.push(JSON.parse(String(init.body)))
        return new Response(JSON.stringify(path.endsWith("/history") ? { runs: [] } : {
          heartbeat: {
            heartbeat: { id: "hb", everyMs: 90_000, prompt: "Ninety seconds.", enabled: true, revision: 1 },
            nextRunAt: null,
            lastRunAt: null,
          },
        }), { status: 200 })
      },
      ui: { dialog: {
        replace(render: () => JSX.Element) { setDialog(() => render) },
        clear() { setDialog(undefined) },
      }, DialogPrompt: (props: Prompt) => { prompts.push(props); return <text>{props.title}</text> } },
    } as unknown as TuiPluginApi
    return <OpencodeKeymapProvider keymap={keymap}>
      <HeartbeatLayout api={api} />
      <Show when={dialog()}>{(render) => render()()}</Show>
    </OpencodeKeymapProvider>
  }
  const app = await testRender(() => <Harness />, { width: 70, height: 22 })
  try {
    await Bun.sleep(30)
    app.mockInput.pressKey("s")
    await Bun.sleep(10)
    expect(prompts[0]?.value).toBe("90s")
    prompts[0].onConfirm("90s")
    await Bun.sleep(10)
    expect(prompts[1]?.value).toBe("Ninety seconds.")
    prompts[1].onConfirm("Ninety seconds.")
    await Bun.sleep(20)
    expect(writes).toEqual([{ everyMs: 90_000, prompt: "Ninety seconds." }])
  } finally {
    app.renderer.destroy()
  }
})

test("HTTP errors never expose preset keys or the preset footer", async () => {
  const prompts: unknown[] = []
  function Harness() {
    const renderer = useRenderer()
    const keymap = createDefaultOpenTuiKeymap(renderer)
    const api = {
      ...themeApi,
      renderer,
      route: { current: { name: "heartbeat-monitor", params: { sessionID: "ses_abc" } }, navigate() {} },
      request: async (path: string) => path.endsWith("/history")
        ? new Response(JSON.stringify({ runs: [] }), { status: 200 })
        : new Response("Unavailable", { status: 503 }),
      ui: { dialog: { replace(render: () => unknown) { prompts.push(render) }, clear() {} } },
    } as unknown as TuiPluginApi
    return <OpencodeKeymapProvider keymap={keymap}><HeartbeatLayout api={api} /></OpencodeKeymapProvider>
  }
  const app = await testRender(() => <Harness />, { width: 70, height: 22 })
  try {
    await Bun.sleep(30)
    await app.renderOnce()
    expect(app.captureCharFrame()).toContain("503")
    expect(app.captureCharFrame()).not.toContain("OpenClaw")
    expect(app.captureCharFrame()).not.toContain("Press s to set one")
    app.mockInput.pressKey("o")
    await Bun.sleep(10)
    expect(prompts).toHaveLength(0)
  } finally {
    app.renderer.destroy()
  }
})

test("preset cancellation and invalid input do not write; the Hermes defaults remain available", async () => {
  const prompts: Prompt[] = []
  const writes: RequestInit[] = []
  function Harness() {
    const renderer = useRenderer()
    const keymap = createDefaultOpenTuiKeymap(renderer)
    const [dialog, setDialog] = createSignal<(() => JSX.Element)>()
    const api = {
      ...themeApi,
      renderer,
      route: { current: { name: "heartbeat-monitor", params: { sessionID: "ses_abc" } }, navigate() {} },
      request: async (path: string, init?: RequestInit) => {
        if (init?.method === "PUT") writes.push(init)
        return new Response(JSON.stringify(path.endsWith("/history") ? { runs: [] } : { heartbeat: null }), { status: 200 })
      },
      ui: { dialog: {
        replace(render: () => JSX.Element) { setDialog(() => render) },
        clear() { setDialog(undefined) },
      }, DialogPrompt: (props: Prompt) => { prompts.push(props); return <text>{props.title}</text> } },
    } as unknown as TuiPluginApi
    return <OpencodeKeymapProvider keymap={keymap}>
      <HeartbeatLayout api={api} />
      <Show when={dialog()}>{(render) => render()()}</Show>
    </OpencodeKeymapProvider>
  }
  const app = await testRender(() => <Harness />, { width: 70, height: 28 })
  try {
    await Bun.sleep(30)
    app.mockInput.pressKey("e")
    await Bun.sleep(10)
    expect(prompts[0]?.value).toBe("15m")
    prompts[0].onCancel()
    await Bun.sleep(10)
    app.mockInput.pressKey("e")
    await Bun.sleep(10)
    prompts[1].onConfirm("30s")
    await Bun.sleep(10)
    expect(writes).toHaveLength(0)
    app.mockInput.pressKey("e")
    await Bun.sleep(10)
    prompts[2].onConfirm("15m")
    await Bun.sleep(10)
    expect(prompts[3]?.value).toBe(heartbeatPresets[1].prompt)
    prompts[3].onConfirm(" ")
    await Bun.sleep(10)
    expect(writes).toHaveLength(0)
    app.mockInput.pressKey("e")
    await Bun.sleep(10)
    prompts[4].onConfirm("15m")
    await Bun.sleep(10)
    prompts[5].onCancel()
    await Bun.sleep(10)
    expect(writes).toHaveLength(0)
  } finally {
    app.renderer.destroy()
  }
})
