/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { testRender } from "@opentui/solid"
import { createJournalNavigation } from "../../../src/feature-plugins/positronic/journal/navigation"
import { journalApi, JournalRequestError } from "../../../src/feature-plugins/positronic/journal/api"
import { sanitize } from "../../../src/feature-plugins/positronic/journal/presentation"
import { JournalFixtures } from "./journal-fixtures"

async function mount(request: TuiPluginApi["request"], pollMs?: number) {
  let navigation: ReturnType<typeof createJournalNavigation> | undefined
  const app = await testRender(() => {
    navigation = createJournalNavigation({ request } as TuiPluginApi, "global", pollMs)
    return <box />
  })
  if (!navigation) throw new Error("Navigation fixture missing")
  return { app, navigation }
}

test("pages and every filter/search are sent to the server; cache holds one page and identity survives refresh", async () => {
  const queries: URL[] = []
  const notes = Array.from({ length: 51 }, (_, index) => JournalFixtures.summary(index))
  let stale = false
  const { app, navigation } = await mount(async (path) => {
    const url = new URL(path, "http://journal.test")
    if (!url.search) return Response.json(JournalFixtures.detail(notes[Number(url.pathname.split("-").at(-1))]))
    queries.push(url)
    if (stale && url.searchParams.has("cursor")) {
      stale = false
      return Response.json({ reason: "conflict", code: "cursor-stale" }, { status: 409 })
    }
    if (url.searchParams.get("text")) return Response.json(JournalFixtures.page([notes[50]]))
    const next = url.searchParams.has("cursor")
    return Response.json({
      ...JournalFixtures.page(next ? [notes[50]] : notes.slice(0, 50), next ? undefined : "page-2"),
      total: 51,
    })
  })
  try {
    await JournalFixtures.until(() => navigation.detail()?.summary.noteId === "note-0")
    expect(navigation.page()?.items).toHaveLength(50)
    navigation.next()
    await JournalFixtures.until(() => navigation.detail()?.summary.noteId === "note-50")
    expect(navigation.page()?.items).toHaveLength(1)
    expect(navigation.position()).toBe(2)
    stale = true
    navigation.refresh()
    await JournalFixtures.until(() => !navigation.loading() && navigation.detail()?.summary.noteId === "note-50")
    expect(navigation.notice()).toContain("Cursor expired")
    navigation.first()
    await JournalFixtures.until(() => !navigation.loading() && navigation.detail()?.summary.noteId === "note-0")
    stale = true
    navigation.next()
    await JournalFixtures.until(() => !navigation.loading() && navigation.detail()?.summary.noteId === "note-0")
    expect(navigation.position()).toBe(1)
    navigation.setText("only-on-last-page")
    await JournalFixtures.until(() => queries.at(-1)?.pathname.endsWith("/search") === true && !navigation.loading())
    expect(queries.at(-1)?.searchParams.get("text")).toBe("only-on-last-page")
    expect(queries.at(-1)?.searchParams.has("cursor")).toBe(false)
    expect(navigation.position()).toBe(1)
    for (const [filter, key, value] of [
      ["Cold", "lifecycle", "cold"],
      ["Protected", "protected", "true"],
      ["Pending Review", "reviewStatus", "pending"],
      ["Archived", "archive", "true"],
    ] as const) {
      navigation.setFilter(filter)
      await JournalFixtures.until(() => queries.at(-1)?.searchParams.get(key) === value && !navigation.loading())
      expect(queries.at(-1)?.searchParams.has("cursor")).toBe(false)
    }
  } finally {
    app.renderer.destroy()
  }
})

test("late list/detail responses cannot replace a new target or selection, even when transport ignores abort", async () => {
  const pending: { path: string; signal?: AbortSignal | null; resolve: (response: Response) => void }[] = []
  const { app, navigation } = await mount(
    (path, init) => new Promise<Response>((resolve) => pending.push({ path, signal: init?.signal, resolve })),
  )
  try {
    await JournalFixtures.until(() => pending.length === 1)
    navigation.setTarget("project-b")
    await JournalFixtures.until(() => pending.length === 2)
    expect(pending[0].signal?.aborted).toBe(true)
    pending[1].resolve(Response.json(JournalFixtures.page([JournalFixtures.summary(1), JournalFixtures.summary(2)])))
    await JournalFixtures.until(() => pending.length === 3)
    navigation.select("note-2")
    await JournalFixtures.until(() => pending.length === 4)
    expect(pending[2].signal?.aborted).toBe(true)
    pending[3].resolve(Response.json(JournalFixtures.detail(JournalFixtures.summary(2))))
    await JournalFixtures.until(() => navigation.detail()?.summary.noteId === "note-2")
    pending[0].resolve(Response.json(JournalFixtures.page()))
    pending[2].resolve(Response.json(JournalFixtures.detail(JournalFixtures.summary(1))))
    await new Promise<void>((resolve) => setTimeout(resolve, 20))
    expect(navigation.target()).toBe("project-b")
    expect(navigation.page()?.items[0].noteId).toBe("note-1")
    expect(navigation.selectedID()).toBe("note-2")
    expect(navigation.detail()?.summary.noteId).toBe("note-2")
  } finally {
    app.renderer.destroy()
  }
  expect(pending.every((item) => item.signal?.aborted)).toBe(true)
})

