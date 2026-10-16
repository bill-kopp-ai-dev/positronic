import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { Note } from "@positronic/journal/note"
import { batch, createEffect, createSignal, onCleanup, untrack } from "solid-js"
import { journalApi, JournalRequestError, type Detail } from "./api"

export const FILTERS = ["Active", "Cold", "Protected", "Pending Review", "Archived"] as const
export type Filter = (typeof FILTERS)[number]
const filters: Record<Filter, Note.Filter> = {
  Active: { lifecycle: "active", archive: false },
  Cold: { lifecycle: "cold", archive: false },
  Protected: { protected: true, archive: false },
  "Pending Review": { reviewStatus: "pending", archive: false },
  Archived: { archive: true },
}

export function createJournalNavigation(api: TuiPluginApi, initialTarget: string, pollMs = 2_000) {
  const [target, setTarget] = createSignal(initialTarget)
  const [filter, setFilter] = createSignal<Filter>("Active")
  const [text, setText] = createSignal("")
  const [page, setPage] = createSignal<Note.Page>()
  const [selectedID, setSelectedID] = createSignal<string>()
  const [detail, setDetail] = createSignal<Detail>()
  const [loading, setLoading] = createSignal(false)
  const [detailLoading, setDetailLoading] = createSignal(false)
  const [error, setError] = createSignal<unknown>()
  const [detailError, setDetailError] = createSignal<unknown>()
  const [notice, setNotice] = createSignal("")
  const [position, setPosition] = createSignal(1)
  const [history, setHistory] = createSignal<(string | undefined)[]>([undefined])
  let listRequest: AbortController | undefined
  let detailRequest: AbortController | undefined
  let disposed = false
  let projectionRequest: AbortController | undefined
  let projectionTimer: ReturnType<typeof setTimeout> | undefined
  const recoverable = (projection?: Note.ProjectionStatus) =>
    projection?.index === "pending" || projection?.memoryDiagnostic?.retryable === true

  function stopPolling() {
    if (projectionTimer) clearTimeout(projectionTimer)
    projectionTimer = undefined
    projectionRequest?.abort()
    projectionRequest = undefined
  }

  function schedulePolling() {
    if (disposed || (!recoverable(detail()?.projectionStatus) && !recoverable(page()?.projectionStatus))) return
    if (projectionTimer) clearTimeout(projectionTimer)
    projectionTimer = setTimeout(() => {
      projectionTimer = undefined
      void pollProjection()
    }, Math.max(pollMs, Math.min(30_000,
      (detail()?.projectionStatus.memoryDiagnostic?.nextRetryAt ?? 0) - Date.now(),
    )))
  }

  async function pollProjection() {
    const previous = detail()
    const previousPage = page()
    if (disposed || !previous || !previousPage || loading() || detailLoading()) return
    const destination = target()
    const controller = new AbortController()
    projectionRequest = controller
    const current = () => !disposed && projectionRequest === controller && !controller.signal.aborted &&
      target() === destination && detail() === previous && page() === previousPage
    const query = { ...filters[filter()], ...(text() ? { text: text() } : {}), cursor: history().at(-1) }
    const results = await Promise.allSettled([
      journalApi.detail(api, destination, previous.summary.noteId, controller.signal),
      journalApi.list(api, destination, query, controller.signal),
    ])
    if (!current()) return
    const exact = results[0]
    const listed = results[1]
    if (exact.status === "rejected" || listed.status === "rejected") {
      const cause = exact.status === "rejected" ? exact.reason : listed.status === "rejected" ? listed.reason : undefined
      // Never keep previously authorized content after an unsuccessful reauthorization.
      batch(() => {
        setDetail(undefined)
        setPage(undefined)
        setDetailError(cause)
        setError(cause)
      })
      return
    }
    if (exact.value.summary.documentRevision !== previous.summary.documentRevision ||
      exact.value.management?.operationalRevision !== previous.management?.operationalRevision ||
      listed.value.generation !== previousPage.generation) {
      batch(() => {
        setDetail(undefined)
        setPage(undefined)
        setDetailError(new JournalRequestError(409, "revision-changed"))
        setNotice("Journal changed. F5 reload and review the current revision.")
      })
      return
    }
    batch(() => {
      setDetail({ ...previous, syncStatus: exact.value.syncStatus, projectionStatus: exact.value.projectionStatus,
        effectiveRights: exact.value.effectiveRights, management: exact.value.management })
      setPage({ ...previousPage, projectionStatus: listed.value.projectionStatus })
    })
    projectionRequest = undefined
    schedulePolling()
  }

  function select(noteId: string | undefined) {
    stopPolling()
    detailRequest?.abort()
    const controller = new AbortController()
    detailRequest = controller
    batch(() => {
      setSelectedID(noteId)
      setDetail(undefined)
      setDetailError(undefined)
      setDetailLoading(!!noteId)
    })
    if (!noteId) return
    const current = () => !disposed && detailRequest === controller && !controller.signal.aborted
    void journalApi
      .detail(api, target(), noteId, controller.signal)
      .then(
        (value) => {
          if (current()) {
            setDetail(value)
            schedulePolling()
          }
        },
        (cause: unknown) => {
          if (current()) setDetailError(cause)
        },
      )
      .finally(() => {
        if (current()) setDetailLoading(false)
      })
  }

  async function load(cursor?: string, preserve?: string, refresh = false) {
    const previousID = selectedID()
    let recovered = false
    stopPolling()
    listRequest?.abort()
    detailRequest?.abort()
    const controller = new AbortController()
    listRequest = controller
    const current = () => !disposed && listRequest === controller && !controller.signal.aborted
    const query = { ...filters[filter()], ...(text() ? { text: text() } : {}) }
    const destination = target()
    batch(() => {
      setLoading(true)
      setError(undefined)
      setPage(undefined)
      setDetail(undefined)
      setDetailError(undefined)
      setDetailLoading(false)
    })
    const fetch = (next?: string) => journalApi.list(api, destination, { ...query, cursor: next }, controller.signal)
    await fetch(cursor)
      .catch((cause: unknown) => {
        if (!current() || !(cause instanceof JournalRequestError) || cause.code !== "cursor-stale") throw cause
        // Reauthorize from the beginning; retain identity across a changed generation.
        recovered = true
        setHistory([undefined])
        setPosition(1)
        setNotice("Cursor expired; reloaded current notes.")
        return fetch()
      })
      .then(async (value) => {
        const retained = preserve ?? (recovered ? previousID : undefined)
        // Refresh may have invalidated the cursor. Seek the selected identity with
        // one page in memory; never retain the corpus or associate actions by index.
        const seen: string[] = []
        const generation = value.generation
        while (
          current() &&
          (refresh || recovered) &&
          retained &&
          !value.items.some((item) => item.noteId === retained) &&
          value.nextCursor
        ) {
          const next = value.nextCursor
          if (seen.includes(next)) throw new JournalRequestError(502, "invalid-response")
          seen.push(next)
          if (seen.length > 32) seen.shift()
          value = await fetch(next)
          if (!current()) return
          if (value.generation !== generation) throw new JournalRequestError(409, "cursor-stale")
          setHistory((items) => [...items, next].slice(-32))
          setPosition((number) => number + 1)
        }
        if (!current()) return
        setPage(value)
        select(value.items.find((item) => item.noteId === retained)?.noteId ?? value.items[0]?.noteId)
      })
      .catch((cause: unknown) => {
        if (!current()) return
        setSelectedID(undefined)
        setError(cause)
      })
      .finally(() => {
        if (current()) setLoading(false)
      })
  }

  createEffect(() => {
    target()
    filter()
    text()
    untrack(() => {
      batch(() => {
        setHistory([undefined])
        setPosition(1)
        setSelectedID(undefined)
        setNotice("")
      })
      void load()
    })
  })
  onCleanup(() => {
    disposed = true
    stopPolling()
    listRequest?.abort()
    detailRequest?.abort()
  })

  return {
    target,
    filter,
    text,
    page,
    selectedID,
    detail,
    loading,
    detailLoading,
    error,
    detailError,
    notice,
    position,
    setTarget,
    setFilter,
    setText,
    select,
    refresh: () => {
      void load(history().at(-1), selectedID(), true)
    },
    next() {
      const cursor = page()?.nextCursor
      if (loading() || !cursor) return
      setHistory((items) => [...items, cursor].slice(-32))
      setPosition((number) => number + 1)
      void load(cursor)
    },
    previous() {
      if (loading() || history().length < 2) return
      setHistory((items) => items.slice(0, -1))
      setPosition((number) => number - 1)
      void load(history().at(-1))
    },
    first() {
      setHistory([undefined])
      setPosition(1)
      void load(undefined, selectedID())
    },
    hasPrevious: () => history().length > 1,
  }
}
