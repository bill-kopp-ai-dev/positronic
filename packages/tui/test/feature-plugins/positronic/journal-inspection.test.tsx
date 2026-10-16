/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { testRender } from "@opentui/solid"
import { createSignal } from "solid-js"
import { createJournalNavigation } from "../../../src/feature-plugins/positronic/journal/navigation"
import { createJournalInspection } from "../../../src/feature-plugins/positronic/journal/inspection"
import { JournalFixtures } from "./journal-fixtures"

test("health is lazy, cached per context and bounded; explicit refresh reauthorizes and clears revoked data", async () => {
  const calls: string[] = []
  let denied = false
  let inspection!: ReturnType<typeof createJournalInspection>
  let navigation!: ReturnType<typeof createJournalNavigation>
  const api = {
    request: async (path: string) => {
      calls.push(path)
      if (denied) return Response.json({ code: "denied" }, { status: 403 })
      if (path.endsWith("/storage")) return Response.json(JournalFixtures.stats())
      if (path.endsWith("aging-candidates"))
        return Response.json({ items: [], protectedSpared: [], policyVersion: "v1" })
      return Response.json(
        path.includes("?")
          ? JournalFixtures.page([JournalFixtures.summary(), JournalFixtures.summary(1)])
          : JournalFixtures.managedDetail(),
      )
    },
  } as TuiPluginApi
  const app = await testRender(() => {
    navigation = createJournalNavigation(api, "global")
    inspection = createJournalInspection(api, navigation, () => false)
    return <box />
  })
  try {
    await JournalFixtures.until(() => !!navigation.detail())
    expect(calls).toHaveLength(2)
    await inspection.health()
    expect(inspection.stats()?.countsCoverage).toBe("exact")
    expect(inspection.stats()?.disk.coverage).toBe("partial")
    await inspection.health()
    expect(calls.filter((path) => path.endsWith("/storage"))).toHaveLength(1)
    navigation.select("note-1")
    await JournalFixtures.until(() => calls.length === 5)
    expect(calls.filter((path) => path.endsWith("/storage"))).toHaveLength(1)
    denied = true
    await inspection.health(true)
    expect(inspection.stats()).toBeUndefined()
    expect(inspection.aging()).toBeUndefined()
    expect(inspection.error()).toBeDefined()
    navigation.setTarget("project-b")
    await JournalFixtures.until(() => calls.some((path) => path.includes("/project-b/")))
    expect(inspection.stats()).toBeUndefined()
  } finally {
    app.renderer.destroy()
  }
})

test("audit is fetched only in lifecycle tab, pages replace cached rows and stale cursor restarts after reauthorization", async () => {
  let inspection!: ReturnType<typeof createJournalInspection>
  const [show, setShow] = createSignal(false)
  let stale = false
  const histories: string[] = []
  const api = {
    request: async (path: string) => {
      if (path.includes("/history?")) {
        histories.push(path)
        if (stale && path.includes("cursor")) {
          stale = false
          return Response.json({ code: "cursor-stale" }, { status: 409 })
        }
        return Response.json({
          ...JournalFixtures.history(),
          nextCursor: path.includes("cursor") ? undefined : "page2",
        })
      }
      return Response.json(path.includes("?") ? JournalFixtures.page() : JournalFixtures.managedDetail())
    },
  } as TuiPluginApi
  const app = await testRender(() => {
    const navigation = createJournalNavigation(api, "global")
    inspection = createJournalInspection(api, navigation, show)
    return <box />
  })
  try {
    await JournalFixtures.until(() => !!inspection)
    expect(histories).toHaveLength(0)
    setShow(true)
    await JournalFixtures.until(() => !!inspection.history())
    inspection.nextHistory()
    await JournalFixtures.until(() => !inspection.historyLoading())
    expect(inspection.history()?.items).toHaveLength(1)
    expect(histories.at(-1)).toContain("cursor=page2")
    inspection.firstHistory()
    await JournalFixtures.until(() => !!inspection.history()?.nextCursor)
    stale = true
    inspection.nextHistory()
    await JournalFixtures.until(() => !inspection.historyLoading())
    expect(histories.at(-1)).not.toContain("cursor=")
    setShow(false)
    await JournalFixtures.until(() => !inspection.history())
  } finally {
    app.renderer.destroy()
  }
})

test("visible health follows recoverable work and stops at terminal status or when hidden", async () => {
  const [visible, setVisible] = createSignal(false)
  let synced = false
  let samples = 0
  let inspection!: ReturnType<typeof createJournalInspection>
  const api = { request: async (path: string) => {
    if (path.endsWith("/storage")) {
      samples++
      return Response.json({ ...JournalFixtures.stats(), graphSync: {
        pending: synced ? 0 : 1, synced: synced ? 1 : 0, unavailable: 0, coverage: "partial",
        diagnostics: synced ? { synced: 1 } : { retrying: 1, recoverable: 1 },
      } })
    }
    if (path.endsWith("aging-candidates")) return Response.json({ items: [], protectedSpared: [], policyVersion: "v1" })
    return Response.json(path.includes("?") ? JournalFixtures.page() : JournalFixtures.managedDetail())
  } } as TuiPluginApi
  const app = await testRender(() => {
    const navigation = createJournalNavigation(api, "global")
    inspection = createJournalInspection(api, navigation, () => false, visible, 10)
    return <box />
  })
  try {
    await inspection.health()
    expect(samples).toBe(1)
    setVisible(true)
    synced = true
    await JournalFixtures.until(() => inspection.stats()?.graphSync.synced === 1)
    const stopped = samples
    await Bun.sleep(30) // Terminal status must cancel the next polling interval.
    expect(samples).toBe(stopped)
    synced = false
    await inspection.health(true)
    setVisible(false)
    const hidden = samples
    await Bun.sleep(30)
    expect(samples).toBe(hidden)
  } finally { app.renderer.destroy() }
})
