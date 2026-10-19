/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createHarnessController } from "../../../src/feature-plugins/positronic/agent-harness/layout"
import type { HarnessDocument } from "../../../src/feature-plugins/positronic/agent-harness/api"
import type { OpenEditorResult } from "../../../src/editor"

export const document = (overrides: Partial<HarnessDocument> = {}): HarnessDocument => ({
  id: "agents",
  filename: "AGENTS.md",
  path: "/fixture/server/AGENTS.md",
  content: "original",
  exists: true,
  revision: "a".repeat(64),
  runtimeLimit: 8000,
  writeLimit: 8000,
  editable: true,
  ...overrides,
})
function fixture(
  edit: () => Promise<OpenEditorResult> = async () => ({ _tag: "ok", value: "draft", tmpfile: "/deleted" }),
) {
  const server = {
    doc: document(),
    puts: [] as { id: string; body: { content: string; expectedRevision: string | null } }[],
    reads: 0,
    error: 0,
    lost: false,
  }
  const api = {
    request: async (path: string, init?: RequestInit) => {
      expect(path).not.toContain("tokens")
      if (init?.method !== "PUT") {
        server.reads++
        return Response.json(server.doc)
      }
      const body = JSON.parse(String(init.body)) as { content: string; expectedRevision: string | null }
      server.puts.push({ id: path.split("/").at(-1)!, body })
      if (server.error)
        return Response.json({ reason: server.error === 409 ? "revision" : "io" }, { status: server.error })
      if (body.expectedRevision !== server.doc.revision) return Response.json({ reason: "revision" }, { status: 409 })
      server.doc = { ...server.doc, content: body.content, exists: true, revision: "b".repeat(64) }
      if (server.lost) throw new Error("lost response")
      return Response.json(server.doc)
    },
  } as unknown as TuiPluginApi
  const state = createHarnessController(api, edit)
  return { state, server }
}
const ok = (value: string): OpenEditorResult => ({ _tag: "ok", value, tmpfile: "/already-cleaned" })

test("editor save targets the captured document, refetches and never queries tokens", async () => {
  let resume!: (result: OpenEditorResult) => void
  const entered = Promise.withResolvers<void>()
  const f = fixture(() => {
    entered.resolve()
    return new Promise((resolve) => {
      resume = resolve
    })
  })
  const editing = f.state.edit()
  await entered.promise
  expect(f.state.busy()).toBe(true)
  f.state.select("user")
  expect(f.state.active()).toBe("agents")
  expect(f.state.navigate(() => {})).toBe(false)
  await f.state.edit() // no double submit
  resume(ok("edited\r\n"))
  await editing
  expect(f.server.puts).toEqual([{ id: "agents", body: { content: "edited\r\n", expectedRevision: "a".repeat(64) } }])
  expect(f.state.active()).toBe("agents")
  expect(f.state.draft()).toBeUndefined()
  expect(f.state.status()).toContain("AGENTS.md saved")
  expect(f.server.reads).toBe(2)
})
for (const result of [
  ok("original"),
  { _tag: "exit", code: 1, signal: null },
  { _tag: "no-editor", message: "Configure VISUAL" },
  { _tag: "spawn-error", cause: new Error("private path") },
  { _tag: "read-error", message: "Invalid draft" },
] satisfies OpenEditorResult[]) {
  test(`editor ${result._tag} causes no write${result._tag === "ok" ? " on no-op" : ""}`, async () => {
    const f = fixture(async () => result)
    await f.state.edit()
    expect(f.server.puts).toHaveLength(0)
    expect(f.state.busy()).toBe(false)
    expect(f.state.status()).not.toContain("private path")
  })
}
test("read-only prevents editor spawn; missing requires confirmation and empty makes no file", async () => {
  let edits = 0
  const f = fixture(async () => {
    edits++
    return ok("")
  })
  f.server.doc = document({ editable: false })
  await f.state.edit()
  expect(edits).toBe(0)
  expect(f.state.status()).toContain("Read only")
  f.server.doc = document({ exists: false, content: "", revision: null })
  await f.state.edit()
  expect(f.state.mode()).toBe("create")
  f.state.cancel()
  expect(edits).toBe(0)
  await f.state.edit()
  await f.state.confirm()
  expect(edits).toBe(1)
  expect(f.server.puts).toHaveLength(0)
})
test("conflict retains base and draft; R does not rebase; confirmed reconciliation saves even unchanged draft", async () => {
  const f = fixture()
  f.server.error = 409
  await f.state.edit()
  const original = f.state.draft()
  expect(original).toMatchObject({ value: "draft", base: { revision: "a".repeat(64), content: "original" } })
  f.state.select("soul")
  expect(f.state.active()).toBe("agents")
  f.server.doc = document({ content: "external", revision: "c".repeat(64) })
  await f.state.refresh()
  expect(f.state.draft()).toEqual(original)
  await f.state.edit()
  expect(f.state.mode()).toBe("reconcile")
  expect(f.state.pending()?.content).toBe("external")
  f.state.cancel()
  expect(f.state.draft()).toEqual(original)
  await f.state.edit()
  f.server.error = 0
  await f.state.confirm()
  expect(f.state.busy()).toBe(false)
  expect(f.server.puts.at(-1)?.body).toEqual({ content: "draft", expectedRevision: "c".repeat(64) })
  expect(f.state.draft()).toBeUndefined()
})
test("cancelled reconciliation editor preserves the original draft and base", async () => {
  let edits = 0
  const f = fixture(async () => (++edits === 1 ? ok("draft") : { _tag: "exit", code: 1, signal: null }))
  f.server.error = 409
  await f.state.edit()
  const retained = f.state.draft()
  f.server.doc = document({ content: "new", revision: "c".repeat(64) })
  await f.state.edit()
  await f.state.confirm()
  expect(f.state.draft()).toEqual(retained)
  expect(f.server.puts).toHaveLength(1)
})
test("lost response reconciles by GET without repeating the write", async () => {
  const f = fixture()
  f.server.lost = true
  await f.state.edit()
  expect(f.server.puts).toHaveLength(1)
  expect(f.state.status()).toContain("already saved")
  expect(f.state.draft()).toBeUndefined()
})
for (const status of [409, 500, 503]) {
  test(`${status} retains draft; discard is explicit and uses captured destination`, async () => {
    const f = fixture()
    f.server.error = status
    await f.state.edit()
    expect(f.state.draft()?.value).toBe("draft")
    let navigated = 0
    expect(
      f.state.navigate(() => {
        navigated++
      }),
    ).toBe(false)
    expect(f.state.mode()).toBe("discard")
    f.state.cancel()
    expect(f.state.draft()?.value).toBe("draft")
    expect(navigated).toBe(0)
    f.state.navigate(() => {
      navigated++
    })
    f.state.confirm()
    expect(navigated).toBe(1)
    expect(f.state.draft()).toBeUndefined()
  })
}
test("late GET responses stay bound to their document and generation", async () => {
  const replies: ((response: Response) => void)[] = []
  const state = createHarnessController({
    request: () => new Promise<Response>((resolve) => replies.push(resolve)),
  } as unknown as TuiPluginApi)
  const first = state.load("agents")
  const second = state.load("agents")
  state.select("user")
  replies[1]!(Response.json(document({ content: "fresh" })))
  await second
  replies[0]!(Response.json(document({ content: "stale" })))
  await first
  replies[2]!(Response.json(document({ id: "user", filename: "USER.md" })))
  await new Promise<void>((resolve) => queueMicrotask(resolve))
  expect(state.entries.agents.document?.content).toBe("fresh")
  expect(state.active()).toBe("user")
  state.dispose()
})

