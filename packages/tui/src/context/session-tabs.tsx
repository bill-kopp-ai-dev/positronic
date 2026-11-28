import { batch, createEffect, createMemo, createSignal, onCleanup } from "solid-js"
import { createStore } from "solid-js/store"
import { createSimpleContext } from "./helper"
import { useEvent } from "./event"
import { useKV } from "./kv"
import { useRoute } from "./route"
import { useSDK } from "./sdk"
import { useSync } from "./sync"
import { usePromptDraft } from "../prompt/draft"
import { loadOpenSession } from "../util/session-reference"

export const SESSION_TAB_LIMIT = 5

export function nextSessionTab(ids: string[], active: string) {
  const index = ids.indexOf(active)
  if (index === -1) return undefined
  return ids[index + 1] ?? ids[index - 1]
}

export function touchSessionTab(ids: string[], sessionID: string, limit = SESSION_TAB_LIMIT) {
  return [...ids.filter((id) => id !== sessionID), sessionID].slice(-limit)
}

export function removeSessionTab(ids: string[], sessionID: string) {
  return ids.filter((id) => id !== sessionID)
}

export const { use: useSessionTabs, provider: SessionTabsProvider } = createSimpleContext({
  name: "SessionTabs",
  init: () => {
    const kv = useKV()
    const route = useRoute()
    const sync = useSync()
    const sdk = useSDK()
    const event = useEvent()
    const drafts = usePromptDraft()
    const [store, setStore] = createStore({ ids: [] as string[] })
    const [enabled, setEnabled] = kv.signal("session_tabs_enabled", false)
    const [inaccessible, setInaccessible] = createSignal(new Set<string>())

    createEffect(() => {
      if (enabled() || store.ids.length === 0) return
      store.ids.forEach((id) => drafts.clear(id))
      setStore("ids", [])
    })

    createEffect(() => {
      if (!enabled() || route.data.type !== "session") return
      const sessionID = route.data.sessionID
      if (inaccessible().has(sessionID)) return
      const next = touchSessionTab(store.ids, sessionID)
      if (next.every((id, index) => id === store.ids[index]) && next.length === store.ids.length) return
      store.ids.filter((id) => !next.includes(id)).forEach((id) => drafts.clear(id))
      setStore("ids", next)
    })

    const tabs = createMemo(() =>
      store.ids.map((id) => ({ id, title: sync.session.get(id)?.title ?? id })),
    )

    const remove = (sessionID: string) => {
      if (!store.ids.includes(sessionID)) return
      batch(() => {
        drafts.clear(sessionID)
        setStore("ids", (ids) => removeSessionTab(ids, sessionID))
      })
    }

    const invalidate = (sessionID: string) => {
      setInaccessible((ids) => new Set(ids).add(sessionID))
      remove(sessionID)
    }

    onCleanup(event.on("session.deleted", (event) => invalidate(event.properties.info.id)))
    onCleanup(
      event.on("session.updated", (event) => {
        if (event.properties.info.time.archived !== undefined) {
          invalidate(event.properties.info.id)
          return
        }
        if (inaccessible().has(event.properties.info.id)) {
          setInaccessible((ids) => {
            const next = new Set(ids)
            next.delete(event.properties.info.id)
            return next
          })
        }
      }),
    )

    return {
      enabled,
      setEnabled,
      tabs,
      async open(sessionID: string) {
        const session = await loadOpenSession({
          sessionID,
          get: async (sessionID) => {
            const result = await sdk.client.session.get({ sessionID }, { throwOnError: true })
            return { data: result.data }
          },
        })
        if (!session) {
          invalidate(sessionID)
          return false
        }
        if (inaccessible().has(sessionID)) {
          setInaccessible((ids) => {
            const next = new Set(ids)
            next.delete(sessionID)
            return next
          })
        }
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
          setStore("ids", (ids) => removeSessionTab(ids, sessionID))
        })
        return true
      },
    }
  },
})
