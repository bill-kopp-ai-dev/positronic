import path from "path"
import { onMount } from "solid-js"
import { createStore, produce, unwrap } from "solid-js/store"
import type { AgentPart, FilePart, TextPart } from "@opencode-ai/sdk/v2"
import { createSimpleContext } from "../context/helper"
import { useTuiPaths } from "../context/runtime"
import { appendText, readText, writeText } from "../util/persistence"

export type PromptInfo = {
  input: string
  mode?: "normal" | "shell"
  parts: (
    | Omit<FilePart, "id" | "messageID" | "sessionID">
    | Omit<AgentPart, "id" | "messageID" | "sessionID">
    | (Omit<TextPart, "id" | "messageID" | "sessionID"> & {
        source?: {
          text: {
            start: number
            end: number
            value: string
          }
        }
      })
  )[]
}

export const MAX_HISTORY_ENTRIES = 50

export function parsePromptHistory(text: string) {
  return text
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line) as PromptInfo
      } catch {
        return undefined
      }
    })
    .filter((line): line is PromptInfo => line !== undefined)
    .slice(-MAX_HISTORY_ENTRIES)
}

export function isDuplicateEntry(previous: PromptInfo | undefined, next: PromptInfo): boolean {
  if (!previous) return false
  return JSON.stringify(previous) === JSON.stringify(next)
}

export function mergePromptHistory(loaded: readonly PromptInfo[], appended: readonly PromptInfo[]) {
  return [...loaded, ...appended].reduce<PromptInfo[]>((history, entry) => {
    if (!isDuplicateEntry(history.at(-1), entry)) history.push(entry)
    return history
  }, []).slice(-MAX_HISTORY_ENTRIES)
}

export function createHistoryNavigation(entries: () => readonly PromptInfo[]) {
  let index = 0
  let draft: { prompt: PromptInfo; cursor: number } | undefined
  return {
    reset() {
      index = 0
      draft = undefined
    },
    move(direction: 1 | -1, current: { prompt: PromptInfo; cursor: number }) {
      const next = index + direction
      if (next > 0 || -next > entries().length) return undefined
      if (index === 0) draft = structuredClone(current)
      index = next
      if (index === 0) return draft
      const prompt = entries().at(index)
      if (!prompt) return undefined
      return { prompt: structuredClone(unwrap(prompt)), cursor: direction < 0 ? 0 : prompt.input.length }
    },
  }
}

export const { use: usePromptHistory, provider: PromptHistoryProvider } = createSimpleContext({
  name: "PromptHistory",
  init: () => {
    const paths = useTuiPaths()
    const historyPath = path.join(paths.state, "prompt-history.jsonl")
    onMount(async () => {
      const lines = parsePromptHistory(await readText(historyPath).catch(() => ""))
      // A prompt can be submitted while the initial read is in flight. Keep
      // those entries instead of replacing the in-memory history with the
      // older file snapshot when it completes.
      const history = mergePromptHistory(lines, store.history)
      setStore("history", history)

      // Rewrite valid retained entries to self-heal corruption and enforce the limit.
      if (history.length > 0)
        writeText(historyPath, history.map((line) => JSON.stringify(line)).join("\n") + "\n").catch(() => {})
    })

    const [store, setStore] = createStore({
      history: [] as PromptInfo[],
    })

    return {
      entries: () => store.history,
      append(item: PromptInfo) {
        const entry = structuredClone(unwrap(item))
        if (isDuplicateEntry(store.history.at(-1), entry)) {
          return
        }
        let trimmed = false
        setStore(
          produce((draft) => {
            draft.history.push(entry)
            if (draft.history.length > MAX_HISTORY_ENTRIES) {
              draft.history = draft.history.slice(-MAX_HISTORY_ENTRIES)
              trimmed = true
            }
          }),
        )

        if (trimmed) {
          writeText(historyPath, store.history.map((line) => JSON.stringify(line)).join("\n") + "\n").catch(() => {})
          return
        }
        appendText(historyPath, JSON.stringify(entry) + "\n").catch(() => {})
      },
    }
  },
})
