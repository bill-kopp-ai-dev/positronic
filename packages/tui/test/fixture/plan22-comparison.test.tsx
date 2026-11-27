/** @jsxImportSource @opentui/solid */
/**
 * Plan 22, phase 5 — the grouped history and the detailed history compared.
 *
 * The same script, the same history and the same environment, with the pilot
 * on and off: what the TUI asks for, what the server serves, what the TUI
 * keeps in memory and what it puts on the screen. The grouping is a reading
 * decision of the TUI, so the server has to see the same work in both views.
 */
import { describe, expect, test } from "bun:test"
import { mount } from "../cli/cmd/tui/sync-fixture"
import { renderHistory } from "./plan22-history"
import { tmpdir } from "./fixture"

const SESSION = "ses_plan22_compare"
const OTHER = "ses_plan22_compare_other"
const VIEWPORT = 8

type Mode = "grouped" | "detailed"

type Measurement = {
  mode: Mode
  openRequests: number
  hydrationMs: number
  pageRequests: number
  switchRequests: number
  returnRequests: number
  servedBytes: number
  windowMessages: number
  retainedMessages: number
  retainedParts: number
  retainedBytes: number
  rows: number
  frameMs: number
  scrollOffset: number
  scrollHeight: number
}

describe("plan 22 phase 5 — the two views compared", () => {
  test("the two views ask for the same window and the server serves the same work", async () => {
    const grouped = await script("grouped")
    const detailed = await script("detailed")

    // The window, the page and the session change cost the same requests in
    // both views: the grouping never reaches the server.
    expect(grouped.openRequests).toBe(detailed.openRequests)
    expect(grouped.pageRequests).toBe(detailed.pageRequests)
    expect(grouped.switchRequests).toBe(detailed.switchRequests)
    expect(grouped.returnRequests).toBe(detailed.returnRequests)
    expect(grouped.servedBytes).toBe(detailed.servedBytes)

    // And the window that comes back is the same window.
    expect(grouped.windowMessages).toBe(detailed.windowMessages)
    expect(grouped.retainedMessages).toBe(detailed.retainedMessages)
    expect(grouped.retainedParts).toBe(detailed.retainedParts)
  })

  test("the TUI keeps the same state in both views and shows fewer rows with the pilot on", async () => {
    const grouped = await script("grouped")
    const detailed = await script("detailed")

    // The state the TUI keeps is the reconciled projection: the view does not
    // add anything to it.
    expect(grouped.retainedBytes).toBe(detailed.retainedBytes)
    expect(grouped.retainedParts).toBe(detailed.retainedParts)

    // What changes is the screen: the grouped view collapses the runs of
    // tools and reasoning of every message.
    expect(detailed.rows).toBeGreaterThan(grouped.rows)

    console.log(
      "plan22 compare",
      JSON.stringify({
        detailed: {
          rows: detailed.rows,
          retainedBytes: detailed.retainedBytes,
          retainedParts: detailed.retainedParts,
          frameMs: detailed.frameMs,
          servedBytes: detailed.servedBytes,
          openRequests: detailed.openRequests,
          pageRequests: detailed.pageRequests,
          switchRequests: detailed.switchRequests,
          returnRequests: detailed.returnRequests,
          hydrationMs: detailed.hydrationMs,
          scrollOffset: detailed.scrollOffset,
          scrollHeight: detailed.scrollHeight,
        },
        grouped: {
          rows: grouped.rows,
          retainedBytes: grouped.retainedBytes,
          retainedParts: grouped.retainedParts,
          frameMs: grouped.frameMs,
          servedBytes: grouped.servedBytes,
          openRequests: grouped.openRequests,
          pageRequests: grouped.pageRequests,
          switchRequests: grouped.switchRequests,
          returnRequests: grouped.returnRequests,
          hydrationMs: grouped.hydrationMs,
          scrollOffset: grouped.scrollOffset,
          scrollHeight: grouped.scrollHeight,
        },
      }),
    )
  })

  test("the reading place of the transcript is the same in both views", async () => {
    const grouped = await script("grouped")
    const detailed = await script("detailed")

    // Both views walk to the end of the content, and the grouped one has
    // fewer lines to walk through.
    expect(detailed.scrollOffset).toBe(detailed.scrollHeight - VIEWPORT)
    expect(grouped.scrollOffset).toBe(grouped.scrollHeight - VIEWPORT)
    expect(grouped.scrollHeight).toBeLessThan(detailed.scrollHeight)
  })

  test("the pilot stays opt-in", async () => {
    await using tmp = await tmpdir()
    await Bun.write(`${tmp.path}/kv.json`, "{}")
    const { app, kv } = await mount(handler([]), tmp.path)

    try {
      // The store of the operator opens the detailed history: the grouping is
      // only there when the preference asks for it.
      expect(kv.get("grouped_history", false)).toBe(false)
    } finally {
      app.renderer.destroy()
    }
  })
})

