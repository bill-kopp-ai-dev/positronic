import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createSignal } from "solid-js"
import { AgentStatsRequestError, readAgentStats, type AgentStatsSnapshot } from "./api"

export type AgentStatsSample = {
  /** Monotonic instant the sample was received, in milliseconds. */
  at: number
  bytes: number
}

export type AgentStatsControllerOptions = {
  intervalMs?: number
  maxSamples?: number
  backoffMs?: number
  ttlMs?: number
  now?: () => number
  setTimer?: (fn: () => void, ms: number) => unknown
  clearTimer?: (handle: unknown) => void
  rss?: () => number | undefined
}

const EVENT_COUNTERS = ["high", "max", "oom", "oomKill"] as const

/**
 * Owns the sampling lifecycle of the agent tab: one request in flight, the
 * next tick scheduled only after the previous sample settles, a bounded
 * series, and a generation that resets the series whenever the measured group
 * or the server changes.
 */
export function createAgentStatsController(api: TuiPluginApi, options: AgentStatsControllerOptions = {}) {
  const intervalMs = options.intervalMs ?? 2000
  const maxSamples = options.maxSamples ?? 150
  const backoffMs = options.backoffMs ?? 30_000
  const ttlMs = options.ttlMs ?? 5 * 60 * 1000
  const now = options.now ?? (() => performance.now())
  const setTimer = options.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms))
  const clearTimer = options.clearTimer ?? ((handle: unknown) => clearTimeout(handle as never))
  const rss = options.rss ?? (() => process.memoryUsage.rss())

  const [snapshot, setSnapshot] = createSignal<AgentStatsSnapshot>()
  const [stale, setStale] = createSignal(false)
  const [error, setError] = createSignal<string>()
  const [paused, setPaused] = createSignal(false)
  const [series, setSeries] = createSignal<AgentStatsSample[]>([])
  const [generation, setGeneration] = createSignal<string>()
  const [eventDelta, setEventDelta] = createSignal<Record<string, number>>({})
  const [tuiRss, setTuiRss] = createSignal<number>()
  const [receivedAt, setReceivedAt] = createSignal<number>()

  let running = false
  let pending = false
  let failures = 0
  let sequence = 0
  let timer: unknown
  let controller: AbortController | undefined
  let baseline: Record<string, number> = {}

  function schedule(ms: number) {
    if (!running) return
    clearTimer(timer)
    timer = setTimer(() => {
      timer = undefined
      void cycle()
    }, ms)
  }

  function publish(next: AgentStatsSnapshot) {
    const at = now()
    setSnapshot(next)
    setStale(false)
    setError(undefined)
    setTuiRss(rss())
    setReceivedAt(at)
    if (generation() !== next.generation) {
      setGeneration(next.generation)
      setSeries([])
      baseline = {}
      setEventDelta({})
    }
    if (next.metrics.current !== undefined) {
      const cutoff = at - ttlMs
      setSeries((points) =>
        [...points.filter((point) => point.at >= cutoff), { at, bytes: next.metrics.current! }].slice(-maxSamples),
      )
    }
    const delta: Record<string, number> = {}
    for (const counter of EVENT_COUNTERS) {
      const value = next.events[counter]
      if (value === undefined) continue
      const base = baseline[counter]
      if (base === undefined) {
        baseline[counter] = value
        delta[counter] = 0
        continue
      }
      delta[counter] = value - base
    }
    setEventDelta(delta)
  }

  async function cycle() {
    if (!running) return
    if (pending) {
      schedule(intervalMs)
      return
    }
    pending = true
    const request = ++sequence
    controller = new AbortController()
    try {
      const next = await readAgentStats(api, controller.signal)
      if (!running || request !== sequence) return
      publish(next)
      failures = 0
      schedule(intervalMs)
    } catch (cause) {
      if (!running || request !== sequence) return
      failures++
      setStale(true)
      setError(cause instanceof AgentStatsRequestError ? cause.message : "Unable to read agent stats. Retrying")
      schedule(Math.min(intervalMs * 2 ** failures, backoffMs))
    } finally {
      pending = false
      controller = undefined
    }
  }

  return {
    snapshot,
    stale,
    error,
    paused,
    series,
    generation,
    eventDelta,
    tuiRss,
    receivedAt,
    /** Age of the last accepted sample, measured on the client monotonic clock. */
    age: () => (receivedAt() === undefined ? undefined : now() - receivedAt()!),
    observedMax: () => {
      const points = series()
      if (!points.length) return undefined
      return points.reduce((highest, point) => Math.max(highest, point.bytes), 0)
    },
    start() {
      if (running) return
      running = true
      void cycle()
    },
    stop() {
      running = false
      clearTimer(timer)
      timer = undefined
      controller?.abort()
      controller = undefined
      sequence++
    },
    refresh() {
      clearTimer(timer)
      timer = undefined
      void cycle()
    },
    pause() {
      if (paused()) return
      setPaused(true)
      clearTimer(timer)
      timer = undefined
    },
    resume() {
      if (!paused()) return
      setPaused(false)
      void cycle()
    },
  }
}

export type AgentStatsController = ReturnType<typeof createAgentStatsController>
