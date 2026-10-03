/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createEffect, createResource, createSignal, For, onCleanup, Show } from "solid-js"
import { useBindings } from "../../../keymap"
import { KeyChip } from "../projects/chrome"
import { Frame, useCloseRoute } from "../projects/frame"
import { heartbeatPresets, presetHumanInterval } from "./presets"

type Definition = { id: string; everyMs: number; prompt: string; enabled: boolean; revision: number }
type Heartbeat = { heartbeat: Definition; nextRunAt: number | null; lastRunAt: number | null }
type Run = { id: string; status: string; reservedAt: number; detail: string | null }

function sessionID(api: TuiPluginApi): string | undefined {
  const value: Record<string, unknown> | undefined = "params" in api.route.current ? api.route.current.params : undefined
  return typeof value?.sessionID === "string" ? value.sessionID : undefined
}

async function request<T>(api: TuiPluginApi, path: string, init?: RequestInit): Promise<T> {
  const response = await api.request(path, init)
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}: ${await response.text()}`)
  return (await response.json()) as T
}

function ask(api: TuiPluginApi, title: string, value = ""): Promise<string | undefined> {
  return new Promise((done) => api.ui.dialog.replace(() => (
    <api.ui.DialogPrompt title={title} value={value}
      onConfirm={(text) => { done(text.trim()); api.ui.dialog.clear() }}
      onCancel={() => { done(undefined); api.ui.dialog.clear() }} />
  ), () => done(undefined)))
}

function interval(value: string): number | undefined {
  const match = /^(\d+)(ms|s|m|h|d)$/.exec(value)
  if (!match) return undefined
  const ms = Number(match[1]) * { ms: 1, s: 1000, m: 60000, h: 3600000, d: 86400000 }[match[2] as "ms" | "s" | "m" | "h" | "d"]
  return Number.isSafeInteger(ms) && ms >= 60000 ? ms : undefined
}

export function HeartbeatLayout(props: { api: TuiPluginApi }) {
  useCloseRoute(props.api)
  const [empty, setEmpty] = createSignal(false)
  return <Frame api={props.api} title="Heartbeat" keymap={empty()
    ? "s set · o OpenClaw · e Hermes · p pause · r resume · c clear · F5 refresh"
    : "s set · p pause · r resume · c clear · F5 refresh"}>
    <HeartbeatContent api={props.api} onEmptyChange={setEmpty} />
  </Frame>
}

export function HeartbeatContent(props: {
  api: TuiPluginApi
  active?: boolean
  onDialogChange?: (open: boolean) => void
  onEmptyChange?: (empty: boolean) => void
}) {
  const id = () => sessionID(props.api)
  const [notice, setNotice] = createSignal("")
  const [pending, setPending] = createSignal(false)
  const [dialogOpen, setDialogOpen] = createSignal(false)
  const [data, { refetch }] = createResource(id, async (session) => {
    const path = `/experimental/positronic/heartbeat/session/${encodeURIComponent(session)}`
    const [status, history] = await Promise.all([
      request<{ heartbeat: Heartbeat | null }>(props.api, path),
      request<{ runs: Run[] }>(props.api, `${path}/history`),
    ])
    return { heartbeat: status.heartbeat, runs: history.runs }
  })
  const presetAvailable = () => Boolean(id() && !data.loading && !data.error && data()?.heartbeat === null)
  const available = () => props.active !== false && !dialogOpen() && !pending()

  createEffect(() => props.onEmptyChange?.(presetAvailable()))
  onCleanup(() => props.onEmptyChange?.(false))

  const setDialog = (open: boolean) => {
    setDialogOpen(open)
    props.onDialogChange?.(open)
  }

  const mutate = async (method: string, suffix = "", body?: object) => {
    const session = id()
    if (!session || pending()) return
    setPending(true)
    setNotice("")
    try {
      await request(props.api, `/experimental/positronic/heartbeat/session/${encodeURIComponent(session)}${suffix}`, {
        method, ...(body ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}),
      })
      await refetch()
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : String(cause))
    } finally { setPending(false) }
  }

  const set = async (defaults?: { everyMs: number; prompt: string }, preset = false) => {
    if (!available() || (preset && !presetAvailable())) return
    const current = data()?.heartbeat?.heartbeat
    setDialog(true)
    const every = await ask(props.api, "Heartbeat interval (90s, 10m, 2h, 1d)",
      defaults ? presetHumanInterval(defaults.everyMs) : current ? presetHumanInterval(current.everyMs) : "15m")
    if (every === undefined) { setDialog(false); return }
    const everyMs = interval(every)
    if (everyMs === undefined) { setDialog(false); return setNotice("Interval must be at least 60 seconds (for example 15m).") }
    const prompt = await ask(props.api, "Recurring instruction", defaults?.prompt ?? current?.prompt ?? "")
    setDialog(false)
    if (prompt === undefined) return
    if (!prompt || prompt.length > 8000) return setNotice("Prompt must contain 1–8000 characters.")
    await mutate("PUT", "", { everyMs, prompt })
  }

  useBindings(() => !available() ? { commands: [], bindings: [] } : ({
    commands: [
      { name: "positronic.heartbeat.set", title: "Set heartbeat", category: "Positronic", run: () => set() },
      { name: "positronic.heartbeat.pause", title: "Pause heartbeat", category: "Positronic", run: () => { if (available()) void mutate("POST", "/pause") } },
      { name: "positronic.heartbeat.resume", title: "Resume heartbeat", category: "Positronic", run: () => { if (available()) void mutate("POST", "/resume") } },
      { name: "positronic.heartbeat.clear", title: "Clear heartbeat", category: "Positronic", run: () => { if (available()) void mutate("DELETE") } },
      { name: "positronic.heartbeat.refresh", title: "Refresh heartbeat", category: "Positronic", run: () => { if (available()) void refetch() } },
      ...(presetAvailable() ? heartbeatPresets.map((preset) => ({
        name: `positronic.heartbeat.preset.${preset.id}`,
        title: `Set ${preset.title} heartbeat`,
        category: "Positronic",
        run: () => set(preset, true),
      })) : []),
    ],
    bindings: [
      { key: "s", cmd: "positronic.heartbeat.set", desc: "Set/edit" },
      { key: "p", cmd: "positronic.heartbeat.pause", desc: "Pause" },
      { key: "r", cmd: "positronic.heartbeat.resume", desc: "Resume" },
      { key: "c", cmd: "positronic.heartbeat.clear", desc: "Clear" },
      { key: "f5", cmd: "positronic.heartbeat.refresh", desc: "Refresh" },
      ...(presetAvailable() ? heartbeatPresets.map((preset) => ({
        key: preset.shortcut,
        cmd: `positronic.heartbeat.preset.${preset.id}`,
        desc: preset.title,
      })) : []),
    ],
  }))

  return <box flexDirection="column" flexGrow={1}>
    <Show when={id()} fallback={<text>No active session. Open a session first.</text>}>
      <Show when={!data.loading} fallback={<text>Loading heartbeat...</text>}>
        <Show when={!data.error} fallback={<text fg="red">{String(data.error)}</text>}>
          <Show when={data()?.heartbeat} fallback={
            <Show when={presetAvailable()} fallback={
              <Show when={!data.error}>
                <text>No heartbeat configured. Press s to set one.</text>
              </Show>
            }>
              <box flexDirection="column">
                <text wrapMode="word">No heartbeat configured. Press s to set one, or choose a preset:</text>
                <For each={heartbeatPresets}>{(preset) => <box flexDirection="column" paddingTop={1}>
                  <box flexDirection="row" gap={1}>
                    <KeyChip api={props.api} label={preset.shortcut} emphasis="primary" />
                    <text fg={props.api.theme.current.primary}>{preset.title} (every {presetHumanInterval(preset.everyMs)})</text>
                  </box>
                  <text wrapMode="word" fg={props.api.theme.current.textMuted}>{preset.description}</text>
                </box>}</For>
              </box>
            </Show>
          }>
            <text>{data()!.heartbeat!.heartbeat.enabled ? "Enabled" : "Paused"} · every {data()!.heartbeat!.heartbeat.everyMs / 60000}m</text>
            <text>Next: {data()!.heartbeat!.nextRunAt ? new Date(data()!.heartbeat!.nextRunAt!).toLocaleString() : "—"}</text>
            <text>{data()!.heartbeat!.heartbeat.prompt}</text>
          </Show>
          <text>Recent runs</text>
          <For each={data()?.runs ?? []} fallback={<text>No runs recorded.</text>}>
            {(run) => <text>{new Date(run.reservedAt).toLocaleString()} · {run.status} {run.detail ?? ""}</text>}
          </For>
        </Show>
      </Show>
      <Show when={pending()}><text>Saving...</text></Show>
      <Show when={notice()}><text fg="red">{notice()}</text></Show>
    </Show>
  </box>
}