// The script of the comparison: open a window, page it, change the session,
// come back, and read the window in the view in effect.
async function script(mode: Mode): Promise<Measurement> {
  await using tmp = await tmpdir()
  await Bun.write(`${tmp.path}/kv.json`, JSON.stringify({ grouped_history: mode === "grouped" }))
  const requests: URL[] = []
  let served = 0
  const { app, sync } = await mount(handler(requests, (bytes) => (served += bytes)), tmp.path)

  try {
    const opening = performance.now()
    await sync.session.sync(SESSION)
    const hydrationMs = performance.now() - opening
    const openRequests = requests.length

    const window = sync.data.message[SESSION] ?? []
    const parts = window.flatMap((message) => sync.data.part[message.id] ?? [])

    // The window of the view is shorter than the screen, so the reading place
    // of the transcript can be measured.
    const view = await renderHistory({ state: tmp.path, parts, height: VIEWPORT })
    const frameStart = performance.now()
    await view.app.renderOnce()
    const frameMs = performance.now() - frameStart
    const rows = view.rows()

    const scroll = view.scroll()!
    scroll.scrollBy(120)
    const scrollOffset = scroll.scrollTop
    const scrollHeight = scroll.scrollHeight

    const beforePage = requests.length
    expect(await sync.session.previous(SESSION)).toBe(true)
    const pageRequests = requests.length - beforePage

    const beforeSwitch = requests.length
    await sync.session.sync(OTHER)
    const switchRequests = requests.length - beforeSwitch

    const beforeReturn = requests.length
    await sync.session.sync(SESSION)
    const returnRequests = requests.length - beforeReturn

    const measurement: Measurement = {
      mode,
      openRequests,
      hydrationMs,
      pageRequests,
      switchRequests,
      returnRequests,
      servedBytes: served,
      windowMessages: window.length,
      retainedMessages: Object.keys(sync.data.message).length,
      retainedParts: Object.keys(sync.data.part).length,
      retainedBytes: JSON.stringify({ message: sync.data.message, part: sync.data.part }).length,
      rows,
      frameMs,
      scrollOffset,
      scrollHeight,
    }

    view.app.renderer.destroy()
    return measurement
  } finally {
    app.renderer.destroy()
  }
}

// The window of the comparison: messages that carry runs of tools, so the
// grouping has something to collapse.
function handler(requests: URL[], served?: (bytes: number) => void) {
  return (url: URL) => {
    // The V2 source of the window, so the page and the switch cost the same
    // requests on both sources.
    const v2 = url.pathname.match(/^\/api\/session\/([^/]+)\/message$/)
    if (v2) {
      requests.push(url)
      const page = url.searchParams.get("cursor")
        ? { data: [], cursor: {} }
        : { data: v2Page(), cursor: { next: "older" } }
      served?.(JSON.stringify(page).length)
      return Response.json(page)
    }
    const sessionID = url.pathname.match(/^\/session\/([^/]+)/)?.[1]
    if (!sessionID) return undefined
    if (url.pathname === `/session/${sessionID}`) {
      requests.push(url)
      return Response.json({
        id: sessionID,
        slug: sessionID,
        projectID: "proj_test",
        title: sessionID,
        time: { created: 1000, updated: 2000 },
        version: "1",
        directory: "/tmp/opencode",
      })
    }
    if (url.pathname === `/session/${sessionID}/message`) {
      requests.push(url)
      const before = url.searchParams.get("before")
      const page = before ? olderPage(sessionID) : latestPage(sessionID)
      served?.(JSON.stringify(page).length)
      return Response.json(page, { headers: { "x-next-cursor": "older" } })
    }
    if (url.pathname === `/session/${sessionID}/todo`) {
      requests.push(url)
      return Response.json([])
    }
    if (url.pathname === `/session/${sessionID}/diff`) return Response.json([])
    return undefined
  }
}

