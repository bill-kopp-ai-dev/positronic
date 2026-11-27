import { expect, test } from "bun:test"
import { testRender } from "@opentui/solid"
import { onMount } from "solid-js"
import { SESSION_TAB_LIMIT, nextSessionTab, removeSessionTab, touchSessionTab } from "../../src/context/session-tabs"
import { PromptDraftProvider, usePromptDraft } from "../../src/prompt/draft"
import { RouteProvider, useRoute } from "../../src/context/route"
import { loadOpenSession } from "../../src/util/session-reference"
import { TestTuiContexts } from "../fixture/tui-environment"

test("selects the following tab when the active tab closes", () => {
  expect(nextSessionTab(["ses_a", "ses_b", "ses_c"], "ses_b")).toBe("ses_c")
})

test("selects the previous tab when the active tab is last", () => {
  expect(nextSessionTab(["ses_a", "ses_b"], "ses_b")).toBe("ses_a")
  expect(nextSessionTab(["ses_a"], "ses_a")).toBeUndefined()
})

test("keeps five most recently focused tab references", () => {
  const opened = ["ses_a", "ses_b", "ses_c", "ses_d", "ses_e", "ses_f"].reduce(
    (tabs, sessionID) => touchSessionTab(tabs, sessionID),
    [] as string[],
  )
  expect(SESSION_TAB_LIMIT).toBe(5)
  expect(opened).toEqual(["ses_b", "ses_c", "ses_d", "ses_e", "ses_f"])
  expect(touchSessionTab(opened, "ses_c")).toEqual(["ses_b", "ses_d", "ses_e", "ses_f", "ses_c"])
})

test("removes a reference when the server says its session is unavailable", async () => {
  expect(removeSessionTab(["ses_a", "ses_b"], "ses_a")).toEqual(["ses_b"])
  expect(
    await loadOpenSession({
      sessionID: "ses_archived",
      get: async () => ({ data: { id: "ses_archived", time: { archived: 1 } } }),
    }),
  ).toBeUndefined()
  expect(
    await loadOpenSession({
      sessionID: "ses_removed",
      get: () => Promise.reject(new Error("not found")),
    }),
  ).toBeUndefined()
})

test("keeps each non-empty composer capture by session", async () => {
  let drafts!: ReturnType<typeof usePromptDraft>
  let ready!: () => void
  const mounted = new Promise<void>((resolve) => {
    ready = resolve
  })
  const app = await testRender(() => (
    <PromptDraftProvider>
      {(() => {
        drafts = usePromptDraft()
        onMount(ready)
        return <box />
      })()}
    </PromptDraftProvider>
  ))
  try {
    await mounted
    drafts.save("ses_a", { prompt: { input: "draft A", parts: [] }, mode: "normal", cursor: 3 })
    drafts.save("ses_b", { prompt: { input: "draft B", parts: [] }, mode: "shell", cursor: 4 })
    expect(drafts.get("ses_a")).toMatchObject({ prompt: { input: "draft A" }, mode: "normal", cursor: 3 })
    expect(drafts.get("ses_b")).toMatchObject({ prompt: { input: "draft B" }, mode: "shell", cursor: 4 })
    drafts.clear("ses_a")
    expect(drafts.get("ses_a")).toBeUndefined()
  } finally {
    app.renderer.destroy()
  }
})

test("keeps the current route when a navigation guard rejects a tab destination", async () => {
  let route!: ReturnType<typeof useRoute>
  let ready!: () => void
  const mounted = new Promise<void>((resolve) => {
    ready = resolve
  })
  const app = await testRender(() => (
    <TestTuiContexts>
      <RouteProvider initialRoute={{ type: "session", sessionID: "ses_a" }}>
        {(() => {
          route = useRoute()
          onMount(ready)
          return <box />
        })()}
      </RouteProvider>
    </TestTuiContexts>
  ))
  try {
    await mounted
    const remove = route.guard(() => false)
    expect(route.navigate({ type: "session", sessionID: "ses_b" })).toBe(false)
    expect(route.data).toEqual({ type: "session", sessionID: "ses_a" })
    remove()
  } finally {
    app.renderer.destroy()
  }
})
