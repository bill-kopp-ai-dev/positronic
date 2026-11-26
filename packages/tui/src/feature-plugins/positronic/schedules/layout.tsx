/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { useTerminalDimensions } from "@opentui/solid"
import { createEffect, createMemo, createResource, createSignal, Match, onMount, Show, Switch } from "solid-js"
import { HeartbeatContent } from "../heartbeat/layout"
import { Card } from "../projects/chrome"
import { Frame, navigateToReturnRoute } from "../projects/frame"
import { schedulesApi, ScheduleRequestError } from "./api"
import { useScheduleBindings } from "./bindings"
import { ScheduleBrowse } from "./browse"
import { ask } from "./confirm"
import { ConfirmDeleteSchedule } from "./confirm-delete"
import { ScheduleDetail, type DetailTab } from "./detail"
import { editSchedulePrompt } from "./edit"
import { ScheduleGrantsView } from "./grants-view"
import { errorMessage } from "./presentation"
import { reconcileSelection, type Selection } from "./reconcile"
import { ScheduleTabs, type ScheduleTab } from "./tabs"
import type { Mode, ScheduleRead, ScheduleSession, ScheduleSummary } from "./types"

function chooseSession(api: TuiPluginApi, projectKey: string, sessions: ScheduleSession[], current?: string) {
  return new Promise<string | undefined>((done) => {
    api.ui.dialog.replace(
      () => (
        <api.ui.DialogSelect
          title={`Choose a V2 session in ${projectKey}`}
          options={sessions.map((session) => ({
            title: session.title || session.id,
            value: session.id,
            description: `${session.id} · ${session.directory}`,
          }))}
          current={current}
          onSelect={(option) => {
            done(option.value)
            api.ui.dialog.clear()
          }}
        />
      ),
      () => done(undefined),
    )
  })
}