function v2Page() {
  return [
    { id: "msg_v2_0", type: "user", time: { created: 1000 }, text: "v2 hello" },
    {
      id: "msg_v2_1",
      type: "assistant",
      time: { created: 1001, completed: 1002 },
      content: [
        { type: "text", id: "txt_v2_1", text: "v2 working" },
        {
          type: "tool",
          id: "call_v2_1",
          name: "read",
          time: { created: 1001, ran: 1001, completed: 1002 },
          state: {
            status: "completed",
            input: { filePath: "note.md" },
            structured: {},
            content: [{ type: "text", text: "v2 output" }],
          },
        },
      ],
    },
  ]
}

function latestPage(sessionID: string) {
  return [
    { info: message(sessionID, "msg_0", "user", 1000), parts: [text(sessionID, "msg_0", "prt_0", "hello")] },
    {
      info: message(sessionID, "msg_1", "assistant", 1001),
      parts: [
        text(sessionID, "msg_1", "prt_1", "working"),
        tool(sessionID, "msg_1", "prt_2", "read"),
        tool(sessionID, "msg_1", "prt_3", "bash"),
      ],
    },
    { info: message(sessionID, "msg_2", "user", 1002), parts: [text(sessionID, "msg_2", "prt_4", "more")] },
    {
      info: message(sessionID, "msg_3", "assistant", 1003),
      parts: [
        text(sessionID, "msg_3", "prt_5", "working"),
        tool(sessionID, "msg_3", "prt_6", "read"),
        tool(sessionID, "msg_3", "prt_7", "bash"),
        tool(sessionID, "msg_3", "prt_8", "grep"),
      ],
    },
    { info: message(sessionID, "msg_4", "user", 1004), parts: [text(sessionID, "msg_4", "prt_9", "more")] },
    {
      info: message(sessionID, "msg_5", "assistant", 1005),
      parts: [
        text(sessionID, "msg_5", "prt_10", "working"),
        tool(sessionID, "msg_5", "prt_11", "read"),
        tool(sessionID, "msg_5", "prt_12", "bash"),
      ],
    },
  ]
}

function olderPage(sessionID: string) {
  return [
    { info: message(sessionID, "msg_old_0", "user", 900), parts: [text(sessionID, "msg_old_0", "prt_old_0", "earlier")] },
    {
      info: message(sessionID, "msg_old_1", "assistant", 901),
      parts: [text(sessionID, "msg_old_1", "prt_old_1", "earlier answer")],
    },
  ]
}

function message(sessionID: string, id: string, role: "user" | "assistant", created: number) {
  return {
    id,
    sessionID,
    role,
    time: { created, completed: created + 1 },
    agent: "build",
    model: { providerID: "openai", modelID: "fixture-mini" },
    tools: {},
  }
}

function text(sessionID: string, messageID: string, id: string, value: string) {
  return { id, sessionID, messageID, type: "text", text: value }
}

function tool(sessionID: string, messageID: string, id: string, name: string) {
  return {
    id,
    sessionID,
    messageID,
    type: "tool",
    callID: `call_${id}`,
    tool: name,
    state: {
      status: "completed",
      input: { filePath: `${id}.md` },
      output: `output of ${id}`,
      title: `${id}.md`,
      metadata: {},
      time: { start: 1000, end: 1001 },
    },
  }
}