test("a second concurrent change during reconciliation retains the new draft and accepted base", async () => {
  const f = fixture()
  f.server.error = 409
  await f.state.edit()
  f.server.doc = document({ content: "reviewed", revision: "c".repeat(64) })
  await f.state.edit()
  f.server.doc = document({ content: "changed again", revision: "d".repeat(64) })
  f.server.error = 0
  await f.state.confirm()
  expect(f.state.draft()).toMatchObject({ value: "draft", base: { content: "reviewed", revision: "c".repeat(64) } })
  expect(f.server.doc.content).toBe("changed again")
  expect(f.server.puts.at(-1)?.body.expectedRevision).toBe("c".repeat(64))
})

test("removed document recovery confirms recreation and uses null CAS", async () => {
  const f = fixture()
  f.server.error = 409
  await f.state.edit()
  f.server.doc = document({ content: "", exists: false, revision: null })
  await f.state.edit()
  expect(f.state.mode()).toBe("reconcile")
  expect(f.state.pending()?.exists).toBe(false)
  f.server.error = 0
  await f.state.confirm()
  expect(f.server.puts.at(-1)?.body).toEqual({ content: "draft", expectedRevision: null })
  expect(f.server.doc.exists).toBe(true)
})

test("failed GET prevents editor and a failure in one tab does not block another", async () => {
  let edits = 0
  const state = createHarnessController(
    {
      request: async (path: string) =>
        path.endsWith("agents")
          ? Response.json({ reason: "io" }, { status: 500 })
          : Response.json(document({ id: "user", filename: "USER.md" })),
    } as unknown as TuiPluginApi,
    async () => {
      edits++
      return ok("draft")
    },
  )
  await state.edit()
  expect(edits).toBe(0)
  expect(state.entries.agents.error).toContain("Storage failed")
  state.select("user")
  await state.load("user")
  expect(state.entries.user.document?.filename).toBe("USER.md")
  expect(state.entries.user.error).toBeUndefined()
})

test("published save followed by failed GET is distinct from failed PUT", async () => {
  let saved = false
  const state = createHarnessController(
    {
      request: async (_path: string, init?: RequestInit) => {
        if (init?.method === "PUT") {
          saved = true
          return Response.json(document({ content: "draft", revision: "b".repeat(64) }))
        }
        return saved ? Response.json({ reason: "io" }, { status: 500 }) : Response.json(document())
      },
    } as unknown as TuiPluginApi,
    async () => ok("draft"),
  )
  await state.edit()
  expect(state.status()).toContain("Document saved; unable to refresh")
  expect(state.draft()).toBeUndefined()
  expect(state.entries.agents.document?.content).toBe("draft")
})
