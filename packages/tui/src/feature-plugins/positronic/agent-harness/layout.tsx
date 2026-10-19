/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createSignal, onCleanup, onMount } from "solid-js"
import { createStore } from "solid-js/store"
import { useRoute } from "../../../context/route"
import { openEditor } from "../../../editor"
import { navigateToReturnRoute } from "../projects/frame"
import {
  DOCUMENTS,
  FILENAMES,
  HarnessRequestError,
  readDocument,
  writeDocument,
  type DocumentId,
  type HarnessDocument,
} from "./api"
import { useHarnessBindings, type Mode } from "./bindings"
import { createHarnessReader } from "./reader"
import { HarnessScreen } from "./screen"
export { HarnessScreen } from "./screen"

type Entry = { document?: HarnessDocument; loading: boolean; error?: string }
type Draft = { base: HarnessDocument; value: string }

// Kept separate from the view so async state transitions can be exercised with
// real request/response objects and a controlled editor, without a terminal.
export function createHarnessController(api: TuiPluginApi, editor = openEditor) {
  const [active, setActive] = createSignal<DocumentId>("agents")
  const [mode, setMode] = createSignal<Mode>("browse")
  const [status, setStatus] = createSignal("")
  const [draft, setDraft] = createSignal<Draft>()
  const [pending, setPending] = createSignal<HarnessDocument>()
  const [entries, setEntries] = createStore<Record<DocumentId, Entry>>({
    agents: { loading: false },
    soul: { loading: false },
    user: { loading: false },
  })
  const generations = { agents: 0, soul: 0, user: 0 }
  const lifecycle = { alive: true, destination: undefined as (() => void) | undefined }
  const busy = () => mode() === "busy"
  const blocked = () => busy() || !!draft() || mode() !== "browse"

  async function load(id: DocumentId) {
    const generation = ++generations[id]
    setEntries(id, { loading: true, error: undefined })
    const result = await readDocument(api, id).then(
      (document) => ({ document }),
      (error: unknown) => ({
        error: error instanceof HarnessRequestError ? error.message : "Unable to read document",
      }),
    )
    if (!lifecycle.alive || generation !== generations[id]) return
    if ("error" in result) {
      setEntries(id, { loading: false, error: result.error })
      return
    }
    setEntries(id, { loading: false, error: undefined, document: result.document })
    return result.document
  }
  function select(id: DocumentId) {
    if (blocked()) return
    setActive(id)
    setStatus("")
    if (!entries[id].document && !entries[id].loading) void load(id)
  }
  async function refresh() {
    if (mode() !== "browse") return
    await load(active()) // Deliberately does not change a retained draft or its base.
  }
  async function edit() {
    if (mode() !== "browse") return
    const id = active()
    setMode("busy")
    const current = await load(id)
    if (!lifecycle.alive) return
    if (!current) {
      setMode("browse")
      return
    }
    if (!current.editable) {
      setStatus("Read only: editing requires the local host channel")
      setMode("browse")
      return
    }
    const retained = draft()
    if (retained) {
      setPending(current)
      setMode("reconcile")
      return
    }
    if (!current.exists) {
      setPending(current)
      setMode("create")
      return
    }
    await launch(current, current.content)
  }
  async function launch(base: HarnessDocument, value: string) {
    setMode("busy")
    const result = await editor({
      renderer: api.renderer,
      value,
      filename: base.filename,
      extension: "md",
      maxBytes: 1024 * 1024,
    }).catch(() => ({ _tag: "read-error" as const, message: "Unable to read editor draft" }))
    if (!lifecycle.alive) return
    if (result._tag !== "ok") {
      setStatus(
        result._tag === "exit"
          ? "Editor cancelled; document unchanged"
          : result._tag === "spawn-error"
            ? "Unable to start the editor. Check VISUAL/EDITOR in Help"
            : result._tag === "no-editor"
              ? "Set VISUAL or EDITOR to open an editor (for example, nvim). ? Help"
              : result.message,
      )
      setMode("browse")
      return
    }
    if (result.value === base.content && (base.exists || result.value.length === 0)) {
      setDraft(undefined)
      setStatus("No changes")
      setMode("browse")
      return
    }
    const next = { base, value: result.value }
    setDraft(next)
    if (next.value.length > base.writeLimit) {
      setStatus(`Draft exceeds ${base.writeLimit} UTF-16 units. e Recover and reduce`)
      setMode("browse")
      return
    }
    await save(next)
  }
  async function save(next: Draft) {
    setStatus("Saving…")
    const saved = await writeDocument(api, next.base.id, next.value, next.base.revision).then(
      (document) => ({ document }),
      (error: unknown) => ({
        error: error instanceof HarnessRequestError ? error : new HarnessRequestError(0, "transport"),
      }),
    )
    if (!lifecycle.alive) return
    if ("document" in saved) {
      ++generations[next.base.id]
      setEntries(next.base.id, { document: saved.document, loading: false, error: undefined })
      setDraft(undefined)
      setStatus(`${saved.document.filename} saved. Changes apply on the next turn.`)
      const refreshed = await load(next.base.id)
      if (lifecycle.alive && !refreshed) setStatus("Document saved; unable to refresh. R Retry")
    } else {
      setStatus(saved.error.message)
      // A response can be lost after publication. GET can establish that the
      // draft is persisted, but never supplies a fresh revision for auto-retry.
      if (saved.error.status === 0 || saved.error.status >= 500) {
        const current = await load(next.base.id)
        if (lifecycle.alive && current?.exists && current.content === next.value) {
          setDraft(undefined)
          setStatus("Draft content is already saved on the server")
        }
      }
    }
    if (lifecycle.alive) setMode("browse")
  }
  function navigate(destination: () => void) {
    if (busy()) return false
    if (draft()) {
      lifecycle.destination = destination
      setMode("discard")
      return false
    }
    return true
  }
  function confirm() {
    if (mode() === "discard") {
      const destination = lifecycle.destination
      lifecycle.destination = undefined
      setDraft(undefined)
      setMode("browse")
      destination?.()
      return
    }
    const base = pending()
    if (!base || (mode() !== "create" && mode() !== "reconcile")) return
    setPending(undefined)
    return launch(base, draft()?.value ?? base.content)
  }
  function cancel() {
    if (busy()) return
    lifecycle.destination = undefined
    setPending(undefined)
    setMode("browse")
  }
  return {
    active,
    mode,
    status,
    draft,
    pending,
    entries,
    busy,
    blocked,
    load,
    select,
    refresh,
    edit,
    confirm,
    cancel,
    navigate,
    help() {
      if (!busy()) setMode("help")
    },
    search() {
      if (mode() === "browse") setMode("search")
    },
    dispose() {
      lifecycle.alive = false
      DOCUMENTS.forEach((id) => {
        ++generations[id]
      })
    },
  }
}