export function ScheduleWorkshopLayout(props: { api: TuiPluginApi }) {
  const dimensions = useTerminalDimensions()
  const compact = createMemo(() => dimensions().width < 80)
  const [tab, setTab] = createSignal<ScheduleTab>("schedules")
  const [pane, setPane] = createSignal<"list" | "detail">("list")
  const [detailTab, setDetailTab] = createSignal<DetailTab>("definition")
  const [mode, setMode] = createSignal<Mode>("browse")
  const [heartbeatEmpty, setHeartbeatEmpty] = createSignal(false)
  const [filter, setFilter] = createSignal("")
  const [items, setItems] = createSignal<ScheduleSummary[]>([])
  const [loading, setLoading] = createSignal(true)
  const [pending, setPending] = createSignal(false)
  const [notice, setNotice] = createSignal("")
  const [selection, setSelection] = createSignal<Selection>()
  const [conflict, setConflict] = createSignal<{ name: string; prompt: string; expected: ScheduleRead["schedule"] }>()
  const [grantsName, setGrantsName] = createSignal<string>()
  const [grantsLoading, setGrantsLoading] = createSignal(false)
  const [confirmDeleteInput, setConfirmDeleteInput] = createSignal("")
  const [confirmDeleteError, setConfirmDeleteError] = createSignal<string>()
  const [confirmDeletePending, setConfirmDeletePending] = createSignal(false)

  const visible = createMemo(() =>
    items().filter((item) => {
      const words = filter().toLowerCase().split(/\s+/).filter(Boolean)
      const haystack =
        `${item.schedule.name} ${item.schedule.kind} ${item.schedule.trigger} ${item.schedule.projectKey ?? ""}`.toLowerCase()
      return words.every((word) => haystack.includes(word))
    }),
  )
  const [index, setIndex] = createSignal(0)
  const selected = createMemo(() => reconcileSelection(visible(), selection(), index()))
  const selectedName = createMemo(() => selected()?.schedule.name)
  const [read, { refetch: refetchRead }] = createResource(selectedName, (name) => schedulesApi.get(props.api, name))
  const [runs, { refetch: refetchRuns }] = createResource(
    () => (detailTab() === "runs" ? selectedName() : undefined),
    (name) => schedulesApi.history(props.api, name),
  )
  const confirmDeleteMatched = createMemo(
    () => selectedName() !== undefined && confirmDeleteInput() === `delete ${selectedName()}`,
  )

  createEffect(() => {
    if (index() >= visible().length) setIndex(Math.max(0, visible().length - 1))
  })

  async function refresh() {
    setLoading(true)
    try {
      const response = await schedulesApi.list(props.api)
      setItems(response.schedules)
      setNotice("")
    } catch (cause) {
      setNotice(errorMessage(cause))
    } finally {
      setLoading(false)
    }
  }
  onMount(() => {
    void refresh()
  })

  function select(offset: number) {
    const next = Math.min(Math.max(index() + offset, 0), visible().length - 1)
    setIndex(next)
    const item = visible()[next]
    setSelection(item ? { id: item.schedule.id, name: item.schedule.name } : undefined)
  }

  async function mutate(action: "pause" | "resume") {
    const name = selectedName()
    if (!name || pending()) return
    setPending(true)
    try {
      await schedulesApi[action](props.api, name)
      await refresh()
      await refetchRead()
      setNotice(`${name} ${action === "pause" ? "paused" : "resumed"}.`)
    } catch (cause) {
      setNotice(errorMessage(cause))
    } finally {
      setPending(false)
    }
  }

  async function openGrantsView() {
    const name = selectedName()
    if (!name || pending() || grantsLoading()) return
    setGrantsName(name)
    setGrantsLoading(true)
    setMode("grants-view")
    void Promise.resolve(refetchRead()).then(
      () => setGrantsLoading(false),
      () => setGrantsLoading(false),
    )
  }

  function cancelGrantsView() {
    setMode("browse")
    setGrantsName(undefined)
  }

  async function retryBlocked() {
    const name = selectedName()
    if (!name || pending()) return
    setPending(true)
    try {
      const history = await schedulesApi.history(props.api, name)
      const run = history.runs.find((item) => item.status === "blocked" || item.status === "uncertain")
      if (!run) {
        setNotice(`No blocked or uncertain run for ${name}.`)
        return
      }
      let acknowledge = false
      if (run.status === "uncertain") {
        setMode("dialog")
        acknowledge = await ask(props.api, "Outcome uncertain; retry may duplicate an external action. Type retry-possible-duplicate", "") === "retry-possible-duplicate"
        setMode("browse")
        if (!acknowledge) return
      }
      const result = await schedulesApi.retry(props.api, name, run.id, acknowledge)
      await refetchRuns()
      setNotice(`Retry queued for run ${result.run.id} (attempt ${result.run.attempts}).`)
    } catch (cause) {
      setNotice(errorMessage(cause))
    } finally {
      setPending(false)
    }
  }

  async function edit() {
    const name = selectedName()
    if (!name || pending()) return
    setPending(true)
    setMode("edit")
    try {
      const previous = conflict()?.name === name ? conflict() : undefined
      const current = previous ? { schedule: previous.expected } : await schedulesApi.get(props.api, name)
      const editor = await editSchedulePrompt(props.api, name, previous?.prompt ?? current.schedule.prompt)
      if (editor._tag !== "ok") {
        setNotice(
          (editor._tag === "no-editor" || editor._tag === "read-error")
            ? editor.message
            : editor._tag === "exit"
              ? "Editor cancelled."
              : errorMessage(editor.cause),
        )
        return
      }
      setConflict({ name, prompt: editor.value, expected: current.schedule })
      let confirmAuthorizationInvalidation = false
      if (editor.value.trim() !== current.schedule.prompt && current.schedule.grants?.length && current.schedule.approvalFingerprint) {
        setMode("dialog")
        const answer = await ask(props.api, `Editing ${name} may invalidate its approval. Type "invalidate ${name}" to save; reapprove grants before it runs.`, "")
        if (answer !== `invalidate ${name}`) {
          setNotice("Edit cancelled. Draft kept; press e to reopen it.")
          return
        }
        confirmAuthorizationInvalidation = true
        setMode("edit")
      }
      const updated = await schedulesApi.update(props.api, name, editor.value, current.schedule, confirmAuthorizationInvalidation)
      setConflict(undefined)
      await refresh()
      await refetchRead()
      setNotice(updated.authorizationInvalidated
        ? `Approval stale. Reauthorize in CLI, then press Shift+R to retry a blocked run; retry is manual.`
        : `Updated ${updated.schedule.name}.`)
    } catch (cause) {
      setNotice(
        cause instanceof ScheduleRequestError && cause.status === 409
          ? "Definition changed. Draft kept. Press L to reload the snapshot, then e to reopen the draft."
          : errorMessage(cause),
      )
    } finally {
      setPending(false)
      setMode("browse")
    }
  }

  async function changeTarget() {
    const name = selectedName()
    if (!name || pending()) return
    setPending(true)
    try {
      const current = await schedulesApi.get(props.api, name)
      const projectKey = current.schedule.target?.generation === "v2" ? current.schedule.target.projectKey : current.schedule.projectKey
      if (!projectKey) {
        setNotice("Select a registered project before choosing a V2 session target.")
        return
      }
      const eligible = await schedulesApi.sessions(props.api, projectKey)
      if (eligible.sessions.length === 0) {
        setNotice(`No eligible V2 sessions in project ${projectKey}.`)
        return
      }
      setMode("dialog")
      const answer = await chooseSession(
        props.api,
        projectKey,
        eligible.sessions,
        current.schedule.target?.generation === "v2" ? current.schedule.target.sessionID : eligible.sessions[0]!.id,
      )
      setMode("browse")
      if (answer === undefined) return
      const selectedSession = eligible.sessions.find((session) => session.id === answer.trim())
      if (!selectedSession) {
        setNotice("Choose one of the listed eligible session IDs.")
        return
      }
      const updated = await schedulesApi.updateTarget(props.api, name, { generation: "v2", sessionID: selectedSession.id, projectKey: selectedSession.projectKey, projectPath: selectedSession.projectPath }, current.schedule)
      await refresh()
      await refetchRead()
      setNotice(updated.authorizationInvalidated ? "Target updated; approval is stale and grants require reapproval." : "V2 target updated.")
    } catch (cause) {
      setNotice(errorMessage(cause))
    } finally {
      setPending(false)
      setMode("browse")
    }
  }

  async function reloadConflict() {
    const draft = conflict()
    if (!draft) return
    try {
      const current = await schedulesApi.get(props.api, draft.name)
      setConflict({ ...draft, expected: current.schedule })
      setNotice("Snapshot reloaded; press e to review and save the draft.")
    } catch (cause) {
      setNotice(errorMessage(cause))
    }
  }

  async function remove() {
    const name = selectedName()
    if (!name || pending()) return
    setConfirmDeleteInput("")
    setConfirmDeleteError(undefined)
    setMode("confirm-delete")
  }

  async function commitDelete() {
    const name = selectedName()
    if (!name || pending()) return
    setConfirmDeletePending(true)
    setConfirmDeleteError(undefined)
    try {
      const result = await schedulesApi.delete(props.api, name)
      setSelection(undefined)
      await refresh()
      setNotice(result.deleted ? `Deleted ${name}. Historical runs remain in storage.` : `${name} was already absent.`)
      setMode("browse")
    } catch (cause) {
      setConfirmDeleteError(errorMessage(cause))
    } finally {
      setConfirmDeletePending(false)
    }
  }

  function resetConfirmDelete() {
    setConfirmDeleteInput("")
    setConfirmDeleteError(undefined)
    setMode("browse")
  }

  async function filterList() {
    setMode("dialog")
    const value = await ask(props.api, "Filter schedules", filter())
    setMode("browse")
    if (value !== undefined) {
      setFilter(value)
      setIndex(0)
      setSelection(undefined)
    }
  }

  const actions = {
    previous: () => select(-1),
    next: () => select(1),
    tabSchedules: () => {
      if (mode() === "browse") setTab("schedules")
    },
    tabHeartbeats: () => {
      if (mode() === "browse") setTab("heartbeats")
    },
    pane: () => setPane(pane() === "list" ? "detail" : "list"),
    definition: () => setDetailTab("definition"),
    prompt: () => setDetailTab("prompt"),
    runs: () => setDetailTab("runs"),
    edit: () => void edit(),
    target: () => void changeTarget(),
    grants: () => void openGrantsView(),
    cancelGrantsView,
    retryBlocked: () => void retryBlocked(),
    pause: () => void mutate("pause"),
    resume: () => void mutate("resume"),
    delete: () => void remove(),
    confirmDelete: () => {
      if (!confirmDeleteMatched() || confirmDeletePending()) return
      void commitDelete()
    },
    cancelDelete: () => resetConfirmDelete(),
    filter: () => void filterList(),
    refresh: () => void refresh(),
    reload: () => void reloadConflict(),
    help: () => setMode("help"),
    back: () => (mode() === "help" ? setMode("browse") : navigateToReturnRoute(props.api)),
  }
  useScheduleBindings(mode, tab, actions)

  return (
    <Frame
      api={props.api}
      title={`Schedule Workshop › ${tab() === "schedules" ? "Schedules" : "Heartbeats"}`}
      hint={notice() || (filter() ? `Filter: ${filter()}` : "")}
      status={
        mode() === "confirm-delete"
          ? "Type 'delete <name>' to confirm"
          : mode() === "grants-view"
            ? grantsLoading() || read.loading
              ? `Loading grants for ${grantsName()}...`
              : read.error
                ? `Unable to load grants for ${grantsName()}`
                : `Viewing grants for ${grantsName()}`
            : mode() === "help"
              ? "Keyboard shortcuts"
          : pending()
            ? "Saving..."
            : tab() === "schedules"
              ? `${visible().length} schedules`
              : "heartbeat"
      }
      keymap={
        mode() === "confirm-delete"
          ? confirmDeleteMatched()
            ? "↵ delete schedule · esc/ctrl+c cancel"
            : "↵ disabled · esc/ctrl+c cancel"
          : mode() === "grants-view"
            ? "esc/ctrl+c/q close"
            : mode() === "help"
              ? "esc/? close help"
          : tab() === "schedules"
            ? "1/2 tabs · e edit · t target · a stored grants · p pause · r resume · R retry blocked · x delete"
            : heartbeatEmpty()
              ? "1/2 tabs · s set · o OpenClaw · e Hermes · p pause · r resume · c clear · F5 refresh"
              : "1/2 tabs · s set · p pause · r resume · c clear · F5 refresh"
      }
    >
      <ScheduleTabs api={props.api} active={tab()} onSelect={(next) => {
        if (mode() === "browse") setTab(next)
      }} />
      <Show when={mode() === "help"}>
        <Card api={props.api} title="Keyboard shortcuts">
          <text>1/2 tabs · Tab list/detail · ↑/↓ select · / filter · F5 refresh · ? help · Esc close</text>
          <text>Schedules: e edit prompt · t choose V2 session · a view stored grants · p pause · r resume · R retry blocked · x delete · d/o/h detail tabs</text>
          <text>Create: positronic schedule add &lt;name&gt; ... · Change grants: positronic schedule authorize &lt;name&gt; ...</text>
          <text>After edit conflict: L reloads the snapshot; e reopens the saved draft.</text>
        </Card>
      </Show>
      <Show
        when={tab() === "schedules"}
        fallback={
          <HeartbeatContent
            api={props.api}
            active={tab() === "heartbeats" && mode() === "browse"}
            onDialogChange={(open) => setMode(open ? "dialog" : "browse")}
            onEmptyChange={setHeartbeatEmpty}
          />
        }
      >
        <box flexDirection="row" flexGrow={1} minHeight={0}>
          <Show when={!compact() || (pane() === "list" && mode() !== "grants-view")}>
            <ScheduleBrowse
              api={props.api}
              items={visible()}
              selected={selected()}
              loading={loading()}
              filtered={Boolean(filter())}
              compact={compact()}
              onSelect={(item, next) => {
                if (mode() === "grants-view") return
                setSelection({ id: item.schedule.id, name: item.schedule.name })
                setIndex(next)
              }}
            />
          </Show>
          <Switch>
            <Match when={mode() === "confirm-delete" && selected()}>
              {(item) => (
                <ConfirmDeleteSchedule
                  api={props.api}
                  name={item().schedule.name}
                  input={confirmDeleteInput()}
                  onInputChange={setConfirmDeleteInput}
                  status={
                    confirmDeletePending() ? "loading" : confirmDeleteError() ? "error" : "idle"
                  }
                  errorMessage={confirmDeleteError()}
                />
              )}
            </Match>
            <Match when={mode() === "grants-view" && grantsName()}>
              {(name) => (
                <ScheduleGrantsView
                  api={props.api}
                  name={name()}
                  compact={compact()}
                  loading={grantsLoading() || read.loading}
                  error={read.error ? errorMessage(read.error) : undefined}
                  schedule={read.error ? undefined : read()?.schedule?.name === name() ? read()?.schedule : undefined}
                  authorization={read.error ? undefined : read()?.schedule?.name === name() ? read()?.authorization : undefined}
                />
              )}
            </Match>
            <Match when={!compact() || pane() === "detail"}>
              <ScheduleDetail
                api={props.api}
                selected={selected()}
                read={read.error ? undefined : read()}
                tab={detailTab()}
                onTab={setDetailTab}
                runs={runs()}
                runsLoading={runs.loading}
                runsError={runs.error}
                draft={conflict()}
              />
            </Match>
          </Switch>
        </box>
      </Show>
    </Frame>
  )
}
