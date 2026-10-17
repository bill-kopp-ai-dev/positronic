/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { testRender } from "@opentui/solid"
import { createJournalNavigation } from "../../../src/feature-plugins/positronic/journal/navigation"
import {
  allowed,
  createJournalActions,
  typedConfirmation,
  type Action,
} from "../../../src/feature-plugins/positronic/journal/actions"
import { JournalFixtures } from "./journal-fixtures"

async function mount(transport?: (path: string, init?: RequestInit) => Promise<Response>, pollMs?: number) {
  const calls: { path: string; method?: string; body?: Record<string, unknown>; signal?: AbortSignal | null }[] = []
  let value = JournalFixtures.managedDetail()
  let invalidations = 0
  const api = {
    async request(path: string, init?: RequestInit) {
      calls.push({
        path,
        method: init?.method,
        body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
        signal: init?.signal,
      })
      if (transport) return transport(path, init)
      if (path.endsWith("/requests"))
        return Response.json({ requestId: "signed-handle", expiresAt: Date.now() + 100_000 })
      if (init?.method === "POST") return Response.json(JournalFixtures.mutation())
      if (path.includes("operations?")) return Response.json(JournalFixtures.mutation())
      return Response.json(
        path.includes("?") ? JournalFixtures.page([value.summary, JournalFixtures.summary(1)]) : value,
      )
    },
  } as TuiPluginApi
  let navigation!: ReturnType<typeof createJournalNavigation>
  let actions!: ReturnType<typeof createJournalActions>
  const app = await testRender(() => {
    navigation = createJournalNavigation(api, "global", pollMs)
    actions = createJournalActions(api, navigation, () => invalidations++)
    return <box />
  })
  await JournalFixtures.until(() => !!navigation.detail())
  return {
    app,
    navigation,
    actions,
    calls,
    invalidations: () => invalidations,
    setDetail: (detail: typeof value) => {
      value = detail
    },
  }
}

test.each(["cool", "activate", "flag", "resolve", "protect", "unprotect", "archive", "restore"] as const)(
  "%s sends only its canonical mutation with pinned identity/revision and signed handle",
  async (action) => {
    const view = await mount()
    try {
      const detail = JournalFixtures.managedDetail({
        ...JournalFixtures.summary(),
        lifecycle: action === "activate" ? "cold" : "active",
        protected: action === "unprotect",
        archived: action === "restore",
      })
      view.setDetail(detail)
      view.navigation.refresh()
      await JournalFixtures.until(
        () => JSON.stringify(view.navigation.detail()?.summary) === JSON.stringify(detail.summary),
      )
      view.actions.begin(action)
      const dialog = view.actions.dialog()!
      expect(dialog.noteId).toBe("note-0")
      await view.actions.confirm("operator decision", typedConfirmation(dialog) ?? "", "stale")
      const mutations = view.calls.filter((call) => call.method === "POST" && !call.path.endsWith("/requests"))
      expect(mutations).toHaveLength(1)
      expect(mutations[0].body).toMatchObject({
        requestId: "signed-handle",
        expectedRevision: "a".repeat(64),
        reason: "operator decision",
      })
      expect(mutations[0].body).not.toHaveProperty("invoker")
      expect(mutations[0].body).not.toHaveProperty("input")
      const expected =
        action === "cool" || action === "activate"
          ? "lifecycle"
          : action === "protect" || action === "unprotect"
            ? "protection"
            : action === "flag"
              ? "reviews"
              : action === "resolve"
                ? `reviews/review-${"c".repeat(64)}/resolve`
                : action
      expect(mutations[0].path).toEndWith(`/global/notes/note-0/${expected}`)
      expect(view.actions.operations()[0].result?.committed).toBe(true)
      expect(view.actions.operations()[0].message).toContain("sync pending")
      expect(view.invalidations()).toBe(1)
    } finally {
      view.app.renderer.destroy()
    }
  },
)

