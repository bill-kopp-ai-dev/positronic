import { createStore } from "solid-js/store"
import { createSimpleContext } from "./helper"
import { batch, createEffect, createMemo } from "solid-js"
import { useSync } from "./sync"
import { useEvent } from "./event"
import path from "path"
import { useTuiPaths } from "./runtime"
import { useArgs } from "./args"
import { useSDK } from "./sdk"
import { RGBA } from "@opentui/core"
import { readJson, writeJsonAtomic } from "../util/persistence"
import { useTheme } from "./theme"
import { useToast } from "../ui/toast"
import { useRoute } from "./route"
import { usePermission } from "./permission"
import { useData } from "./data"
import { ModelV2 } from "@opencode-ai/core/model"
import { useHomeSessionDestination } from "../routes/home/session-destination"

export function eligibleLocationModels<T extends { api: { type: string; package?: string; url?: string }; enabled: boolean; status: string }>(items: T[]) {
  return items.filter((item) => item.enabled && item.status !== "deprecated" && ModelV2.supportedChatApi(item.api))
}

export type LocalTheme = {
  secondary: RGBA
  accent: RGBA
  success: RGBA
  warning: RGBA
  primary: RGBA
  error: RGBA
  info: RGBA
}

export function parseModel(model: string) {
  const [providerID, ...rest] = model.split("/")
  return {
    providerID: providerID,
    modelID: rest.join("/"),
  }
}