test("failed refresh clears previously readable data after revocation", async () => {
  let denied = false
  const { app, navigation } = await mount(async (path) =>
    denied
      ? Response.json({ reason: "forbidden", code: "read-denied" }, { status: 403 })
      : Response.json(path.includes("?") ? JournalFixtures.page() : JournalFixtures.detail()),
  )
  try {
    await JournalFixtures.until(() => !!navigation.detail())
    denied = true
    navigation.refresh()
    expect(navigation.detail()).toBeUndefined()
    await JournalFixtures.until(() => !!navigation.error())
    expect(navigation.page()).toBeUndefined()
    expect(navigation.selectedID()).toBeUndefined()
  } finally {
    app.renderer.destroy()
  }
})

test("client validates shared schemas, response byte limits and terminal controls", async () => {
  const controller = new AbortController()
  const invalid = {
    request: async () => Response.json({ items: [{ title: "private malformed data" }] }),
  } as unknown as TuiPluginApi
  await expect(journalApi.list(invalid, "global", {}, controller.signal)).rejects.toMatchObject({
    code: "invalid-response",
  })
  const large = { request: async () => new Response(" ".repeat(256 * 1024 + 1)) } as unknown as TuiPluginApi
  await expect(journalApi.list(large, "global", {}, controller.signal)).rejects.toBeInstanceOf(JournalRequestError)
  expect(sanitize("\u001b]52;c;secret\u0007safe\u001b[31m red\u001b[0m\u009b\r\n日本語")).toBe("safe red\n日本語")
})

test("two thousand notes can be traversed with one cached page; report synthetic page latency", async () => {
  const notes = Array.from({ length: 2000 }, (_, index) => JournalFixtures.summary(index))
  const samples: number[] = []
  const { app, navigation } = await mount(async (path) => {
    const url = new URL(path, "http://journal.test")
    if (!url.search) return Response.json(JournalFixtures.detail(notes[Number(url.pathname.split("-").at(-1))]))
    const offset = Number(url.searchParams.get("cursor") ?? 0)
    return Response.json({
      ...JournalFixtures.page(notes.slice(offset, offset + 50), offset < 1950 ? String(offset + 50) : undefined),
      total: notes.length,
    })
  })
  try {
    await JournalFixtures.until(() => !!navigation.detail())
    for (let page = 1; page < 40; page++) {
      const started = performance.now()
      navigation.next()
      await JournalFixtures.until(() => navigation.detail()?.summary.noteId === `note-${page * 50}`)
      samples.push(performance.now() - started)
      expect(navigation.page()?.items).toHaveLength(50)
    }
    expect(navigation.page()?.nextCursor).toBeUndefined()
    expect(navigation.position()).toBe(40)
    const sorted = samples.toSorted((a, b) => a - b)
    console.log(
      "J-21 synthetic pagination",
      JSON.stringify({
        corpus: notes.length,
        pages: 40,
        cachedSummaries: 50,
        cachedDetails: 1,
        medianMs: Number(sorted[Math.floor(sorted.length / 2)].toFixed(2)),
        p95Ms: Number(sorted[Math.floor(sorted.length * 0.95)].toFixed(2)),
      }),
    )
  } finally {
    app.renderer.destroy()
  }
})


