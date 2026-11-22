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
