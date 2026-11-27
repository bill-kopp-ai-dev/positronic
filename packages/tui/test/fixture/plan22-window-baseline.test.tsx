/** @jsxImportSource @opentui/solid */
/**
 * Plan 22, phase 1 — baseline of the reconciled session window.
 *
 * The sync context hydrates a bounded window of at most 30 messages out of two
 * independent sources (legacy `/session/:id/message` and V2
 * `/api/session/:id/message`), keeps one cursor per source, and replaces the
 * visible window with the older page when the session asks for the previous
 * page. This fixture pins that behaviour over a long mixed history and
 * records the request volume, the window bound and the retention of the
 * displayed projection, so the later phases can compare the grouped history
 * against the same script.
 */
import { describe, expect, test } from "bun:test"
import type { useSync } from "../../src/context/sync"
import { json, mount, wait } from "../cli/cmd/tui/sync-fixture"
import { tmpdir } from "./fixture"

const WINDOW = 30
const SOURCE_PAGE = 15
const HISTORY = 64
const FIRST_CREATED = 1000
const SESSION_A = "ses_plan22_mixed"
const SESSION_B = "ses_plan22_other"

function created(index: number) {
  return FIRST_CREATED + index
}

function legacyMessage(sessionID: string, index: number) {
  const id = `msg_legacy_${sessionID}_${index}`
  const role = (index / 2) % 2 === 0 ? "user" : "assistant"
  const parts: Record<string, unknown>[] = [
    { id: `prt_legacy_${sessionID}_${index}_text`, sessionID, messageID: id, type: "text", text: `legacy ${role} ${index}` },
  ]
  if (role === "assistant") {
    parts.push({
      id: `prt_legacy_${sessionID}_${index}_tool`,
      sessionID,
      messageID: id,
      type: "tool",
      callID: `call_legacy_${sessionID}_${index}`,
      tool: "read",
      state: {
        status: "completed",
        input: { filePath: `note-${index}.md` },
        output: `legacy output ${index}`,
        title: `note-${index}.md`,
        time: { start: created(index), end: created(index) + 1 },
      },
    })
  }
  return {
    info: {
      id,
      sessionID,
      role,
      time: { created: created(index) },
      agent: "build",
      model: { providerID: "openai", modelID: "fixture-mini" },
      tools: {},
    },
    parts,
  }
}

function v2Message(sessionID: string, index: number) {
  const id = `msg_v2_${sessionID}_${index}`
  const role = ((index - 1) / 2) % 2 === 0 ? "assistant" : "user"
  const content: Record<string, unknown>[] = []
  if (role === "user") {
    return { id, type: "user", time: { created: created(index) }, text: `v2 user ${index}` }
  }
  content.push({ type: "text", id: `txt_v2_${sessionID}_${index}`, text: `v2 assistant ${index}` })
  content.push({
    type: "reasoning",
    id: `rsn_v2_${sessionID}_${index}`,
    text: `v2 reasoning ${index}`,
    time: { created: { epochMillis: created(index) }, completed: { epochMillis: created(index) + 1 } },
  })
  content.push({
    type: "tool",
    id: `call_v2_${sessionID}_${index}`,
    name: "read",
    time: { created: created(index), ran: created(index), completed: created(index) + 1 },
    state: {
      status: "completed",
      input: { filePath: `note-${index}.md` },
      structured: {},
      content: [{ type: "text", text: `v2 output ${index}` }],
    },
  })
  return { id, type: "assistant", time: { created: created(index) }, content }
}

function legacyPage(sessionID: string, from: number, to: number) {
  return Array.from({ length: (to - from) / 2 + 1 }, (_, index) => legacyMessage(sessionID, from + index * 2))
}

function v2Page(sessionID: string, from: number, to: number) {
  return Array.from({ length: (to - from) / 2 + 1 }, (_, index) => v2Message(sessionID, from + index * 2))
}

