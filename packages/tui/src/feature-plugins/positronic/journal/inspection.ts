import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import type { Note } from "@positronic/journal/note"
import { batch, createEffect, createMemo, createSignal, onCleanup } from "solid-js"
import { journalApi, JournalRequestError } from "./api"
import type { createJournalNavigation } from "./navigation"

export function createJournalInspection(
  api: TuiPluginApi,
  navigation: ReturnType<typeof createJournalNavigation>,
  showingHistory: () => boolean,
  showingHealth: () => boolean = () => false,
  pollMs = 2_000,
) {
  const [stats, setStats] = createSignal<Note.StorageStats>()
  const [aging, setAging] = createSignal<Note.AgingCandidates>()
  const [error, setError] = createSignal<unknown>()
  const [agingError, setAgingError] = createSignal<unknown>()
  const [loading, setLoading] = createSignal(false)
  const [history, setHistory] = createSignal<Note.History>()
  const [historyError, setHistoryError] = createSignal<unknown>()
  const [historyLoading, setHistoryLoading] = createSignal(false)
  let healthRequest: AbortController | undefined
  let historyRequest: AbortController | undefined
  let sampled = 0
  let context = navigation.target()
  let disposed = false

  async function health(force = false, background = false) {
    if (!force && (loading() || (stats() && Date.now() - sampled < 30_000))) return
    const target = navigation.target()
    healthRequest?.abort()
    const controller = new AbortController()
    healthRequest = controller
    const current = () => !disposed && healthRequest === controller && !controller.signal.aborted && target === navigation.target()
    batch(() => {
      setLoading(true)
      if (!background) {
        setStats(undefined)
        setAging(undefined)
      }
      setError(undefined)
      setAgingError(undefined)
    })
    const results = await Promise.allSettled([
      journalApi.stats(api, target, controller.signal),
      journalApi.aging(api, target, controller.signal),
    ])
    if (!current()) return
    batch(() => {
      if (results[0].status === "fulfilled") setStats(results[0].value)
      else {
        setStats(undefined)
        setError(results[0].reason)
      }
      if (results[1].status === "fulfilled") setAging(results[1].value)
      else {
        setAging(undefined)
        setAgingError(results[1].reason)
      }
      sampled = Date.now()
      setLoading(false)
    })
  }
  async function loadHistory(cursor?: string) {
    historyRequest?.abort()
    const controller = new AbortController()
    historyRequest = controller
    const noteId = navigation.selectedID()
    const target = navigation.target()
    batch(() => {
      setHistory(undefined)
      setHistoryError(undefined)
      setHistoryLoading(!!noteId)
    })
    if (!noteId) return
    const current = () =>
      !disposed &&
      historyRequest === controller &&
      !controller.signal.aborted &&
      target === navigation.target() &&
      noteId === navigation.selectedID()
    await journalApi
      .history(api, target, noteId, cursor, controller.signal)
      .catch((cause: unknown) => {
        if (current() && cursor && cause instanceof JournalRequestError && cause.code === "cursor-stale")
          return journalApi.history(api, target, noteId, undefined, controller.signal)
        throw cause
      })
      .then(
        (value) => {
          if (current()) setHistory(value)
        },
        (cause: unknown) => {
          if (current()) setHistoryError(cause)
        },
      )
      .finally(() => {
        if (current()) setHistoryLoading(false)
      })
  }
  createEffect(() => {
    const target = navigation.target()
    if (context === target) return
    context = target
    healthRequest?.abort()
    batch(() => {
      setStats(undefined)
      setAging(undefined)
      setError(undefined)
      setAgingError(undefined)
      setLoading(false)
    })
    sampled = 0
  })
  const historyRevision = createMemo(() => {
    const detail = navigation.detail()
    return detail ? `${detail.summary.documentRevision}:${detail.management?.operationalRevision ?? ""}` : undefined
  })
  createEffect(() => {
    const show = showingHistory()
    navigation.target()
    navigation.selectedID()
    const detail = historyRevision()
    if (show && detail) void loadHistory()
    if (!detail || !show) {
      historyRequest?.abort()
      setHistory(undefined)
      setHistoryError(undefined)
    }
  })
  createEffect(() => {
    const visible = showingHealth()
    const sampledStats = stats()
    if (!visible) return
    if (!sampledStats || !(sampledStats.graphSync.pending > 0 || (sampledStats.graphSync.diagnostics?.recoverable ?? 0) > 0)) return
    const timer = setTimeout(() => { void health(true, true) }, pollMs)
    onCleanup(() => clearTimeout(timer))
  })
  onCleanup(() => {
    disposed = true
    healthRequest?.abort()
    historyRequest?.abort()
  })
  return {
    stats,
    aging,
    error,
    agingError,
    loading,
    history,
    historyError,
    historyLoading,
    health,
    nextHistory: () => {
      const cursor = history()?.nextCursor
      if (cursor) void loadHistory(cursor)
    },
    firstHistory: () => {
      void loadHistory()
    },
    invalidate: () => {
      sampled = 0
      setStats(undefined)
      setAging(undefined)
    },
  }
}