test("protected notes remain reviewable; missing rights and archived state disable conflicting actions", () => {
  const protectedNote = JournalFixtures.managedDetail({ ...JournalFixtures.summary(), protected: true })
  expect(allowed(protectedNote, "flag")).toBe(true)
  expect(allowed(protectedNote, "resolve")).toBe(true)
  expect(allowed(protectedNote, "archive")).toBe(false)
  expect(allowed(protectedNote, "cool")).toBe(false)
  for (const action of [
    "cool",
    "activate",
    "flag",
    "resolve",
    "protect",
    "unprotect",
    "archive",
    "restore",
  ] as Action[])
    expect(allowed(JournalFixtures.detail(), action)).toBe(false)
})

test("category move requires its own MOVE identity and dispatches only the planned step", async () => {
  const view = await mount()
  try {
    view.actions.beginMove("Cold")
    const move = view.actions.moveDialog()!
    expect(move.destination).toBe("Cold")
    await view.actions.confirmMove("operator reason", "MOVE Active note-0", "incomplete", 0.5)
    expect(view.calls.filter((call) => call.method === "POST" && !call.path.endsWith("/requests"))).toHaveLength(0)
    await view.actions.confirmMove("operator reason", "MOVE Cold note-0", "incomplete", 0.5)
    const mutation = view.calls.find((call) => call.method === "POST" && !call.path.endsWith("/requests"))!
    expect(mutation.path).toEndWith("/global/notes/note-0/lifecycle")
    expect(mutation.body).toMatchObject({ lifecycle: "cold", reason: "operator reason", expectedRevision: "a".repeat(64) })
    expect(view.actions.operations()[0].action).toBe("move")
  } finally {
    view.app.renderer.destroy()
  }
})

test("Restore commits alone, pins the original note, and requires a fresh confirmation for the remaining effect", async () => {
  let current = JournalFixtures.managedDetail({ ...JournalFixtures.summary(), lifecycle: "cold", archived: true })
  let request = 0
  const view = await mount(async (path, init) => {
    if (path.endsWith("/requests")) return Response.json({ requestId: `move-handle-${++request}`, expiresAt: Date.now() + 100_000 })
    if (init?.method === "POST") {
      if (path.endsWith("/restore")) current = JournalFixtures.managedDetail({ ...current.summary, archived: false })
      if (path.endsWith("/lifecycle")) current = JournalFixtures.managedDetail({ ...current.summary, lifecycle: "active" })
      return Response.json({ ...JournalFixtures.mutation(), documentRevision: current.summary.documentRevision, operationalRevision: current.management!.operationalRevision })
    }
    return Response.json(path.includes("?") ? JournalFixtures.page([current.summary]) : current)
  })
  try {
    view.actions.beginMove("Active")
    await view.actions.confirmMove("restore reason", "MOVE Active note-0", "incomplete", 0.5)
    await JournalFixtures.until(() => !!view.actions.moveDialog())
    expect(view.calls.filter((call) => call.method === "POST" && !call.path.endsWith("/requests")).map((call) => call.path)).toEqual([
      "/experimental/positronic/journal/global/notes/note-0/restore",
    ])
    expect(view.actions.moveDialog()?.pinned).toBe(true)
    expect(view.actions.moveDialog()?.revision).toBe(current.summary.documentRevision)
    await view.actions.confirmMove("lifecycle reason", "MOVE Active note-0", "incomplete", 0.5)
    await JournalFixtures.until(() => view.calls.filter((call) => call.method === "POST" && !call.path.endsWith("/requests")).length === 2)
    expect(view.calls.filter((call) => call.method === "POST" && !call.path.endsWith("/requests")).map((call) => call.path)).toEqual([
      "/experimental/positronic/journal/global/notes/note-0/restore",
      "/experimental/positronic/journal/global/notes/note-0/lifecycle",
    ])
  } finally {
    view.app.renderer.destroy()
  }
})

