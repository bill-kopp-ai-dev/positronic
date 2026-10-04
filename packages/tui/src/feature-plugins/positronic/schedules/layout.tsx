/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { useTerminalDimensions } from "@opentui/solid"
import { createEffect, createMemo, createResource, createSignal, Match, onMount, Show, Switch } from "solid-js"
import { HeartbeatContent } from "../heartbeat/layout"
import { Card } from "../projects/chrome"
import { Frame, navigateToReturnRoute } from "../projects/frame"
import { schedulesApi, ScheduleRequestError } from "./api"
import { timingFor } from "./actions"
import { useScheduleBindings } from "./bindings"
import { ScheduleBrowse } from "./browse"
import { ask } from "./confirm"
import { ConfirmDeleteSchedule } from "./confirm-delete"
import { ScheduleDetail, type DetailTab } from "./detail"
import { editSchedulePrompt } from "./edit"
import { errorMessage } from "./presentation"
import { reconcileSelection, type Selection } from "./reconcile"
import { ScheduleTabs, type ScheduleTab } from "./tabs"
import type { CreateInput, Mode, ScheduleRead, ScheduleSummary } from "./types"

async function collectGrants(
  api: TuiPluginApi,
  initial: readonly { permission: string; pattern: string }[],
): Promise<{ permission: string; pattern: string }[] | undefined> {
  const grants: { permission: string; pattern: string }[] = []
  for (let index = 0; index < 20; index++) {
    const permission = await ask(api, `Tool permission ${index + 1} (blank to finish)`, initial[index]?.permission ?? "")
    if (permission === undefined) return undefined
    if (!permission) break
    const pattern = await ask(api, `Pattern for ${permission} (* means all inputs for this tool)`, initial[index]?.pattern ?? "")
    if (pattern === undefined) return undefined
    if (!pattern) return undefined
    grants.push({ permission, pattern })
  }
  if (grants.length === 0) return []
  const summary = grants.map((grant) => `${grant.permission} → ${grant.pattern}`).join("; ")
  const confirmation = await ask(api, `Review grants: ${summary}. Type approve to enable`, "")
  return confirmation === "approve" ? grants : undefined
}
function sessionID(api: TuiPluginApi): string | undefined {
  const params: Record<string, unknown> | undefined =
    "params" in api.route.current ? api.route.current.params : undefined
  return typeof params?.sessionID === "string" ? params.sessionID : undefined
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
  const [createDraft, setCreateDraft] = createSignal<CreateInput>()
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

  async function create() {
    if (pending()) return
    setMode("dialog")
    const previous = createDraft()
    const name = await ask(props.api, "Schedule name (lowercase slug)", previous?.name ?? "")
    if (name === undefined) return setMode("browse")
    const kind = await ask(props.api, "Timing: cron, interval, or once", previous?.kind ?? "interval")
    if (kind === undefined) return setMode("browse")
    if (kind !== "cron" && kind !== "interval" && kind !== "once") {
      setNotice("Timing must be cron, interval, or once.")
      return setMode("browse")
    }
    const timing = await ask(
      props.api,
      kind === "cron"
        ? "Cron expression (five fields)"
        : kind === "interval"
          ? "Interval in milliseconds (minimum 60000)"
          : "Run at (ISO date or Unix milliseconds)",
      kind === "cron"
        ? (previous?.cron ?? "")
        : kind === "interval"
          ? String(previous?.intervalMs ?? 900000)
          : String(previous?.runAt ?? ""),
    )
    if (timing === undefined) return setMode("browse")
    const trigger = await ask(
      props.api,
      "Trigger: wake_session, run_skill, or notify_only",
      previous?.trigger ?? "notify_only",
    )
    if (trigger === undefined) return setMode("browse")
    if (trigger !== "wake_session" && trigger !== "run_skill" && trigger !== "notify_only") {
      setNotice("Choose wake_session, run_skill, or notify_only.")
      return setMode("browse")
    }
    const destination =
      trigger === "wake_session"
        ? await ask(props.api, "Session ID", previous?.sessionID ?? sessionID(props.api) ?? "")
        : trigger === "run_skill"
          ? await ask(props.api, "Skill name", previous?.skill ?? "")
          : ""
    if (destination === undefined) return setMode("browse")
    const project = await ask(
      props.api,
      "Project key or path (optional)",
      previous?.projectKey ?? previous?.projectPath ?? "",
    )
    if (project === undefined) return setMode("browse")
    const timingField = timingFor(kind, timing)
    if (!timingField) {
      setNotice("Timing value is invalid.")
      return setMode("browse")
    }
    const input: CreateInput = {
      name,
      kind,
      trigger,
      prompt: previous?.prompt ?? "",
      ...timingField,
      ...(trigger === "wake_session"
        ? { sessionID: destination }
        : trigger === "run_skill"
          ? { skill: destination }
          : {}),
      ...(project ? (project.startsWith("/") ? { projectPath: project } : { projectKey: project }) : {}),
    }
    setCreateDraft(input)
    setMode("edit")
    const editor = await editSchedulePrompt(props.api, name, input.prompt)
    setMode("browse")
    if (editor._tag !== "ok")
      return setNotice(
        editor._tag === "no-editor"
          ? editor.message
          : editor._tag === "exit"
            ? "Editor cancelled."
            : errorMessage(editor.cause),
      )
    setMode("dialog")
    const grants = await collectGrants(props.api, [])
    if (grants === undefined) return setMode("browse")
    const promptPreview = editor.value.length > 180 ? `${editor.value.slice(0, 177)}…` : editor.value
    const actionsPreview = grants.length ? grants.map((grant) => `${grant.permission} → ${grant.pattern}`).join("; ") : "none (normal policy will apply)"
    const review = await ask(
      props.api,
      `Review ${name}: ${kind} ${timing}; ${trigger}; target ${destination || "notification"}; actions ${actionsPreview}; prompt ${promptPreview}. Type create-schedule`,
      "",
    )
    if (review !== "create-schedule") return setMode("browse")
    const draft = { ...input, prompt: editor.value, ...(grants.length ? { grants } : {}) }
    setCreateDraft(draft)
    setPending(true)
    try {
      const result = await schedulesApi.create(props.api, draft)
      setCreateDraft(undefined)
      await refresh()
      setSelection({ id: result.schedule.id, name: result.schedule.name })
      setPane("detail")
      setNotice(`Created ${result.schedule.name}.`)
    } catch (cause) {
      setNotice(errorMessage(cause))
    } finally {
      setPending(false)
    }
  }

  async function authorize() {
    const name = selectedName()
    if (!name || pending()) return
    setMode("dialog")
    try {
      const current = await schedulesApi.get(props.api, name)
      const grants = await collectGrants(props.api, current.schedule.grants ?? [])
      if (grants === undefined) return
      if (!grants.length && current.schedule.grants?.length) {
        const confirmation = await ask(props.api, `Type revoke to remove all grants from ${name}`, "")
        if (confirmation !== "revoke") return
      }
      setPending(true)
      const updated = await schedulesApi.authorize(props.api, name, grants, current.schedule)
      await refresh()
      await refetchRead()
      setNotice(grants.length ? `Approved ${grants.length} grants for ${name}.` : `Revoked grants for ${name}.`)
      if (updated.schedule.grants?.length) setDetailTab("definition")
    } catch (cause) {
      setNotice(errorMessage(cause))
    } finally {
      setPending(false)
      setMode("browse")
    }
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
          editor._tag === "no-editor"
            ? editor.message
            : editor._tag === "exit"
              ? "Editor cancelled."
              : errorMessage(editor.cause),
        )
        return
      }
      setConflict({ name, prompt: editor.value, expected: current.schedule })
      const updated = await schedulesApi.update(props.api, name, editor.value, current.schedule)
      setConflict(undefined)
      await refresh()
      await refetchRead()
      setNotice(`Updated ${updated.schedule.name}.`)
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
    tabSchedules: () => setTab("schedules"),
    tabHeartbeats: () => setTab("heartbeats"),
    pane: () => setPane(pane() === "list" ? "detail" : "list"),
    definition: () => setDetailTab("definition"),
    prompt: () => setDetailTab("prompt"),
    runs: () => setDetailTab("runs"),
    create: () => void create(),
    edit: () => void edit(),
    authorize: () => void authorize(),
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
          : tab() === "schedules"
            ? "1/2 tabs · n create · e edit · a grants · p pause · r resume · R retry blocked · x delete"
            : heartbeatEmpty()
              ? "1/2 tabs · s set · o OpenClaw · e Hermes · p pause · r resume · c clear · F5 refresh"
              : "1/2 tabs · s set · p pause · r resume · c clear · F5 refresh"
      }
    >
      <ScheduleTabs api={props.api} active={tab()} onSelect={setTab} />
      <Show when={mode() === "help"}>
        <Card api={props.api} title="Keyboard shortcuts">
          <text>1/2 tabs · Tab list/detail · ↑/↓ select · / filter · F5 refresh · ? help · Esc close</text>
          <text>Schedules: n create · e edit prompt · a review grants · p pause · r resume · R retry blocked · x delete · d/o/h detail tabs</text>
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
          <Show when={!compact() || pane() === "list"}>
            <ScheduleBrowse
              api={props.api}
              items={visible()}
              selected={selected()}
              loading={loading()}
              compact={compact()}
              onSelect={(item, next) => {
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
            <Match when={!compact() || pane() === "detail"}>
              <ScheduleDetail
                api={props.api}
                selected={selected()}
                read={read()}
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