// The latest page of each source holds the newest half of that source, so the
// merged window reaches the 30 message bound without gaps. The older page
// holds the previous half of each source and replaces the window when the
// session asks for the previous page.
function handler(sessionIDs: string[], requests: URL[]) {
  return (url: URL) => {
    const sessionID = sessionIDs.find((candidate) => url.pathname.includes(`/session/${candidate}`))
    if (!sessionID) return undefined
    if (url.pathname === `/session/${sessionID}`) {
      requests.push(url)
      return json({
        id: sessionID,
        slug: sessionID,
        projectID: "proj_test",
        title: sessionID,
        time: { created: FIRST_CREATED, updated: FIRST_CREATED + HISTORY },
        version: "1",
        directory: "/tmp/opencode",
      })
    }
    if (url.pathname === `/session/${sessionID}/message`) {
      requests.push(url)
      const before = url.searchParams.get("before")
      if (before === "legacy-older")
        return json(legacyPage(sessionID, 4, 32), { headers: { "x-next-cursor": "legacy-oldest" } })
      if (before === "legacy-oldest") return json(legacyPage(sessionID, 0, 2))
      return json(legacyPage(sessionID, 34, 62), { headers: { "x-next-cursor": "legacy-older" } })
    }
    if (url.pathname === `/api/session/${sessionID}/message`) {
      requests.push(url)
      const cursor = url.searchParams.get("cursor")
      if (cursor === "v2-older")
        return json({ data: v2Page(sessionID, 5, 33), cursor: { next: "v2-oldest" } })
      if (cursor === "v2-oldest") return json({ data: v2Page(sessionID, 1, 3), cursor: {} })
      return json({ data: v2Page(sessionID, 35, 63), cursor: { next: "v2-older" } })
    }
    if (url.pathname === `/session/${sessionID}/todo`) {
      requests.push(url)
      return json([])
    }
    if (url.pathname === `/session/${sessionID}/diff`) return json([])
    return undefined
  }
}

// The session route reads the reconciled projection of the visible window:
// the message list of the window plus the parts of each displayed message.
function projection(sync: ReturnType<typeof useSync>, sessionID: string) {
  const messages = sync.data.message[sessionID] ?? []
  return messages.map((message) => ({ info: message, parts: sync.data.part[message.id] ?? [] }))
}

