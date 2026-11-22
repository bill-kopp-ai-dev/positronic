import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createSignal } from "solid-js"
import { measureProjectInventory, readProjectInventory, type ProjectInventoryPage, type ProjectMeasurement } from "./projects-api"

export function createProjectStatsController(api: TuiPluginApi) {
  const [page, setPage] = createSignal<ProjectInventoryPage>()
  const [error, setError] = createSignal<string>()
  const [busy, setBusy] = createSignal(false)
  const [selected, setSelected] = createSignal<string>()
  const [results, setResults] = createSignal<Record<string, ProjectMeasurement>>({})
  const [detailOpen, setDetailOpen] = createSignal(false)
  let active = false
  let visit = 0
  let sequence = 0
  let pending = false
  let offset = 0
  let request: AbortController | undefined
  let measurementRequest: AbortController | undefined

  function cancel() {
    sequence++
    request?.abort()
    request = undefined
    pending = false
    setBusy(false)
  }

  async function load() {
    if (!active || pending) return
    pending = true
    setBusy(true)
    const current = ++sequence
    const controller = new AbortController()
    request = controller
    try {
      const result = await readProjectInventory(api, offset, controller.signal)
      if (!active || current !== sequence) return
      setPage(result)
      setError(undefined)
      if (!result.items.some((item) => item.projectKey === selected()))
        setSelected(result.effectiveProjectKey ?? result.items[0]?.projectKey)
    } catch (cause) {
      if (!active || current !== sequence) return
      setError(cause instanceof Error ? cause.message : "Unable to read project inventory")
    } finally {
      if (request === controller) {
        pending = false
        request = undefined
        setBusy(false)
      }
    }
  }

  return {
    page,
    error,
    busy,
    selected,
    detailOpen,
    measurement: () => {
      const key = selected()
      return key ? results()[key] : undefined
    },
    result: (projectKey: string) => results()[projectKey],
    selectedItem: () => page()?.items.find((item) => item.projectKey === selected()),
    start() {
      active = true
      void load()
    },
    stop() {
      active = false
      visit++
      cancel()
      measurementRequest?.abort()
      measurementRequest = undefined
      setResults({})
    },
    refresh() {
      cancel()
      if (active) void load()
    },
    select(projectKey: string) {
      if (selected() === projectKey) return
      const listPending = request !== undefined
      if (listPending) cancel()
      setSelected(projectKey)
      setDetailOpen(false)
      if (listPending && active) void load()
    },
    move(delta: number) {
      const items = page()?.items ?? []
      const index = items.findIndex((item) => item.projectKey === selected())
      const next = items[index + delta]
      if (next) this.select(next.projectKey)
    },
    async measure() {
      const projectKey = selected()
      if (!active || !projectKey || pending) return
      if (request) {
        sequence++
        request.abort()
        request = undefined
      }
      pending = true
      setBusy(true)
      setDetailOpen(true)
      const generation = visit
      const controller = new AbortController()
      measurementRequest = controller
      try {
        const value = await measureProjectInventory(api, projectKey, controller.signal)
        if (!active || generation !== visit) return
        setResults({ ...results(), [projectKey]: value })
        if (selected() === projectKey)
          setError(value.status === "busy" ? "Another project measurement is in progress" : undefined)
      } catch (cause) {
        if (!active || generation !== visit) return
        setError(cause instanceof Error ? cause.message : "Unable to measure project inventory")
      } finally {
        if (measurementRequest === controller) {
          pending = false
          measurementRequest = undefined
          setBusy(false)
        }
      }
    },
    toggleDetail() {
      setDetailOpen((value) => !value)
    },
    closeDetail() {
      setDetailOpen(false)
    },
    nextPage() {
      if (!page() || offset + page()!.limit >= page()!.total) return
      offset += page()!.limit
      setSelected(undefined)
      cancel()
      if (active) void load()
    },
    previousPage() {
      if (offset === 0 || !page()) return
      offset = Math.max(0, offset - page()!.limit)
      setSelected(undefined)
      cancel()
      if (active) void load()
    },
  }
}

export type ProjectStatsController = ReturnType<typeof createProjectStatsController>
