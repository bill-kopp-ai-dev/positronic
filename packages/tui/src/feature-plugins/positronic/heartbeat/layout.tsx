/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createResource, createSignal, For, Show } from "solid-js"
import { useBindings } from "../../../keymap"
import { Frame, useCloseRoute } from "../projects/frame"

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
  const match = /^(\d+)(s|m|h|d)$/.exec(value)
  if (!match) return undefined
  const ms = Number(match[1]) * { s: 1000, m: 60000, h: 3600000, d: 86400000 }[match[2] as "s" | "m" | "h" | "d"]
  return Number.isSafeInteger(ms) && ms >= 60000 ? ms : undefined
}

export function HeartbeatLayout(props: { api: TuiPluginApi }) {
  useCloseRoute(props.api)
  return <Frame api={props.api} title="Heartbeat" keymap="s set · p pause · r resume · c clear · F5 refresh">
    <HeartbeatContent api={props.api} />
  </Frame>
}

export function HeartbeatContent(props: { api: TuiPluginApi; active?: boolean; onDialogChange?: (open: boolean) => void }) {
  const id = () => sessionID(props.api)
  const [notice, setNotice] = createSignal("")
  const [pending, setPending] = createSignal(false)
  const [data, { refetch }] = createResource(id, async (session) => {
    const path = `/experimental/positronic/heartbeat/session/${encodeURIComponent(session)}`
    const [status, history] = await Promise.all([
      request<{ heartbeat: Heartbeat | null }>(props.api, path),
      request<{ runs: Run[] }>(props.api, `${path}/history`),
    ])
    return { heartbeat: status.heartbeat, runs: history.runs }
  })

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

  const set = async () => {
    const current = data()?.heartbeat?.heartbeat
    props.onDialogChange?.(true)
    const every = await ask(props.api, "Heartbeat interval (90s, 10m, 2h, 1d)", current ? `${current.everyMs / 60000}m` : "15m")
    if (every === undefined) { props.onDialogChange?.(false); return }
    const everyMs = interval(every)
    if (everyMs === undefined) { props.onDialogChange?.(false); return setNotice("Interval must be at least 60 seconds (for example 15m).") }
    const prompt = await ask(props.api, "Recurring instruction", current?.prompt ?? "")
    props.onDialogChange?.(false)
    if (prompt === undefined) return
    if (!prompt || prompt.length > 8000) return setNotice("Prompt must contain 1–8000 characters.")
    await mutate("PUT", "", { everyMs, prompt })
  }

  useBindings(() => props.active === false ? { commands: [], bindings: [] } : ({
    commands: [
      { name: "positronic.heartbeat.set", title: "Set heartbeat", category: "Positronic", run: set },
      { name: "positronic.heartbeat.pause", title: "Pause heartbeat", category: "Positronic", run: () => mutate("POST", "/pause") },
      { name: "positronic.heartbeat.resume", title: "Resume heartbeat", category: "Positronic", run: () => mutate("POST", "/resume") },
      { name: "positronic.heartbeat.clear", title: "Clear heartbeat", category: "Positronic", run: () => mutate("DELETE") },
      { name: "positronic.heartbeat.refresh", title: "Refresh heartbeat", category: "Positronic", run: () => refetch() },
    ],
    bindings: [
      { key: "s", cmd: "positronic.heartbeat.set", desc: "Set/edit" },
      { key: "p", cmd: "positronic.heartbeat.pause", desc: "Pause" },
      { key: "r", cmd: "positronic.heartbeat.resume", desc: "Resume" },
      { key: "c", cmd: "positronic.heartbeat.clear", desc: "Clear" },
      { key: "f5", cmd: "positronic.heartbeat.refresh", desc: "Refresh" },
    ],
  }))

  return <box flexDirection="column" flexGrow={1}>
    <Show when={id()} fallback={<text>No active session. Open a session first.</text>}>
      <Show when={!data.loading} fallback={<text>Loading heartbeat...</text>}>
        <Show when={!data.error} fallback={<text fg="red">{String(data.error)}</text>}>
          <Show when={data()?.heartbeat} fallback={<text>No heartbeat configured. Press s to set one.</text>}>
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