describe("plan 22 phase 1 — reconciled window baseline", () => {
  test("a long mixed history hydrates into a bounded 30 message window", async () => {
    await using tmp = await tmpdir()
    await Bun.write(`${tmp.path}/kv.json`, "{}")
    const requests: URL[] = []
    const { app, sync } = await mount(handler([SESSION_A], requests), tmp.path)

    try {
      const started = Date.now()
      await sync.session.sync(SESSION_A)
      const elapsed = Date.now() - started

      const legacy = requests.filter((url) => url.pathname === `/session/${SESSION_A}/message`)
      const v2 = requests.filter((url) => url.pathname === `/api/session/${SESSION_A}/message`)
      expect(legacy.at(0)?.searchParams.get("limit")).toBe(String(SOURCE_PAGE))
      expect(v2.at(0)?.searchParams.get("limit")).toBe(String(SOURCE_PAGE))
      expect(requests).toHaveLength(4)

      const window = sync.data.message[SESSION_A] ?? []
      expect(window).toHaveLength(WINDOW)
      expect(window.map((message) => message.time.created)).toEqual(
        Array.from({ length: WINDOW }, (_, index) => created(34 + index)),
      )
      expect(window.filter((message) => message.id.startsWith("msg_legacy_"))).toHaveLength(15)
      expect(window.filter((message) => message.id.startsWith("msg_v2_"))).toHaveLength(15)
      expect(Object.keys(sync.data.part)).toHaveLength(WINDOW)
      expect(window.every((message) => (sync.data.part[message.id] ?? []).length > 0)).toBe(true)

      const displayed = projection(sync, SESSION_A)
      expect(displayed).toHaveLength(WINDOW)
      expect(displayed.map((row) => row.info.id)).toEqual(window.map((message) => message.id))
      expect(displayed.flatMap((row) => row.parts.map((part) => part.type))).toContain("reasoning")
      expect(displayed.flatMap((row) => row.parts.map((part) => part.type))).toContain("tool")

      console.log(
        "plan22 baseline hydrate",
        JSON.stringify({
          requests: requests.length,
          window: window.length,
          parts: Object.keys(sync.data.part).length,
          oldest: created(34),
          newest: created(63),
          elapsedMs: elapsed,
        }),
      )
    } finally {
      app.renderer.destroy()
    }
  })

  test("the previous page replaces the visible window", async () => {
    await using tmp = await tmpdir()
    await Bun.write(`${tmp.path}/kv.json`, "{}")
    const requests: URL[] = []
    const { app, sync } = await mount(handler([SESSION_A], requests), tmp.path)

    try {
      await sync.session.sync(SESSION_A)
      const before = requests.length
      const started = Date.now()
      await expect(sync.session.previous(SESSION_A)).resolves.toBe(true)
      const elapsed = Date.now() - started

      const page = requests.slice(before)
      expect(page).toHaveLength(2)
      expect(page.find((url) => url.pathname === `/session/${SESSION_A}/message`)?.searchParams.get("before")).toBe(
        "legacy-older",
      )
      expect(
        page.find((url) => url.pathname === `/api/session/${SESSION_A}/message`)?.searchParams.get("cursor"),
      ).toBe("v2-older")
      expect(page.every((url) => url.searchParams.get("limit") === String(SOURCE_PAGE))).toBe(true)

      const window = sync.data.message[SESSION_A] ?? []
      expect(window).toHaveLength(WINDOW)
      expect(window.map((message) => message.time.created)).toEqual(
        Array.from({ length: WINDOW }, (_, index) => created(4 + index)),
      )
      expect(Object.keys(sync.data.part)).toHaveLength(WINDOW)
      expect(Object.keys(sync.data.part).some((id) => id === `msg_legacy_${SESSION_A}_34`)).toBe(false)

      console.log(
        "plan22 baseline paginate",
        JSON.stringify({
          requests: page.length,
          window: window.length,
          parts: Object.keys(sync.data.part).length,
          oldest: created(4),
          newest: created(33),
          elapsedMs: elapsed,
        }),
      )

      await expect(sync.session.previous(SESSION_A)).resolves.toBe(true)
      expect(sync.data.message[SESSION_A] ?? []).toHaveLength(4)
      await expect(sync.session.previous(SESSION_A)).resolves.toBe(false)
    } finally {
      app.renderer.destroy()
    }
  })

  test("streaming appends to the window and keeps the bound", async () => {
    await using tmp = await tmpdir()
    await Bun.write(`${tmp.path}/kv.json`, "{}")
    const requests: URL[] = []
    const { app, emit, sync } = await mount(handler([SESSION_A], requests), tmp.path)

    try {
      await sync.session.sync(SESSION_A)
      const before = requests.length
      emit({
        directory: "/tmp/opencode",
        project: "proj_test",
        payload: {
          id: "evt_step_started",
          type: "session.next.step.started",
          properties: {
            timestamp: created(64),
            sessionID: SESSION_A,
            assistantMessageID: "msg_live_assistant",
            agent: "build",
            model: { id: "fixture-mini", providerID: "openai" },
          },
        },
      })
      emit({
        directory: "/tmp/opencode",
        project: "proj_test",
        payload: {
          id: "evt_text_started",
          type: "session.next.text.started",
          properties: {
            timestamp: created(64),
            sessionID: SESSION_A,
            assistantMessageID: "msg_live_assistant",
            textID: "txt_live",
          },
        },
      })
      emit({
        directory: "/tmp/opencode",
        project: "proj_test",
        payload: {
          id: "evt_text_delta",
          type: "session.next.text.delta",
          properties: {
            timestamp: created(64),
            sessionID: SESSION_A,
            assistantMessageID: "msg_live_assistant",
            textID: "txt_live",
            delta: "live answer",
          },
        },
      })
      await wait(() =>
        sync.data.message[SESSION_A]?.some((message) => message.id === "msg_live_assistant"),
      )
      await wait(() => (sync.data.part["msg_live_assistant"] ?? []).length > 0)

      const window = sync.data.message[SESSION_A] ?? []
      expect(window).toHaveLength(WINDOW)
      expect(window.at(-1)?.id).toBe("msg_live_assistant")
      expect(window.at(0)?.time.created).toBe(created(35))
      expect(Object.keys(sync.data.part)).toHaveLength(WINDOW)
      expect(sync.data.part["msg_live_assistant"]?.[0]).toMatchObject({ type: "text", text: "live answer" })
      expect(requests.length).toBe(before)

      console.log(
        "plan22 baseline stream",
        JSON.stringify({
          requests: requests.length - before,
          window: window.length,
          parts: Object.keys(sync.data.part).length,
          oldest: created(35),
          newest: created(64),
        }),
      )
    } finally {
      app.renderer.destroy()
    }
  })

  test("switching sessions keeps independent windows and does not refetch", async () => {
    await using tmp = await tmpdir()
    await Bun.write(`${tmp.path}/kv.json`, "{}")
    const requests: URL[] = []
    const { app, sync } = await mount(handler([SESSION_A, SESSION_B], requests), tmp.path)

    try {
      await sync.session.sync(SESSION_A)
      const afterFirst = requests.length
      await sync.session.sync(SESSION_B)
      const afterSecond = requests.length
      await sync.session.sync(SESSION_A)
      const afterReturn = requests.length

      expect(afterFirst).toBe(4)
      expect(afterSecond - afterFirst).toBe(4)
      expect(afterReturn).toBe(afterSecond)
      expect(sync.data.message[SESSION_A]).toHaveLength(WINDOW)
      expect(sync.data.message[SESSION_B]).toHaveLength(WINDOW)
      expect(Object.keys(sync.data.part)).toHaveLength(WINDOW * 2)

      console.log(
        "plan22 baseline switch",
        JSON.stringify({
          openRequests: afterFirst,
          switchRequests: afterSecond - afterFirst,
          returnRequests: afterReturn - afterSecond,
          windows: Object.keys(sync.data.message).length,
          messages: Object.values(sync.data.message).flat().length,
          parts: Object.keys(sync.data.part).length,
        }),
      )
    } finally {
      app.renderer.destroy()
    }
  })
})