test("eight unresolved moves on distinct notes stay independent and block a ninth handle", async () => {
  const pending: ((response: Response) => void)[] = []
  const sent: Promise<void>[] = []
  let handle = 0
  const view = await mount(async (path, init) => {
    if (path.endsWith("/requests"))
      return Response.json({ requestId: `move-handle-${++handle}`, expiresAt: Date.now() + 100_000 })
    if (init?.method === "POST") return new Promise<Response>((resolve) => pending.push(resolve))
    if (path.includes("?")) return Response.json(JournalFixtures.page(Array.from({ length: 9 }, (_, index) => JournalFixtures.summary(index))))
    return Response.json(JournalFixtures.managedDetail(JournalFixtures.summary(Number(path.split("-").at(-1)))))
  })
  try {
    for (let index = 0; index < 8; index++) {
      if (index) {
        view.navigation.select(`note-${index}`)
        await JournalFixtures.until(() => view.navigation.detail()?.summary.noteId === `note-${index}`)
      }
      view.actions.beginMove("Cold")
      sent.push(view.actions.confirmMove("operator reason", `MOVE Cold note-${index}`, "incomplete", 0.5))
      await JournalFixtures.until(() => pending.length === index + 1)
    }
    expect(view.actions.operations()).toHaveLength(8)
    expect(view.actions.operations().every((operation) => operation.state === "sending")).toBe(true)
    view.navigation.select("note-8")
    await JournalFixtures.until(() => view.navigation.detail()?.summary.noteId === "note-8")
    view.actions.beginMove("Cold")
    expect(view.actions.moveDialog()).toBeUndefined()
    expect(handle).toBe(8)
    expect(view.actions.notice()).toContain("Eight operations await inspection")
  } finally {
    for (const resolve of pending) resolve(Response.json(JournalFixtures.mutation()))
    await Promise.all(sent)
    view.app.renderer.destroy()
  }
})

test("selection/project changes cancel a confirmation and a pending handle cannot dispatch its old target", async () => {
  let reserve: ((response: Response) => void) | undefined
  const mutations: string[] = []
  const view = await mount(async (path, init) => {
    if (path.endsWith("requests"))
      return new Promise<Response>((resolve) => {
        reserve = resolve
      })
    if (init?.method === "POST") {
      mutations.push(path)
      return Response.json(JournalFixtures.mutation())
    }
    return Response.json(
      path.includes("?")
        ? JournalFixtures.page([JournalFixtures.summary(), JournalFixtures.summary(1)])
        : JournalFixtures.managedDetail(JournalFixtures.summary(Number(path.split("-").at(-1)))),
    )
  })
  try {
    view.actions.begin("archive")
    const sending = view.actions.confirm("retire", "ARCHIVE note-0", "stale")
    await JournalFixtures.until(() => !!reserve)
    view.navigation.select("note-1")
    await JournalFixtures.until(() => !view.actions.dialog())
    reserve!(Response.json({ requestId: "handle", expiresAt: Date.now() + 100_000 }))
    await sending
    expect(mutations).toHaveLength(0)
    await JournalFixtures.until(() => view.navigation.detail()?.summary.noteId === "note-1")
    view.actions.begin("flag")
    view.navigation.setTarget("project-b")
    await JournalFixtures.until(() => !view.actions.dialog())
    expect(mutations).toHaveLength(0)
  } finally {
    view.app.renderer.destroy()
  }
})

test("wrong typed identity sends nothing; concurrent CAS/protection conflict reloads without retry", async () => {
  let denied = false
  const view = await mount(async (path, init) => {
    if (path.endsWith("requests")) return Response.json({ requestId: "handle", expiresAt: Date.now() + 100_000 })
    if (init?.method === "POST") {
      denied = true
      return Response.json({ reason: "conflict", code: "revision-changed" }, { status: 409 })
    }
    return Response.json(
      path.includes("?")
        ? JournalFixtures.page()
        : JournalFixtures.managedDetail({
            ...JournalFixtures.summary(),
            protected: denied,
            documentRevision: (denied ? "b" : "a").repeat(64),
          }),
    )
  })
  try {
    view.actions.begin("archive")
    await view.actions.confirm("retire", "ARCHIVE wrong-note", "stale")
    expect(view.calls.some((call) => call.method === "POST")).toBe(false)
    await view.actions.confirm("retire", "ARCHIVE note-0", "stale")
    await JournalFixtures.until(() => view.navigation.detail()?.summary.protected === true)
    expect(view.actions.operations()[0].state).toBe("rejected")
    expect(view.actions.operations()[0].message).toContain("Conflict")
    expect(view.calls.filter((call) => call.path.endsWith("archive"))).toHaveLength(1)
    view.actions.begin("archive")
    expect(view.actions.dialog()).toBeUndefined()
  } finally {
    view.app.renderer.destroy()
  }
})

