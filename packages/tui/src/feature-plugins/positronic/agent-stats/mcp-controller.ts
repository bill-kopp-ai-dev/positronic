import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createSignal } from "solid-js"
import { readMcpInventory, type McpInventoryPage } from "./mcp-api"

export function createMcpStatsController(api: TuiPluginApi) {
  const [page, setPage] = createSignal<McpInventoryPage>()
  const [error, setError] = createSignal<string>()
  const [busy, setBusy] = createSignal(false)
  const [selected, setSelected] = createSignal<string>()
  let active = false
  let pending = false
  let sequence = 0
  let offset = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let request: AbortController | undefined

  function schedule(delay = 5000) {
    clearTimeout(timer)
    if (active) timer = setTimeout(() => void refresh(), delay)
  }

  async function refresh() {
    if (!active || pending) return
    pending = true
    setBusy(true)
    const current = ++sequence
    const controller = new AbortController()
    request = controller
    try {
      const result = await readMcpInventory(api, offset, controller.signal)
      if (!active || sequence !== current) return
      setPage(result)
      setError(undefined)
      if (!result.rows.some((row) => row.key === selected())) setSelected(result.rows[0]?.key)
      schedule()
    } catch (cause) {
      if (!active || sequence !== current) return
      setError(cause instanceof Error ? cause.message : "Unable to read MCP status")
      schedule(10_000)
    } finally {
      if (request === controller) {
        pending = false
        setBusy(false)
        request = undefined
      }
    }
  }

  function cancelPending() {
    sequence++
    request?.abort()
    request = undefined
    pending = false
    setBusy(false)
  }

  return {
    page,
    error,
    busy,
    selected,
    row: () => page()?.rows.find((row) => row.key === selected()),
    start() {
      if (active) return
      active = true
      void refresh()
    },
    stop() {
      active = false
      clearTimeout(timer)
      timer = undefined
      cancelPending()
    },
    refreshNow() {
      clearTimeout(timer)
      timer = undefined
      if (pending) cancelPending()
      void refresh()
    },
    select(key: string) {
      setSelected(key)
    },
    move(delta: number) {
      const rows = page()?.rows ?? []
      const index = rows.findIndex((row) => row.key === selected())
      const next = rows[index + delta]
      if (next) setSelected(next.key)
    },
    nextPage() {
      if (!page() || offset + page()!.limit >= page()!.total) return
      offset += page()!.limit
      setSelected(undefined)
      this.refreshNow()
    },
    previousPage() {
      if (offset === 0 || !page()) return
      offset = Math.max(0, offset - page()!.limit)
      setSelected(undefined)
      this.refreshNow()
    },
  }
}

export type McpStatsController = ReturnType<typeof createMcpStatsController>
