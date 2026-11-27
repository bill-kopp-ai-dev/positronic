import { batch, createEffect, createMemo } from "solid-js"
import { createStore } from "solid-js/store"
import { createSimpleContext } from "./helper"
import { useKV } from "./kv"
import { useRoute } from "./route"
import { useSync } from "./sync"

export function nextSessionTab(ids: string[], active: string) {
  const index = ids.indexOf(active)
  if (index === -1) return undefined
  return ids[index + 1] ?? ids[index - 1]
}

export const { use: useSessionTabs, provider: SessionTabsProvider } = createSimpleContext({
  name: "SessionTabs",
  init: () => {
    const kv = useKV()
    const route = useRoute()
    const sync = useSync()
    const [store, setStore] = createStore({ ids: [] as string[] })
    const [enabled, setEnabled] = kv.signal("session_tabs_enabled", false)

    createEffect(() => {
      if (!enabled() || route.data.type !== "session") return
      const sessionID = route.data.sessionID
      if (!store.ids.includes(sessionID)) setStore("ids", (ids) => [...ids, sessionID])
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
        if (enabled() && !store.ids.includes(sessionID)) setStore("ids", (ids) => [...ids, sessionID])
        return true
      },
      close(sessionID: string) {
        const next = nextSessionTab(store.ids, sessionID)
        if (route.data.type === "session" && route.data.sessionID === sessionID) {
          const destination = next ? { type: "session" as const, sessionID: next } : { type: "home" as const }
          if (!route.navigate(destination)) return false
        }
        batch(() => setStore("ids", (ids) => ids.filter((id) => id !== sessionID)))
        return true
      },
    }
  },
})
