import { batch, createEffect, createMemo } from "solid-js"
import { createStore } from "solid-js/store"
import { createSimpleContext } from "./helper"
import { useKV } from "./kv"
import { useRoute } from "./route"
import { useSync } from "./sync"
import { usePromptDraft } from "../prompt/draft"

export const SESSION_TAB_LIMIT = 5

export function nextSessionTab(ids: string[], active: string) {
  const index = ids.indexOf(active)
  if (index === -1) return undefined
  return ids[index + 1] ?? ids[index - 1]
}

export function touchSessionTab(ids: string[], sessionID: string, limit = SESSION_TAB_LIMIT) {
  return [...ids.filter((id) => id !== sessionID), sessionID].slice(-limit)
}

export const { use: useSessionTabs, provider: SessionTabsProvider } = createSimpleContext({
  name: "SessionTabs",
  init: () => {
    const kv = useKV()
    const route = useRoute()
    const sync = useSync()
    const drafts = usePromptDraft()
    const [store, setStore] = createStore({ ids: [] as string[] })
    const [enabled, setEnabled] = kv.signal("session_tabs_enabled", false)

    createEffect(() => {
      if (enabled() || store.ids.length === 0) return
      store.ids.forEach((id) => drafts.clear(id))
      setStore("ids", [])
    })

    createEffect(() => {
      if (!enabled() || route.data.type !== "session") return
      const sessionID = route.data.sessionID
      const next = touchSessionTab(store.ids, sessionID)
      if (next.every((id, index) => id === store.ids[index]) && next.length === store.ids.length) return
      store.ids.filter((id) => !next.includes(id)).forEach((id) => drafts.clear(id))
      setStore("ids", next)
    })

    const tabs = createMemo(() =>
      store.ids.map((id) => ({ id, title: sync.session.get(id)?.title ?? id })),
    )

    return {
      enabled,
      setEnabled,
      tabs,
      open(sessionID: string) {
        if (!route.navigate({ type: "session", sessionID })) return false
        if (enabled())
          setStore("ids", (ids) => {
            const next = touchSessionTab(ids, sessionID)
            ids.filter((id) => !next.includes(id)).forEach((id) => drafts.clear(id))
            return next
          })
        return true
      },
      close(sessionID: string) {
        const next = nextSessionTab(store.ids, sessionID)
        if (route.data.type === "session" && route.data.sessionID === sessionID) {
          const destination = next ? { type: "session" as const, sessionID: next } : { type: "home" as const }
          if (!route.navigate(destination)) return false
        }
        batch(() => {
          drafts.clear(sessionID)
          setStore("ids", (ids) => ids.filter((id) => id !== sessionID))
        })
        return true
      },
    }
  },
})