test("background publication updates projection without replacing content, selection or paging", async () => {
  let synced = false
  let calls = 0
  const projection = () => ({ index: "current" as const, memory: synced ? "synced" as const : "pending" as const,
    memoryDiagnostic: { state: synced ? "synced" as const : "retrying" as const, retryable: !synced } })
  const { app, navigation } = await mount(async (path) => {
    calls++
    return Response.json(path.includes("?") ? { ...JournalFixtures.page(), projectionStatus: projection() } : {
      ...JournalFixtures.managedDetail(), syncStatus: synced ? "synced" : "pending", projectionStatus: projection(),
    })
  }, 10)
  try {
    await JournalFixtures.until(() => !!navigation.detail())
    const body = navigation.detail()?.body
    const selected = navigation.selectedID()
    synced = true
    await JournalFixtures.until(() => navigation.detail()?.syncStatus === "synced")
    expect(navigation.detail()?.body).toBe(body)
    expect(navigation.selectedID()).toBe(selected)
    expect(navigation.position()).toBe(1)
    expect(navigation.page()?.projectionStatus.memory).toBe("synced")
    const stopped = calls
    await Bun.sleep(30) // Verify terminal status cancels further polling intervals.
    expect(calls).toBe(stopped)
  } finally { app.renderer.destroy() }
})

test("a late projection response cannot overwrite another selected note", async () => {
  let release: ((response: Response) => void) | undefined
  let signal: AbortSignal | null | undefined
  let reads = 0
  const initial = JournalFixtures.managedDetail()
  const pending = { ...initial, projectionStatus: { index: "current", memory: "pending", memoryDiagnostic: { state: "queued", retryable: true } } }
  const { app, navigation } = await mount(async (path, init) => {
    if (path.includes("?")) return Response.json(JournalFixtures.page([JournalFixtures.summary(), JournalFixtures.summary(1)]))
    if (path.endsWith("note-1")) return Response.json(JournalFixtures.managedDetail(JournalFixtures.summary(1)))
    if (++reads === 1) return Response.json(pending)
    signal = init?.signal
    return new Promise<Response>((resolve) => { release = resolve })
  }, 10)
  try {
    await JournalFixtures.until(() => !!release)
    navigation.select("note-1")
    expect(signal?.aborted).toBeTrue()
    release?.(Response.json({ ...initial, syncStatus: "synced" }))
    await JournalFixtures.until(() => navigation.detail()?.summary.noteId === "note-1")
    expect(navigation.detail()?.summary.noteId).toBe("note-1")
  } finally { app.renderer.destroy() }
})

test("background reauthorization failure clears previously authorized data", async () => {
  let denied = false
  const { app, navigation } = await mount(async (path) => {
    if (denied) return Response.json({ code: "read-denied" }, { status: 403 })
    return Response.json(path.includes("?") ? JournalFixtures.page() : {
      ...JournalFixtures.managedDetail(), projectionStatus: { index: "current", memory: "pending", memoryDiagnostic: { state: "queued", retryable: true } },
    })
  }, 10)
  try {
    await JournalFixtures.until(() => !!navigation.detail())
    denied = true
    await JournalFixtures.until(() => !!navigation.detailError())
    expect(navigation.detail()).toBeUndefined()
    expect(navigation.page()).toBeUndefined()
  } finally { app.renderer.destroy() }
})

test("a changed document during polling requires an explicit authorized reread", async () => {
  let changed = false
  const { app, navigation } = await mount(async (path) => Response.json(path.includes("?") ? JournalFixtures.page() : {
    ...JournalFixtures.managedDetail({ ...JournalFixtures.summary(), documentRevision: (changed ? "b" : "a").repeat(64) }),
    projectionStatus: { index: "current", memory: "pending", memoryDiagnostic: { state: "retrying", retryable: true } },
  }), 10)
  try {
    await JournalFixtures.until(() => !!navigation.detail())
    changed = true
    await JournalFixtures.until(() => !!navigation.detailError())
    expect(navigation.detail()).toBeUndefined()
    expect(navigation.notice()).toContain("F5 reload")
  } finally { app.renderer.destroy() }
})

test("disposing the route aborts an in-flight projection sample", async () => {
  let sampled = false
  let signal: AbortSignal | null | undefined
  let release: ((response: Response) => void) | undefined
  const { app } = await mount(async (path, init) => {
    if (path.includes("?")) return Response.json(JournalFixtures.page())
    if (sampled) {
      signal = init?.signal
      return new Promise<Response>((resolve) => { release = resolve })
    }
    sampled = true
    return Response.json({ ...JournalFixtures.managedDetail(), projectionStatus: { index: "current", memory: "pending",
      memoryDiagnostic: { state: "queued", retryable: true } } })
  }, 10)
  await JournalFixtures.until(() => !!release)
  app.renderer.destroy()
  expect(signal?.aborted).toBeTrue()
  release?.(Response.json(JournalFixtures.managedDetail()))
})
