import { createStore, unwrap } from "solid-js/store"
import { createSimpleContext } from "../context/helper"
import type { PromptInfo } from "./history"

export type PromptDraft = {
  prompt: PromptInfo
  mode: "normal" | "shell"
  cursor: number
}

export const { use: usePromptDraft, provider: PromptDraftProvider } = createSimpleContext({
  name: "PromptDraft",
  init: () => {
    const [store, setStore] = createStore<Record<string, PromptDraft>>({})
    return {
      get(sessionID: string) {
        return store[sessionID]
      },
      clear(sessionID: string) {
        setStore(sessionID, undefined!)
      },
      save(sessionID: string, draft: PromptDraft) {
        if (!draft.prompt.input && draft.prompt.parts.length === 0) {
          setStore(sessionID, undefined!)
          return
        }
        setStore(sessionID, structuredClone(unwrap(draft)))
      },
    }
  },
})