export function AgentHarnessLayout(props: { api: TuiPluginApi }) {
  const route = useRoute()
  const state = createHarnessController(props.api)
  const reader = createHarnessReader(state)
  const removeGuard = route.guard((destination) => state.navigate(() => route.navigate(destination)))
  onCleanup(() => {
    removeGuard()
    state.dispose()
  })
  onMount(() => {
    void state.load("agents")
  })
  useHarnessCommands(props.api, state, reader)
  return <HarnessScreen api={props.api} state={state} reader={reader} select={reader.select} />
}

export function useHarnessCommands(
  api: TuiPluginApi,
  state: ReturnType<typeof createHarnessController>,
  reader: ReturnType<typeof createHarnessReader>,
) {
  useHarnessBindings(state.mode, {
    tab1: () => reader.select("agents"),
    tab2: () => reader.select("soul"),
    tab3: () => reader.select("user"),
    edit: () => {
      void state.edit()
    },
    refresh: () => {
      void state.refresh()
    },
    help: state.help,
    close: () => navigateToReturnRoute(api),
    confirm: state.confirm,
    cancel: state.cancel,
    source: reader.toggleSource,
    search: state.search,
    nextMatch: () => reader.moveMatch(1),
    previousMatch: () => reader.moveMatch(-1),
    nextSection: () => reader.moveSection(1),
    previousSection: () => reader.moveSection(-1),
    clearSearch: () => reader.query(""),
  })
}
