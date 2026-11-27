import { describe, expect, test } from "bun:test"
import {
  createDialogSessionListQuery,
  exactSessionID,
  loadExactSession,
  loadDialogSessionList,
  sessionListFilter,
  sessionsForDestination,
} from "../../src/component/dialog-session-list"

describe("dialog session list", () => {
  test("recognizes complete server session IDs without treating titles as IDs", () => {
    expect(exactSessionID(" ses_schedule_run_20261127 ")).toBe("ses_schedule_run_20261127")
    expect(exactSessionID("schedule run")).toBeUndefined()
    expect(exactSessionID("ses")).toBeUndefined()
  })

  test("keeps an exact child or archived ID only when the server confirms the same ID", async () => {
    const child = { id: "ses_schedule_child", parentID: "ses_parent", time: { archived: 1 } }
    expect(await loadExactSession({ sessionID: child.id, get: async () => ({ data: child }) })).toEqual(child)
    expect(await loadExactSession({ sessionID: child.id, get: async () => ({ data: { ...child, id: "ses_other" } }) })).toBeUndefined()
  })

  test("does not retain a removed or stale exact result", async () => {
    expect(await loadExactSession({ sessionID: "ses_removed", get: () => Promise.reject(new Error("not found")) })).toBeUndefined()
  })
  test("requests root sessions for the default browse list", () => {
    expect(createDialogSessionListQuery({ filter: { path: "packages/tui" } })).toEqual({
      roots: true,
      limit: 100,
      path: "packages/tui",
    })
  })

  test("requests root sessions for search results", () => {
    expect(createDialogSessionListQuery({ search: " deploy ", filter: { scope: "project" } })).toEqual({
      roots: true,
      limit: 30,
      search: "deploy",
      scope: "project",
    })
  })

  test("keeps the cache usable while the root request is pending", async () => {
    let resolve!: (result: { data: string[] }) => void
    const pending = loadDialogSessionList<string>({
      filter: {},
      list: () => new Promise((done) => (resolve = done)),
    })

    expect(await Promise.race([pending, Promise.resolve("pending")])).toBe("pending")
    resolve({ data: ["root"] })
    expect(await pending).toEqual(["root"])
  })

  test("falls back when the root request returns an error response", async () => {
    expect(await loadDialogSessionList({ filter: {}, list: async () => ({}) })).toBeUndefined()
  })

  test("home without a destination requests the global project scope", () => {
    expect(createDialogSessionListQuery({ filter: sessionListFilter(undefined) })).toEqual({
      roots: true,
      limit: 100,
      scope: "project",
    })
  })

  test("an opened project sends that directory and clearing it removes the directory", () => {
    const project = "/home/bill/Projects/percival-osm"
    expect(createDialogSessionListQuery({ filter: sessionListFilter(project) })).toEqual({
      roots: true,
      limit: 100,
      scope: "project",
      directory: project,
    })
    expect(createDialogSessionListQuery({ filter: sessionListFilter(undefined) }).directory).toBeUndefined()
  })

  test("a destination list that has not arrived does not show another project's rows", () => {
    const global = [
      { id: "ses_heartbeat" },
      { id: "ses_ping" },
      { id: "ses_open" },
    ]
    expect(
      sessionsForDestination({
        fetched: undefined,
        cached: global,
        cachedDirectory: undefined,
        requestedDirectory: "/home/bill/Projects/percival-osm",
        openSession: { id: "ses_open" },
      }),
    ).toEqual([{ id: "ses_open" }])
    expect(
      sessionsForDestination({
        fetched: undefined,
        cached: global,
        cachedDirectory: undefined,
        requestedDirectory: undefined,
      }),
    ).toEqual(global)
  })

  test("falls back when the root request rejects", async () => {
    expect(
      await loadDialogSessionList({
        filter: {},
        list: () => Promise.reject(new Error("offline")),
      }),
    ).toBeUndefined()
  })
})
