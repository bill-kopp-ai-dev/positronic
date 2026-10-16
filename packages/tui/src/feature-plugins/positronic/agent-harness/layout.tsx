/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import type { ScrollBoxRenderable } from "@opentui/core"
import { createMemo, createSignal, onCleanup, onMount, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { useRoute } from "../../../context/route"
import { openEditor } from "../../../editor"
import { Frame, navigateToReturnRoute } from "../projects/frame"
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
import { HarnessPreview, HarnessTabs, RecoveryPreview } from "./tabs"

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
      (error: unknown) => ({ error: error instanceof HarnessRequestError ? error.message : "Unable to read document" }),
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
          ? "Editor cancelled; no write"
          : result._tag === "spawn-error"
            ? "Unable to start editor"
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
      setStatus(`Draft exceeds ${base.writeLimit} UTF-16 units; e to reduce and reconcile`)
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
      setStatus("Saved — applied on the next turn")
      const refreshed = await load(next.base.id)
      if (lifecycle.alive && !refreshed) setStatus("Saved; unable to refresh — R retry")
    } else {
      setStatus(saved.error.message)
      // A response can be lost after publication. GET can establish that the
      // draft is persisted, but never supplies a fresh revision for auto-retry.
      if (saved.error.status === 0 || saved.error.status >= 500) {
        const current = await load(next.base.id)
        if (lifecycle.alive && current?.exists && current.content === next.value) {
          setDraft(undefined)
          setStatus("Draft content is already persisted on the server")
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
  const scroll = { box: undefined as ScrollBoxRenderable | undefined, positions: { agents: 0, soul: 0, user: 0 } }
  const removeGuard = route.guard((destination) => state.navigate(() => route.navigate(destination)))
  onCleanup(() => {
    removeGuard()
    state.dispose()
  })
  onMount(() => {
    void state.load("agents")
  })
  function select(id: DocumentId) {
    if (state.blocked()) return
    if (scroll.box) scroll.positions[state.active()] = scroll.box.scrollTop
    state.select(id)
    queueMicrotask(() => {
      scroll.box?.scrollTo(scroll.positions[id])
    })
  }
  useHarnessBindings(state.mode, {
    tab1: () => select("agents"),
    tab2: () => select("soul"),
    tab3: () => select("user"),
    edit: () => {
      void state.edit()
    },
    refresh: () => {
      void state.refresh()
    },
    help: state.help,
    close: () => navigateToReturnRoute(props.api),
    confirm: state.confirm,
    cancel: state.cancel,
  })
  return (
    <HarnessScreen
      api={props.api}
      state={state}
      select={select}
      scrollRef={(box) => {
        scroll.box = box
      }}
    />
  )
}

export function HarnessScreen(props: {
  api: TuiPluginApi
  state: ReturnType<typeof createHarnessController>
  select: (id: DocumentId) => void
  scrollRef?: (box: ScrollBoxRenderable) => void
}) {
  const state = props.state
  const current = createMemo(() => state.entries[state.active()])
  const recovery = () => state.mode() === "reconcile"
  return (
    <Frame
      api={props.api}
      title="Agent Harness"
      compact
      status={state.busy() ? "Working…" : "global"}
      headerHint={state.busy() ? "working" : "? help · esc close"}
      keymap={
        state.mode() === "browse"
          ? "e edit · R refresh · 1/2/3 tabs"
          : state.mode() === "busy"
            ? ""
            : state.mode() === "help"
              ? "? / q / esc back"
              : "y confirm · n / esc cancel"
      }
    >
      <Show when={state.status()}>
        <text flexShrink={0} wrapMode="word">
          {state.status()}
        </text>
      </Show>
      <HarnessTabs api={props.api} active={state.active()} blocked={state.blocked()} select={props.select} />
      <text flexShrink={0} wrapMode="word" fg={props.api.theme.current.textMuted}>
        {current().document?.path ?? FILENAMES[state.active()]}
      </text>
      <Show when={current().document}>
        {(document) => (
          <text flexShrink={0} fg={props.api.theme.current.textMuted}>
            {document().editable ? "Local host editing" : "Read only"} · write {document().writeLimit} UTF-16 units
            {document().content.length > document().writeLimit ? " · over write limit: reduce to save" : ""}
          </text>
        )}
      </Show>
      <Show when={state.mode() === "help"}>
        <text flexShrink={0}>1/2/3 or click: document · e: edit with VISUAL/EDITOR (e.g. nvim).</text>
        <text flexShrink={0}>Save :wq · cancel :cq · :q! without prior :w makes no changes.</text>
        <text flexShrink={0}>After :w, :q! can publish the saved draft. Changes apply next turn.</text>
        <text flexShrink={0}>R refresh · arrows/PageUp/PageDown/Home/End scroll · q/esc return.</text>
        <text flexShrink={0}>
          Conflicts retain a draft in memory. e shows base/draft/current; confirm a new base, then reconcile in the
          editor. Crash/exit loses drafts.
        </text>
      </Show>
      <Show when={state.mode() === "create"}>
        <text flexShrink={0}>
          Create the absent {FILENAMES[state.active()]} by editing? Empty result creates nothing. y / n
        </text>
      </Show>
      <Show when={recovery()}>
        <text flexShrink={0}>
          Review original, draft and current below. Use CURRENT as the new base and reconcile manually in the editor? y
          / n
        </text>
      </Show>
      <Show when={state.mode() === "discard"}>
        <text flexShrink={0} fg={props.api.theme.current.warning}>
          Discard the retained draft and leave? y / n
        </text>
      </Show>
      <Show when={state.draft() && !recovery()}>
        <text flexShrink={0} fg={props.api.theme.current.warning}>
          Draft retained — e recover · R inspect server · tabs locked
        </text>
      </Show>
      <scrollbox ref={props.scrollRef} flexGrow={1} minHeight={0} focused={state.mode() === "browse" || recovery()}>
        <Show
          when={recovery() && state.draft()}
          fallback={
            <HarnessPreview
              api={props.api}
              document={current().document}
              loading={current().loading}
              error={current().error}
            />
          }
        >
          <RecoveryPreview base={state.draft()!.base.content} draft={state.draft()!.value} current={state.pending()} />
        </Show>
      </scrollbox>
    </Frame>
  )
}
