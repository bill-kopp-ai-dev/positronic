import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createSignal } from "solid-js"
import { McpInventoryRequestError, readMcpInventory, type McpInventoryPage } from "./mcp-api"

const TERMINAL = new Set(["unauthorized", "forbidden", "missing", "malformed"])

export type McpStatsControllerOptions = {
  intervalMs?: number
  backoffMs?: number
  setTimer?: (fn: () => void, ms: number) => unknown
  clearTimer?: (handle: unknown) => void
}

export function createMcpStatsController(api: TuiPluginApi, options: McpStatsControllerOptions = {}) {
  const intervalMs = options.intervalMs ?? 5000
  const backoffMs = options.backoffMs ?? 10_000
  const setTimer = options.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms))
  const clearTimer = options.clearTimer ?? ((handle: unknown) => clearTimeout(handle as ReturnType<typeof setTimeout>))
  const [page, setPage] = createSignal<McpInventoryPage>()
  const [error, setError] = createSignal<string>()
  const [busy, setBusy] = createSignal(false)
  const [paused, setPaused] = createSignal(false)
  const [selected, setSelected] = createSignal<string>()
  const [detailOpen, setDetailOpen] = createSignal(false)
  let active = false
  let pending = false
  let sequence = 0
  let offset = 0
  let timer: unknown
  let request: AbortController | undefined

  function schedule(delay: number) {
    clearTimer(timer)
    if (!active || paused()) return
    timer = setTimer(() => {
      timer = undefined
      void refresh()
    }, delay)
  }

  function cancelPending() {
    sequence++
    const current = request
    request = undefined
    pending = false
    setBusy(false)
    current?.abort()
  }

  async function refresh(manual = false) {
    if (!active) return
    if (paused() && !manual) return
    if (pending) {
      if (!manual) return
      cancelPending()
    }
    pending = true
    setBusy(true)
    const current = ++sequence
    const own = new AbortController()
    request = own
    try {
      const result = await readMcpInventory(api, offset, own.signal)
      if (!active || sequence !== current) return
      setPage(result)
      setError(undefined)
      if (!result.rows.some((row) => row.key === selected())) setSelected(result.rows[0]?.key)
      schedule(intervalMs)
    } catch (cause) {
      if (!active || sequence !== current) return
      setError(cause instanceof Error ? cause.message : "Unable to read MCP status")
      const reason = cause instanceof McpInventoryRequestError ? cause.reason : "http"
      if (!TERMINAL.has(reason) && !paused()) schedule(backoffMs)
    } finally {
      if (request === own) {
        pending = false
        setBusy(false)
        request = undefined
      }
    }
  }

  return {
    page,
    error,
    busy,
    paused,
    selected,
    detailOpen,
    row: () => page()?.rows.find((row) => row.key === selected()),
    start() {
      if (active) return
      active = true
      setPaused(false)
      void refresh()
    },
    stop() {
      active = false
      setPaused(false)
      clearTimer(timer)
      timer = undefined
      cancelPending()
    },
    pause() {
      if (paused()) return
      setPaused(true)
      clearTimer(timer)
      timer = undefined
      cancelPending()
    },
    resume() {
      if (!paused()) return
      setPaused(false)
      if (active) void refresh()
    },
    refreshNow() {
      clearTimer(timer)
      timer = undefined
      void refresh(true)
    },
    select(key: string) {
      if (selected() === key) return
      setSelected(key)
      setDetailOpen(false)
    },
    toggleDetail() {
      setDetailOpen((value) => !value)
    },
    closeDetail() {
      setDetailOpen(false)
    },
    move(delta: number) {
      const rows = page()?.rows ?? []
      const index = rows.findIndex((row) => row.key === selected())
      const next = rows[index + delta]
      if (next) this.select(next.key)
    },
    nextPage() {
      if (!page() || offset + page()!.limit >= page()!.total) return
      offset += page()!.limit
      setSelected(undefined)
      setDetailOpen(false)
      this.refreshNow()
    },
    previousPage() {
      if (offset === 0 || !page()) return
      offset = Math.max(0, offset - page()!.limit)
      setSelected(undefined)
      setDetailOpen(false)
      this.refreshNow()
    },
  }
}

export type McpStatsController = ReturnType<typeof createMcpStatsController>