export function recentModels(
  model: { providerID: string; modelID: string },
  recent: { providerID: string; modelID: string }[],
) {
  const seen = new Set<string>()
  return [model, ...recent]
    .filter((item) => {
      const key = `${item.providerID}/${item.modelID}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .slice(0, 10)
    .map((item) => ({ providerID: item.providerID, modelID: item.modelID }))
}

export const { use: useLocal, provider: LocalProvider } = createSimpleContext({
  name: "Local",
  init: () => {
    const sync = useSync()
    const sdk = useSDK()
    const toast = useToast()
    const theme = useTheme().theme
    const route = useRoute()
    const paths = useTuiPaths()
    const args = useArgs()
    const event = useEvent()
    const permission = usePermission()
    const data = useData()
    const destination = useHomeSessionDestination()

    createEffect(() => {
      if (route.data.type !== "session") return
      void data.session.refresh(route.data.sessionID).catch(() => {})
    })

    const location = createMemo(() => {
      if (route.data.type !== "session") {
        const target = destination?.destination()
        const directory = target?.type === "directory" ? target.directory : data.location.default().directory
        return { directory, workspaceID: destination?.workspaceID() }
      }
      const projected = data.session.get(route.data.sessionID)
      if (projected) return projected.location
      const session = sync.session.get(route.data.sessionID)
      return session ? { directory: session.directory, workspaceID: session.workspaceID } : undefined
    })
    createEffect(() => {
      const current = location()
      if (!current) return
      void Promise.allSettled([data.location.model.refresh(current), data.location.provider.refresh(current)])
    })
    const models = createMemo(() => {
      const current = location()
      return current ? eligibleLocationModels(data.location.model.list(current) ?? []) : []
    })

    function isModelValid(model: { providerID: string; modelID: string }) {
      return models().some((item) => item.providerID === model.providerID && item.id === model.modelID)
    }

    function getFirstValidModel(...modelFns: (() => { providerID: string; modelID: string } | undefined)[]) {
      for (const modelFn of modelFns) {
        const model = modelFn()
        if (!model) continue
        if (isModelValid(model)) return model
      }
    }

    function createAgent() {
      const agents = createMemo(() => sync.data.agent.filter((agent) => agent.mode !== "subagent" && !agent.hidden))
      const visibleAgents = createMemo(() => sync.data.agent.filter((agent) => !agent.hidden))
      const [agentStore, setAgentStore] = createStore({
        current: undefined as string | undefined,
      })
      const colors = createMemo(() => [
        theme.secondary,
        theme.accent,
        theme.success,
        theme.warning,
        theme.primary,
        theme.error,
        theme.info,
      ])
      return {
        list() {
          return agents()
        },
        current() {
          return agents().find((x) => x.name === agentStore.current) ?? agents().at(0)
        },
        set(name: string) {
          if (!agents().some((x) => x.name === name))
            return toast.show({
              variant: "warning",
              message: `Agent not found: ${name}`,
              duration: 3000,
            })
          setAgentStore("current", name)
        },
        move(direction: 1 | -1) {
          batch(() => {
            const current = this.current()
            if (!current) return
            let next = agents().findIndex((x) => x.name === current.name) + direction
            if (next < 0) next = agents().length - 1
            if (next >= agents().length) next = 0
            const value = agents()[next]
            setAgentStore("current", value.name)
          })
        },
        color(name: string) {
          const index = visibleAgents().findIndex((x) => x.name === name)
          if (index === -1) return colors()[0]
          const agent = visibleAgents()[index]

          if (agent?.color) {
            const color = agent.color
            if (color.startsWith("#")) return RGBA.fromHex(color)
            // already validated by config, just satisfying TS here
            return theme[color as keyof typeof theme] as RGBA
          }
          return colors()[index % colors().length]
        },
      }
    }

    const agent = createAgent()

    function createModel() {
      const [modelStore, setModelStore] = createStore<{
        ready: boolean
        model: Record<
          string,
          {
            providerID: string
            modelID: string
          }
        >
        recent: {
          providerID: string
          modelID: string
        }[]
        favorite: {
          providerID: string
          modelID: string
        }[]
        variant: Record<string, string | undefined>
      }>({
        ready: false,
        model: {},
        recent: [],
        favorite: [],
        variant: {},
      })

      const filePath = path.join(paths.state, "model.json")
      const state = {
        pending: false,
      }

      function save() {
        if (!modelStore.ready) {
          state.pending = true
          return
        }
        state.pending = false
        void writeJsonAtomic(filePath, {
          recent: modelStore.recent,
          favorite: modelStore.favorite,
          variant: modelStore.variant,
        })
      }

      readJson<unknown>(filePath)
        .then((x) => {
          if (!x || typeof x !== "object") return
          const value = x as Record<string, unknown>
          if (Array.isArray(value.recent)) setModelStore("recent", value.recent)
          if (Array.isArray(value.favorite)) setModelStore("favorite", value.favorite)
          if (typeof value.variant === "object" && value.variant !== null)
            setModelStore("variant", value.variant as Record<string, string | undefined>)
        })
        .catch(() => {})
        .finally(() => {
          setModelStore("ready", true)
          if (state.pending) save()
        })

      const fallbackModel = createMemo(() => {
        if (args.model) {
          const { providerID, modelID } = parseModel(args.model)
          if (isModelValid({ providerID, modelID })) {
            return {
              providerID,
              modelID,
            }
          }
        }

        if (sync.data.config.model) {
          const { providerID, modelID } = parseModel(sync.data.config.model)
          if (isModelValid({ providerID, modelID })) {
            return {
              providerID,
              modelID,
            }
          }
        }

        for (const item of modelStore.recent) {
          if (isModelValid(item)) {
            return item
          }
        }

        for (const provider of sync.data.provider) {
          const modelID = sync.data.provider_default[provider.id]
          if (modelID && isModelValid({ providerID: provider.id, modelID })) return { providerID: provider.id, modelID }
        }
        const first = models()[0]
        return first ? { providerID: first.providerID, modelID: first.id } : undefined
      })

      const currentModel = createMemo(() => {
        if (route.data.type === "session") {
          const session = data.session.get(route.data.sessionID)
          if (session?.model) return { providerID: session.model.providerID, modelID: session.model.id }
          const previous = sync.data.message[route.data.sessionID]?.findLast((item) => item.role === "user")?.model
          if (previous) return { providerID: previous.providerID, modelID: previous.modelID }
          return
        }
        const a = agent.current()
        return (
          getFirstValidModel(
            () => a && modelStore.model[a.name],
            () => a && a.model,
            fallbackModel,
          ) ?? undefined
        )
      })

      let restoredSessionSelection: string | undefined
      createEffect(() => {
        if (route.data.type !== "session") {
          restoredSessionSelection = undefined
          return
        }
        const sessionID = route.data.sessionID
        const session = data.session.get(sessionID)
        if (session?.model) {
          const selected = session.model
          const key = JSON.stringify([sessionID, selected.providerID, selected.id, selected.variant])
          if (restoredSessionSelection === key) return
          restoredSessionSelection = key
          const currentAgent = agent.current()?.name
          if (currentAgent)
            setModelStore("model", currentAgent, { providerID: selected.providerID, modelID: selected.id })
          setModelStore("variant", `${selected.providerID}/${selected.id}`, selected.variant ?? "default")
          return
        }
        if (!session || restoredSessionSelection === `${sessionID}:legacy`) return
        const messages = sync.data.message[sessionID]
        const currentLocation = location()
        if (!messages || !currentLocation || !data.location.model.list(currentLocation)) return
        const last = messages.findLast((item) => item.role === "user")
        if (!last) return
        const selected = last.model
        const currentAgent = !args.agent && agent.list().some((item) => item.name === last.agent)
          ? last.agent
          : agent.current()?.name
        if (!currentAgent) return
        restoredSessionSelection = `${sessionID}:legacy`
        if (!selected || !isModelValid(selected)) return
        setModelStore("model", currentAgent, { providerID: selected.providerID, modelID: selected.modelID })
        setModelStore("variant", `${selected.providerID}/${selected.modelID}`, selected.variant ?? "default")
      })

      return {
        current: currentModel,
        fallback: fallbackModel,
        async refreshSession() {
          if (route.data.type !== "session") return currentModel()
          const sessionID = route.data.sessionID
          const result = await sdk.client.v2.session.get({ sessionID }, { throwOnError: true })
          const selected = result.data.data.model
          if (!selected) return currentModel()
          if (route.data.type === "session" && route.data.sessionID === sessionID) {
            data.session.setModel(sessionID, selected)
            const currentAgent = agent.current()
            if (currentAgent) setModelStore("model", currentAgent.name, { providerID: selected.providerID, modelID: selected.id })
          }
          return { providerID: selected.providerID, modelID: selected.id }
        },
        list: models,
        isValid: isModelValid,
        location,
        get ready() {
          return modelStore.ready
        },
        recent() {
          return modelStore.recent
        },
        favorite() {
          return modelStore.favorite
        },
        parsed: createMemo(() => {
          const value = currentModel()
          if (!value) {
            return {
              provider: "Connect a provider",
              model: "No provider selected",
              reasoning: false,
            }
          }
          const provider = data.location.provider.list(location())?.find((item) => item.id === value.providerID)
          const info = models().find((item) => item.providerID === value.providerID && item.id === value.modelID)
          return {
            provider: provider?.name ?? value.providerID,
            model: info?.name ?? value.modelID,
            reasoning: sync.data.provider.find((item) => item.id === value.providerID)?.models[value.modelID]?.capabilities?.reasoning ?? false,
          }
        }),
        async cycle(direction: 1 | -1) {
          const current = currentModel()
          if (!current) return
          const recent = modelStore.recent.filter(isModelValid)
          const index = recent.findIndex((x) => x.providerID === current.providerID && x.modelID === current.modelID)
          if (index === -1) return
          let next = index + direction
          if (next < 0) next = recent.length - 1
          if (next >= recent.length) next = 0
          const val = recent[next]
          if (!val) return
          await this.select(val)
        },
        async cycleFavorite(direction: 1 | -1) {
          const favorites = modelStore.favorite.filter((item) => isModelValid(item))
          if (!favorites.length) {
            toast.show({
              variant: "info",
              message: "Add a favorite model to use this shortcut",
              duration: 3000,
            })
            return
          }
          const current = currentModel()
          let index = -1
          if (current) {
            index = favorites.findIndex((x) => x.providerID === current.providerID && x.modelID === current.modelID)
          }
          if (index === -1) {
            index = direction === 1 ? 0 : favorites.length - 1
          } else {
            index += direction
            if (index < 0) index = favorites.length - 1
            if (index >= favorites.length) index = 0
          }
          const next = favorites[index]
          if (!next) return
          await this.select(next, { recent: true })
        },
        async select(model: { providerID: string; modelID: string }, options?: { recent?: boolean; variant?: string }) {
          if (!isModelValid(model)) return false
          const sessionID = route.data.type === "session" ? route.data.sessionID : undefined
          if (sessionID) {
            try {
              const response = await sdk.request(`/api/session/${encodeURIComponent(sessionID)}/model`, {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ model: { providerID: model.providerID, id: model.modelID, variant: options?.variant } }),
              })
              if (!response.ok) throw new Error(`model switch failed (${response.status})`)
            } catch (error) {
              toast.show({ title: "Failed to switch model", message: error instanceof Error ? error.message : String(error), variant: "error" })
              return false
            }
            if (route.data.type !== "session" || route.data.sessionID !== sessionID) return false
            data.session.setModel(sessionID, { providerID: model.providerID, id: model.modelID, variant: options?.variant })
          }
          this.set(model, options)
          return true
        },
        set(model: { providerID: string; modelID: string }, options?: { recent?: boolean }) {
          batch(() => {
            if (!isModelValid(model)) {
              toast.show({
                message: `Model ${model.providerID}/${model.modelID} is not valid`,
                variant: "warning",
                duration: 3000,
              })
              return
            }
            const a = agent.current()
            if (!a) return
            setModelStore("model", a.name, model)
            if (options?.recent) {
              setModelStore("recent", recentModels(model, modelStore.recent))
              save()
            }
          })
        },
        toggleFavorite(model: { providerID: string; modelID: string }) {
          batch(() => {
            if (!isModelValid(model)) {
              toast.show({
                message: `Model ${model.providerID}/${model.modelID} is not valid`,
                variant: "warning",
                duration: 3000,
              })
              return
            }
            const exists = modelStore.favorite.some(
              (x) => x.providerID === model.providerID && x.modelID === model.modelID,
            )
            const next = exists
              ? modelStore.favorite.filter((x) => x.providerID !== model.providerID || x.modelID !== model.modelID)
              : [model, ...modelStore.favorite]
            setModelStore(
              "favorite",
              next.map((x) => ({ providerID: x.providerID, modelID: x.modelID })),
            )
            save()
          })
        },
        variant: {
          selected() {
            if (route.data.type === "session") {
              const model = data.session.get(route.data.sessionID)?.model
              if (model) return model.variant
            }
            const m = currentModel()
            if (!m) return undefined
            const key = `${m.providerID}/${m.modelID}`
            return modelStore.variant[key]
          },
          current() {
            const v = this.selected()
            if (!v) return undefined
            if (!this.list().includes(v)) return undefined
            return v
          },
          list() {
            const m = currentModel()
            if (!m) return []
            const info = models().find((item) => item.providerID === m.providerID && item.id === m.modelID)
            return info?.variants.map((variant) => variant.id) ?? []
          },
          set(value: string | undefined) {
            const m = currentModel()
            if (!m) return
            const key = `${m.providerID}/${m.modelID}`
            setModelStore("variant", key, value ?? "default")
            save()
          },
          async cycle() {
            const variants = this.list()
            if (variants.length === 0) return
            const current = this.current()
            if (!current) {
              if (await model.select(currentModel()!, { variant: variants[0] })) this.set(variants[0])
              return
            }
            const index = variants.indexOf(current)
            if (index === -1 || index === variants.length - 1) {
              if (await model.select(currentModel()!)) this.set(undefined)
              return
            }
            if (await model.select(currentModel()!, { variant: variants[index + 1] })) this.set(variants[index + 1])
          },
        },
      }
    }

    const model = createModel()

    function createSession() {
      const [sessionStore, setSessionStore] = createStore<{
        ready: boolean
        pinned: string[]
      }>({
        ready: false,
        pinned: [],
      })

      const filePath = path.join(paths.state, "session.json")
      const state = {
        pending: false,
      }

      function save() {
        if (!sessionStore.ready) {
          state.pending = true
          return
        }
        state.pending = false
        void writeJsonAtomic(filePath, {
          pinned: sessionStore.pinned,
        })
      }

      readJson<unknown>(filePath)
        .then((x) => {
          if (!x || typeof x !== "object") return
          const pinned = (x as Record<string, unknown>).pinned
          if (Array.isArray(pinned))
            setSessionStore(
              "pinned",
              pinned.filter((item): item is string => typeof item === "string"),
            )
        })
        .catch(() => {})
        .finally(() => {
          setSessionStore("ready", true)
          if (state.pending) save()
        })

      const slots = createMemo(() => {
        const existing = new Set(sync.data.session.filter((x) => x.parentID === undefined).map((x) => x.id))
        return sessionStore.pinned.filter((id) => existing.has(id)).slice(0, 9)
      })

      function prune(sessionID: string) {
        batch(() => {
          if (sessionStore.pinned.includes(sessionID)) {
            setSessionStore(
              "pinned",
              sessionStore.pinned.filter((x) => x !== sessionID),
            )
          }
          save()
        })
      }

      event.on("session.deleted", (evt) => {
        prune(evt.properties.info.id)
      })

      return {
        get ready() {
          return sessionStore.ready
        },
        pinned() {
          return sessionStore.pinned
        },
        slots,
        isPinned(sessionID: string) {
          return sessionStore.pinned.includes(sessionID)
        },
        togglePin(sessionID: string) {
          batch(() => {
            const exists = sessionStore.pinned.includes(sessionID)
            const next = exists
              ? sessionStore.pinned.filter((x) => x !== sessionID)
              : [...sessionStore.pinned, sessionID]
            setSessionStore("pinned", next)
            save()
          })
        },
        quickSwitch(slot: number) {
          const target = slots()[slot - 1]
          if (!target) return
          if (route.data.type === "session" && route.data.sessionID === target) return
          route.navigate({ type: "session", sessionID: target })
        },
      }
    }

    const session = createSession()

    const mcp = {
      isEnabled(name: string) {
        const status = sync.data.mcp[name]
        return status?.status === "connected"
      },
      async toggle(name: string) {
        const status = sync.data.mcp[name]
        if (status?.status === "connected") {
          // Disable: disconnect the MCP
          await sdk.client.mcp.disconnect({ name })
        } else {
          // Enable/Retry: connect the MCP (handles disabled, failed, and other states)
          await sdk.client.mcp.connect({ name })
        }
      },
    }

    createEffect(() => {
      const value = agent.current()
      if (!value?.model) return
      if (isModelValid(value.model)) return
      toast.show({
        variant: "warning",
        message: `Agent ${value.name}'s configured model ${value.model.providerID}/${value.model.modelID} is not valid`,
        duration: 3000,
      })
    })

    const result = {
      model,
      agent,
      mcp,
      session,
      permission,
    }
    return result
  },
})
