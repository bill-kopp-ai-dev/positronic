/** @jsxImportSource @opentui/solid */
import { describe, expect, test } from "bun:test"
import { tmpdir } from "../../../fixture/fixture"
import { json, mount, wait } from "./sync-fixture"
import type { GlobalEvent } from "@opencode-ai/sdk/v2"

function branchEvent(branch: string, workspace?: string): GlobalEvent {
  return {
    directory: "/tmp/other",
    project: "proj_test",
    workspace,
    payload: {
      id: `evt_vcs_${branch}`,
      type: "vcs.branch.updated",
      properties: { branch },
    },
  }
}

describe("tui sync", () => {
  test("refresh scopes sessions by default and lists project sessions when disabled", async () => {
    await using tmp = await tmpdir()
    await Bun.write(`${tmp.path}/kv.json`, "{}")
    const { app, kv, sync, session } = await mount(undefined, tmp.path)

    try {
      expect(kv.get("session_directory_filter_enabled", true)).toBe(true)
      expect(session).toHaveLength(0)

      await sync.session.refresh()
      expect(session.at(-1)?.searchParams.get("roots")).toBeNull()
      expect(session.at(-1)?.searchParams.get("scope")).toBeNull()
      expect(session.at(-1)?.searchParams.get("path")).toBe("packages/tui")
      expect(session.at(-1)?.searchParams.get("projection")).toBe("light")

      kv.set("session_directory_filter_enabled", false)
      await sync.session.refresh()

      expect(session.at(-1)?.searchParams.get("scope")).toBe("project")
      expect(session.at(-1)?.searchParams.get("path")).toBeNull()
      expect(session.at(-1)?.searchParams.get("roots")).toBeNull()
    } finally {
      app.renderer.destroy()
    }
  })

  test("vcs branch updates only apply for the active workspace", async () => {
    await using tmp = await tmpdir()
    await Bun.write(`${tmp.path}/kv.json`, "{}")
    const { app, emit, project, sync } = await mount(undefined, tmp.path)

    try {
      await sync.load.vcs()
      expect(sync.data.vcs?.branch).toBe("main")

      project.workspace.set("ws_a")
      await sync.load.vcs()
      emit(branchEvent("other", "ws_b"))
      await Bun.sleep(30)

      expect(sync.data.vcs?.branch).toBe("main")

      emit(branchEvent("feature", "ws_a"))
      await wait(() => sync.data.vcs?.branch === "feature")

      expect(sync.data.vcs?.branch).toBe("feature")
    } finally {
      app.renderer.destroy()
    }
  })

  test("bootstrap defers inventories and coalesces a requested status by workspace", async () => {
    await using tmp = await tmpdir()
    await Bun.write(`${tmp.path}/kv.json`, "{}")
    const requests: URL[] = []
    const { app, project, sync } = await mount((url) => {
      requests.push(url)
      if (url.pathname === "/mcp") {
        const workspace = url.searchParams.get("workspace") ?? "local"
        return new Response(JSON.stringify({ [workspace]: { status: "connected" } }), {
          headers: { "content-type": "application/json" },
        })
      }
      return undefined
    }, tmp.path)

    try {
      expect(requests.some((url) => ["/command", "/lsp", "/mcp", "/formatter", "/vcs"].includes(url.pathname))).toBe(
        false,
      )

      await Promise.all([sync.load.mcp(), sync.load.mcp()])
      expect(requests.filter((url) => url.pathname === "/mcp")).toHaveLength(1)
      expect(sync.data.mcp.local?.status).toBe("connected")

      project.workspace.set("ws_a")
      await sync.load.mcp()
      expect(sync.data.mcp.ws_a?.status).toBe("connected")

      project.workspace.set(undefined)
      await sync.load.mcp()
      expect(sync.data.mcp.local?.status).toBe("connected")
      expect(requests.filter((url) => url.pathname === "/mcp")).toHaveLength(2)
    } finally {
      app.renderer.destroy()
    }
  })

  test("obsolete workspace status responses do not replace the active workspace", async () => {
    await using tmp = await tmpdir()
    await Bun.write(`${tmp.path}/kv.json`, "{}")
    let resolveOld!: (response: Response) => void
    const oldResponse = new Promise<Response>((resolve) => {
      resolveOld = resolve
    })
    let oldRequested = false
    const { app, project, sync } = await mount((url) => {
      if (url.pathname !== "/mcp") return
      if (url.searchParams.get("workspace") === "ws_old") {
        oldRequested = true
        return oldResponse
      }
      return new Response(JSON.stringify({ ws_current: { status: "connected" } }), {
        headers: { "content-type": "application/json" },
      })
    }, tmp.path)

    try {
      project.workspace.set("ws_old")
      const oldLoad = sync.load.mcp()
      await wait(() => oldRequested)

      project.workspace.set("ws_current")
      await sync.load.mcp()
      resolveOld(
        new Response(JSON.stringify({ ws_old: { status: "connected" } }), {
          headers: { "content-type": "application/json" },
        }),
      )
      await oldLoad

      expect(sync.data.mcp).toEqual({ ws_current: { status: "connected" } })
    } finally {
      app.renderer.destroy()
    }
  })

  test("session hydration requests bounded source pages, merges a 30-message window, and defers diff", async () => {
    await using tmp = await tmpdir()
    await Bun.write(`${tmp.path}/kv.json`, "{}")
    const requests: URL[] = []
    const sessionID = "ses_window"
    const legacyMessages = Array.from({ length: 15 }, (_, index) => ({
      info: {
        id: `msg_legacy_${index}`,
        sessionID,
        role: "user",
        time: { created: index + 1 },
        agent: "build",
        model: { providerID: "openai", modelID: "fixture-mini" },
        tools: {},
      },
      parts: [
        {
          id: `prt_legacy_${index}`,
          sessionID,
          messageID: `msg_legacy_${index}`,
          type: "text",
          text: `legacy ${index}`,
        },
      ],
    }))
    const v2Messages = Array.from({ length: 15 }, (_, index) => ({
      id: `msg_v2_${index}`,
      type: "user",
      time: { created: index + 16 },
      text: `v2 ${index}`,
    }))
    const { app, sync } = await mount((url) => {
      requests.push(url)
      if (url.pathname === `/session/${sessionID}`)
        return json({
            id: sessionID,
            slug: sessionID,
            projectID: "proj_test",
            title: "window",
            time: { created: 1, updated: 1 },
            version: "1",
            directory: "/tmp/opencode",
          })
      if (url.pathname === `/session/${sessionID}/message`) return json(legacyMessages)
      if (url.pathname === `/api/session/${sessionID}/message`)
        return json({ data: v2Messages, cursor: {} })
      if (url.pathname === `/session/${sessionID}/todo`) return json([])
      return undefined
    }, tmp.path)

    try {
      await sync.session.sync(sessionID)

      expect(requests.find((url) => url.pathname === `/session/${sessionID}/message`)?.searchParams.get("limit")).toBe(
        "15",
      )
      expect(
        requests.find((url) => url.pathname === `/api/session/${sessionID}/message`)?.searchParams.get("limit"),
      ).toBe("15")
      expect(requests.some((url) => url.pathname === `/session/${sessionID}/diff`)).toBe(false)
      expect(sync.data.message[sessionID]).toHaveLength(30)
      expect(Object.keys(sync.data.part)).toHaveLength(30)
    } finally {
      app.renderer.destroy()
    }
  })

  test("deferred session diff uses the latest hydrated user message", async () => {
    await using tmp = await tmpdir()
    await Bun.write(`${tmp.path}/kv.json`, "{}")
    const requests: URL[] = []
    const sessionID = "ses_deferred_diff"
    const messageID = "msg_latest_user"
    const { app, sync } = await mount((url) => {
      requests.push(url)
      if (url.pathname === `/session/${sessionID}`)
        return json({
          id: sessionID,
          slug: sessionID,
          projectID: "proj_test",
          title: "deferred diff",
          time: { created: 1, updated: 2 },
          version: "1",
          directory: "/tmp/opencode",
        })
      if (url.pathname === `/session/${sessionID}/message`)
        return json([
          {
            info: {
              id: messageID,
              sessionID,
              role: "user",
              time: { created: 2 },
              agent: "build",
              model: { providerID: "openai", modelID: "fixture-mini" },
              tools: {},
            },
            parts: [{ id: "prt_latest_user", sessionID, messageID, type: "text", text: "latest" }],
          },
        ])
      if (url.pathname === `/api/session/${sessionID}/message`) return json({ data: [], cursor: {} })
      if (
        url.pathname === `/session/${sessionID}/todo` ||
        url.pathname === `/session/${sessionID}/diff`
      )
        return json([])
      return undefined
    }, tmp.path)

    try {
      await sync.session.sync(sessionID)
      await sync.session.diff(sessionID)

      expect(
        requests.find((url) => url.pathname === `/session/${sessionID}/diff`)?.searchParams.get("messageID"),
      ).toBe(messageID)
    } finally {
      app.renderer.destroy()
    }
  })

  test("a deleted session is not restored by an in-flight light list", async () => {
    await using tmp = await tmpdir()
    await Bun.write(`${tmp.path}/kv.json`, "{}")
    const sessionID = "ses_deleted_during_list"
    let resolveList!: (response: Response) => void
    const list = new Promise<Response>((resolve) => {
      resolveList = resolve
    })
    let requested = false
    const { app, emit, sync } = await mount((url) => {
      if (url.pathname !== "/session") return
      requested = true
      return list
    }, tmp.path)

    try {
      const refresh = sync.session.refresh()
      await wait(() => requested)
      emit({
        directory: "/tmp/other",
        project: "proj_test",
        payload: {
          id: "evt_session_deleted",
          type: "session.deleted",
          properties: {
            sessionID,
            info: {
              id: sessionID,
            slug: sessionID,
            projectID: "proj_test",
              title: "deleted",
              time: { created: 1, updated: 1 },
              version: "1",
              directory: "/tmp/opencode",
            },
          },
        },
      })
      resolveList(
        new Response(
          JSON.stringify([
            {
              id: sessionID,
              title: "stale",
              time: { created: 1, updated: 1 },
              version: "1",
              directory: "/tmp/opencode",
            },
          ]),
          { headers: { "content-type": "application/json" } },
        ),
      )
      await refresh

      expect(sync.data.session.some((session) => session.id === sessionID)).toBe(false)
    } finally {
      app.renderer.destroy()
    }
  })

  test("deleting a session drops its messages and parts", async () => {
    await using tmp = await tmpdir()
    await Bun.write(`${tmp.path}/kv.json`, "{}")
    const sessionID = "ses_forget"
    const { app, emit, sync } = await mount(undefined, tmp.path)

    try {
      emit({
        directory: "/tmp/opencode",
        project: "proj_test",
        payload: {
          id: "evt_prompt",
          type: "session.next.prompted",
          properties: {
            sessionID,
            messageID: "msg_forget",
            timestamp: 1,
            delivery: "steer",
            prompt: { text: "keep me" },
          },
        },
      })
      await wait(() => (sync.data.message[sessionID]?.length ?? 0) === 1)
      expect(sync.data.part.msg_forget?.length).toBeGreaterThan(0)

      emit({
        directory: "/tmp/opencode",
        project: "proj_test",
        payload: {
          id: "evt_deleted",
          type: "session.deleted",
          properties: {
            sessionID,
            info: {
              id: sessionID,
              slug: sessionID,
              projectID: "proj_test",
              title: "gone",
              time: { created: 1, updated: 1 },
              version: "1",
              directory: "/tmp/opencode",
            },
          },
        },
      })
      await wait(() => sync.data.message[sessionID] === undefined)

      expect(sync.data.part.msg_forget).toBeUndefined()
    } finally {
      app.renderer.destroy()
    }
  })

  test("replaying a cached empty list preserves a session hydrated by ID", async () => {
    await using tmp = await tmpdir()
    await Bun.write(`${tmp.path}/kv.json`, "{}")
    const entry = {
      id: "ses_new",
      slug: "new",
      projectID: "proj_test",
      title: "New session",
      time: { created: 1, updated: 1 },
      version: "1",
      directory: "/tmp/opencode",
    }
    const { app, sync, session } = await mount((url) => {
      if (url.pathname === `/session/${entry.id}`) return json(entry)
      if (url.pathname === `/session/${entry.id}/message` || url.pathname === `/session/${entry.id}/todo`)
        return json([])
    }, tmp.path)

    try {
      await sync.session.load()
      expect(sync.data.session).toHaveLength(0)
      await sync.session.sync(entry.id)
      expect(sync.session.get(entry.id)).toEqual(entry)

      await sync.session.load()

      expect(session).toHaveLength(1)
      expect(sync.session.get(entry.id)).toEqual(entry)
    } finally {
      app.renderer.destroy()
    }
  })

  test("a light list preserves fields from an already hydrated session", async () => {
    await using tmp = await tmpdir()
    await Bun.write(`${tmp.path}/kv.json`, "{}")
    const { app, sync } = await mount((url) => {
      if (url.pathname !== "/session") return
      return new Response(
        JSON.stringify([
          {
            id: "ses_hydrated",
            title: "listed title",
            time: { created: 1, updated: 2 },
            version: "1",
            directory: "/tmp/opencode",
          },
        ]),
        { headers: { "content-type": "application/json" } },
      )
    }, tmp.path)
    const session = {
      id: "ses_hydrated",
      slug: "ses_hydrated",
      projectID: "proj_test",
      title: "hydrated title",
      time: { created: 1, updated: 1 },
      version: "1",
      directory: "/tmp/opencode",
      revert: { messageID: "msg_revert", diff: "patch" },
    }

    try {
      sync.set("session", [session])
      await sync.session.refresh()

      expect(sync.session.get(session.id)).toMatchObject({
        title: "listed title",
        revert: { messageID: "msg_revert", diff: "patch" },
      })
    } finally {
      app.renderer.destroy()
    }
  })

  test("a V2-only session rehydrates text, reasoning, and tool parts", async () => {
    await using tmp = await tmpdir()
    await Bun.write(`${tmp.path}/kv.json`, "{}")
    const sessionID = "ses_v2_tools"
    const messageID = "msg_mixed"
    const session = {
      id: sessionID,
      slug: sessionID,
      projectID: "proj_test",
      title: "v2 tools",
      time: { created: 1, updated: 2 },
      version: "1",
      directory: "/tmp/opencode",
    }
    const assistant = {
      id: messageID,
      type: "assistant",
      agent: "build",
      model: { providerID: "openai", modelID: "fixture-mini" },
      time: { created: 2, completed: 3 },
      content: [
        { type: "text", id: "txt_1", text: "Read the note" },
        {
          type: "reasoning",
          id: "rsn_1",
          text: "Look at the file",
          time: { created: { epochMillis: 2 }, completed: { epochMillis: 3 } },
        },
        {
          type: "tool",
          id: "call_running",
          name: "read",
          time: { created: 2, ran: 2 },
          state: { status: "running", input: { filePath: "note.md" }, structured: {}, content: [] },
        },
        {
          type: "tool",
          id: "call_done",
          name: "read",
          time: { created: 2, ran: 2, completed: 3 },
          state: {
            status: "completed",
            input: { filePath: "done.md" },
            structured: {},
            content: [{ type: "text", text: "contents" }],
          },
        },
        {
          type: "tool",
          id: "call_failed",
          name: "read",
          time: { created: 2, completed: 3 },
          state: {
            status: "error",
            input: { filePath: "missing.md" },
            structured: {},
            content: [],
            error: { type: "unknown", message: "Tool execution timed out" },
          },
        },
      ],
    }
    const { app, sync } = await mount((url) => {
      if (url.pathname === `/session/${sessionID}`) return json(session)
      if (url.pathname === `/session/${sessionID}/message`) return json([])
      if (url.pathname === `/api/session/${sessionID}/message`) return json({ data: [assistant], cursor: {} })
      if (url.pathname === `/session/${sessionID}/todo`) return json([])
      return undefined
    }, tmp.path)

    try {
      await sync.session.sync(sessionID)
      const parts = sync.data.part[messageID] ?? []
      expect(parts.map((part) => part.type)).toEqual(["text", "reasoning", "tool", "tool", "tool"])
      expect(parts[0]).toMatchObject({ id: "txt_1", text: "Read the note" })
      expect(parts[1]).toMatchObject({ id: "rsn_1", text: "Look at the file", time: { start: 2, end: 3 } })
      expect(parts[2]).toMatchObject({ id: "call_running", callID: "call_running", tool: "read" })
      expect(parts[2]?.type === "tool" && parts[2].state.status).toBe("running")
      expect(parts[3]?.type === "tool" && parts[3].state.status === "completed" && parts[3].state.output).toBe(
        "contents",
      )
      expect(parts[4]?.type === "tool" && parts[4].state.status === "error" && parts[4].state.error).toBe(
        "Tool execution timed out",
      )
    } finally {
      app.renderer.destroy()
    }
  })

  test("a reopened V2 assistant keeps the agent, parent, and tokens", async () => {
    await using tmp = await tmpdir()
    await Bun.write(`${tmp.path}/kv.json`, "{}")
    const sessionID = "ses_v2_line"
    const userID = "msg_user_line"
    const messageID = "msg_assistant_line"
    const session = {
      id: sessionID,
      slug: sessionID,
      projectID: "proj_test",
      title: "v2 line",
      time: { created: 1, updated: 4 },
      version: "1",
      directory: "/tmp/opencode",
    }
    const user = { id: userID, type: "user", time: { created: 1 }, text: "ping" }
    const assistant = {
      id: messageID,
      type: "assistant",
      agent: "build",
      mode: "build",
      parentID: userID,
      model: { providerID: "openai", id: "fixture-mini" },
      time: { created: 2, completed: 4 },
      finish: "stop",
      cost: 0,
      tokens: { input: 17050, output: 50, reasoning: 0, cache: { read: 12, write: 0 } },
      content: [{ type: "text", id: "txt_line", text: "pong" }],
    }
    const { app, sync } = await mount((url) => {
      if (url.pathname === `/session/${sessionID}`) return json(session)
      if (url.pathname === `/session/${sessionID}/message`) return json([])
      if (url.pathname === `/api/session/${sessionID}/message`) return json({ data: [user, assistant], cursor: {} })
      if (url.pathname === `/session/${sessionID}/todo`) return json([])
      return undefined
    }, tmp.path)

    try {
      await sync.session.sync(sessionID)
      const reopened = sync.data.message[sessionID]?.find((message) => message.id === messageID)
      expect(reopened).toMatchObject({
        role: "assistant",
        agent: "build",
        mode: "build",
        parentID: userID,
        modelID: "fixture-mini",
        providerID: "openai",
        finish: "stop",
        tokens: { input: 17050, output: 50, reasoning: 0, cache: { read: 12, write: 0 } },
      })
    } finally {
      app.renderer.destroy()
    }
  })

  test("legacy parts stay in front of a V2 tool body for the same message", async () => {
    await using tmp = await tmpdir()
    await Bun.write(`${tmp.path}/kv.json`, "{}")
    const sessionID = "ses_legacy_tool"
    const messageID = "msg_shared"
    const { app, sync } = await mount((url) => {
      if (url.pathname === `/session/${sessionID}`)
        return json({
          id: sessionID,
          slug: sessionID,
          projectID: "proj_test",
          title: "legacy",
          time: { created: 1, updated: 1 },
          version: "1",
          directory: "/tmp/opencode",
        })
      if (url.pathname === `/session/${sessionID}/message`)
        return json([
          {
            info: {
              id: messageID,
              sessionID,
              role: "assistant",
              time: { created: 1, completed: 2 },
              parentID: "",
              modelID: "fixture-mini",
              providerID: "openai",
              mode: "",
              agent: "build",
              path: { cwd: "", root: "" },
              cost: 0,
              tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
            },
            parts: [{ id: "prt_legacy", sessionID, messageID, type: "text", text: "legacy text" }],
          },
        ])
      if (url.pathname === `/api/session/${sessionID}/message`)
        return json({
          data: [
            {
              id: messageID,
              type: "assistant",
              time: { created: 1, completed: 2 },
              content: [{ type: "tool", id: "call_v2", name: "read", state: { status: "running", input: {} } }],
            },
          ],
          cursor: {},
        })
      if (url.pathname === `/session/${sessionID}/todo`) return json([])
      return undefined
    }, tmp.path)

    try {
      await sync.session.sync(sessionID)
      const parts = sync.data.part[messageID] ?? []
      expect(parts).toHaveLength(1)
      expect(parts[0]).toMatchObject({ id: "prt_legacy", type: "text", text: "legacy text" })
    } finally {
      app.renderer.destroy()
    }
  })

  test("a failed V2 message load stays an error and does not mark the session synced", async () => {
    await using tmp = await tmpdir()
    await Bun.write(`${tmp.path}/kv.json`, "{}")
    const sessionID = "ses_v2_load_error"
    const { app, sync } = await mount((url) => {
      if (url.pathname === `/session/${sessionID}`)
        return json({
          id: sessionID,
          slug: sessionID,
          projectID: "proj_test",
          title: "broken",
          time: { created: 1, updated: 1 },
          version: "1",
          directory: "/tmp/opencode",
        })
      if (url.pathname === `/session/${sessionID}/message`) return json([])
      if (url.pathname === `/api/session/${sessionID}/message`) return json({ data: {}, cursor: {} })
      if (url.pathname === `/session/${sessionID}/todo`) return json([])
      return undefined
    }, tmp.path)

    try {
      await expect(sync.session.sync(sessionID)).rejects.toThrow("Invalid V2 session messages response")
      expect(sync.data.message[sessionID]).toBeUndefined()
      await expect(sync.session.sync(sessionID)).rejects.toThrow("Invalid V2 session messages response")
    } finally {
      app.renderer.destroy()
    }
  })

  test("continue loads the lightweight session projection in its bootstrap", async () => {
    await using tmp = await tmpdir()
    await Bun.write(`${tmp.path}/kv.json`, "{}")
    const { app, session } = await mount(undefined, tmp.path, { continue: true })

    try {
      expect(session).toHaveLength(1)
      expect(session[0]?.searchParams.get("projection")).toBe("light")
      expect(session[0]?.searchParams.get("start")).not.toBeNull()
    } finally {
      app.renderer.destroy()
    }
  })
})