test("refresh during a mutation preserves its transport; timeout after commit consults the same request without another mutation", async () => {
  let complete: ((response: Response) => void) | undefined
  const view = await mount(async (path, init) => {
    if (path.endsWith("requests"))
      return Response.json({ requestId: "original-request", expiresAt: Date.now() + 100_000 })
    if (init?.method === "POST")
      return new Promise<Response>((resolve) => {
        complete = resolve
      })
    if (path.includes("operations?")) return Response.json(JournalFixtures.mutation())
    return Response.json(path.includes("?") ? JournalFixtures.page() : JournalFixtures.managedDetail())
  })
  try {
    view.actions.begin("archive")
    const sending = view.actions.confirm("retire", "ARCHIVE note-0", "stale")
    await JournalFixtures.until(() => !!complete)
    view.navigation.refresh()
    const write = view.calls.find((call) => call.path.endsWith("archive"))!
    expect(write.signal?.aborted).toBe(false)
    complete!(Response.json({ code: "io" }, { status: 500 }))
    await sending
    expect(view.actions.operations()[0].state).toBe("done")
    expect(view.calls.filter((call) => call.path.endsWith("archive"))).toHaveLength(1)
    expect(view.calls.filter((call) => call.path.endsWith("requests"))).toHaveLength(1)
    expect(view.calls.some((call) => call.path.includes("requestId=original-request"))).toBe(true)
  } finally {
    view.app.renderer.destroy()
  }
})

test("uncertain commit remains blocked and F5 inspection after access revocation never repeats the mutation", async () => {
  let unknown = true
  const view = await mount(async (path, init) => {
    if (path.endsWith("requests")) return Response.json({ requestId: "handle", expiresAt: Date.now() + 100_000 })
    if (init?.method === "POST") throw new DOMException("timeout", "TimeoutError")
    if (path.includes("operations?"))
      return unknown ? Response.json({ code: "forbidden" }, { status: 403 }) : Response.json(JournalFixtures.mutation())
    return Response.json(path.includes("?") ? JournalFixtures.page() : JournalFixtures.managedDetail())
  })
  try {
    view.actions.begin("archive")
    await view.actions.confirm("retire", "ARCHIVE note-0", "stale")
    expect(view.actions.operations()[0].state).toBe("unknown")
    await JournalFixtures.until(() => !!view.navigation.detail())
    view.actions.begin("archive")
    expect(view.actions.dialog()).toBeUndefined()
    unknown = false
    view.actions.inspect()
    await JournalFixtures.until(() => view.actions.operations()[0].state === "done")
    expect(view.calls.filter((call) => call.method === "POST")).toHaveLength(2)
  } finally {
    view.app.renderer.destroy()
  }
})


test("background revocation cancels confirmations and discards cached Move detail", async () => {
  let denied = false
  const view = await mount(async (path) => denied
    ? Response.json({ code: "read-denied" }, { status: 403 })
    : Response.json(path.includes("?") ? JournalFixtures.page() : {
      ...JournalFixtures.managedDetail(), projectionStatus: { index: "current", memory: "pending",
        memoryDiagnostic: { state: "queued", retryable: true } },
    }), 10)
  try {
    view.actions.beginMove("Cold")
    expect(view.actions.moveDetail()).toBeDefined()
    denied = true
    await JournalFixtures.until(() => !!view.navigation.detailError())
    expect(view.actions.dialog()).toBeUndefined()
    expect(view.actions.moveDialog()).toBeUndefined()
    expect(view.actions.moveDetail()).toBeUndefined()
    expect(view.calls.every((call) => !call.method || call.method === "GET")).toBeTrue()
  } finally { view.app.renderer.destroy() }
})
