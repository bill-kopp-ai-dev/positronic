/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { TextAttributes } from "@opentui/core"
import { batch, createEffect, createMemo, createResource, createSignal, For, Match, onCleanup, Show, Switch } from "solid-js"
import { navigateToReturnRoute, Frame } from "../feature-plugins/positronic/projects/frame"
import { useProjectsBindings } from "../feature-plugins/positronic/projects/bindings"
import { filterProjects, orderProjects, ProjectsBrowse } from "../feature-plugins/positronic/projects/browse"
import { ProjectsFilter } from "../feature-plugins/positronic/projects/filter"
import { ConfirmClose, ConfirmDelete, ConfirmEdit } from "../feature-plugins/positronic/projects/confirm"
import { ProjectDetail } from "../feature-plugins/positronic/projects/detail"
import { ErrorView } from "../feature-plugins/positronic/projects/loading"
import { PROJECT_TABS, ProjectTabs } from "../feature-plugins/positronic/projects/tabs"
import type { ProjectTab } from "../feature-plugins/positronic/projects/tabs"
import { buildRows, ProjectTree } from "../feature-plugins/positronic/projects/tree"
import {
  EditArbitrary,
  EditStructured,
  mergeMetadataDraft,
  metadataPatch,
  spawnEditorOnTmp,
  type EditStatus,
} from "../feature-plugins/positronic/projects/edit"
import { actionFor, describeAction } from "../feature-plugins/positronic/projects/trust"
import { createPlacementClient, SessionProjectError, type PlacementClient } from "../placement"
import type { IndicatorState } from "../feature-plugins/positronic/project-indicator/store"
import type {
  FileResponse,
  JournalResponse,
  ProjectCapabilitiesResponse,
  Mode,
  ProjectListItem,
  ProjectsResponse,
  TreeResponse,
  WriteFileRequest,
} from "../feature-plugins/positronic/projects/types"
import { useHomeSessionDestination } from "./home/session-destination"

export function openProjectsNavigator(api: TuiPluginApi) {
  const current = api.route.current
  const params: Record<string, unknown> | undefined = "params" in current ? current.params : undefined
  const origin = current.name === "projects" && params?.returnRoute ? params.returnRoute : current
  api.route.navigate("projects", {
    sessionID: typeof params?.sessionID === "string" ? params.sessionID : undefined,
    returnRoute: origin,
  })
  api.ui.dialog.clear()
}

async function request<T>(api: TuiPluginApi, path: string): Promise<T> {
  const response = await api.request(path)
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`)
  return (await response.json()) as T
}

type LoadResult<T> = { value: T; error?: never } | { value?: never; error: string }

async function settle<T>(promise: Promise<T>): Promise<LoadResult<T>> {
  try {
    return { value: await promise }
  } catch (error) {
    return { error: stringify(error) }
  }
}

class RequestError extends Error {
  constructor(readonly status: number, statusText: string) {
    super(`${status} ${statusText}`)
  }
}

async function requestNoContent(api: TuiPluginApi, path: string, init: RequestInit): Promise<void> {
  const response = await api.request(path, init)
  if (!response.ok) throw new RequestError(response.status, response.statusText)
}

async function readProjectFile(api: TuiPluginApi, projectKey: string, relpath: string): Promise<FileResponse> {
  return request<FileResponse>(
    api,
    `/experimental/positronic/projects/${encodeURIComponent(projectKey)}/file?path=${encodeURIComponent(relpath)}`,
  )
}

async function writeProjectFile(
  api: TuiPluginApi,
  projectKey: string,
  payload: WriteFileRequest,
): Promise<FileResponse> {
  const response = await api.request(`/experimental/positronic/projects/${encodeURIComponent(projectKey)}/file`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  })
  if (response.status === 409) {
    const error = new Error("conflict") as Error & { __conflict: { current: FileResponse } }
    error.__conflict = { current: await readProjectFile(api, projectKey, payload.path) }
    throw error
  }
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`)
  return (await response.json()) as FileResponse
}

async function updateProjectMetadata(
  api: TuiPluginApi,
  projectKey: string,
  metadata: Record<string, unknown>,
  expectedMtime: number,
): Promise<FileResponse> {
  const response = await api.request(`/experimental/positronic/projects/${encodeURIComponent(projectKey)}/metadata`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ metadata, expectedMtime }),
  })
  if (response.status === 409) {
    const error = new Error("conflict") as Error & { __conflict: { current: FileResponse } }
    error.__conflict = { current: await readProjectFile(api, projectKey, ".positronic/project.json") }
    throw error
  }
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`)
  return (await response.json()) as FileResponse
}

function isConflictError(error: unknown): error is Error & { __conflict: { current: FileResponse } } {
  return error instanceof Error && "__conflict" in error
}

/**
 * Which pane owns the keyboard focus in the single-page layout. The
 * left half is the project list and the right half is split vertically
 * (tree on top, detail below). `tab` rotates focus between the list and
 * the tree; the detail pane is read-only and does not need its own
 * focus state.
 */
export type Pane = "list" | "tree"

export function ProjectsLayout(props: { api: TuiPluginApi; placement?: PlacementClient; indicator?: () => IndicatorState; onProjectChange?: () => void }) {
  const placement = props.placement ?? createPlacementClient(props.api)
  const homeDestination = useHomeSessionDestination()
  const params = "params" in props.api.route.current ? props.api.route.current.params : undefined
  const originSessionID = typeof params?.sessionID === "string" ? params.sessionID : undefined
  const [placementState, setPlacementState] = createSignal<import("../placement").SessionProjectState>()
  const [placementError, setPlacementError] = createSignal<string>()
  const lifecycle = { active: true, revision: 0 }
  onCleanup(() => { lifecycle.active = false })
  function refreshPlacement() {
    if (!originSessionID) return
    const revision = ++lifecycle.revision
    void placement.read(originSessionID).then(
      (state) => {
        if (!lifecycle.active || lifecycle.revision !== revision || (placementState()?.revision ?? -1) > state.revision) return
        setPlacementState(state)
        setPlacementError(undefined)
      },
      (error) => { if (lifecycle.active && lifecycle.revision === revision) setPlacementError(stringify(error)) },
    )
  }
  refreshPlacement()
  createEffect(() => {
    const state = props.indicator?.()
    if (!originSessionID || !state?.confirmed || state.error || state.revision === undefined || !state.directory) return
    if (placementState() && placementState()!.revision >= state.revision) return
    lifecycle.revision++
    setPlacementState({
      selection: state.active ? "project" : "global",
      projectKey: state.active?.projectKey,
      revision: state.revision,
      directory: state.directory,
      projectID: "",
      availability: "available",
    })
    setPlacementError(undefined)
  })
  const effectiveKey = () => {
    if (originSessionID) return placementState()?.selection === "project" ? placementState()?.projectKey : undefined
    const destination = homeDestination?.explicitDestination()
    return destination?.type === "directory" ? destination.projectKey : undefined
  }
  const effectiveItem = () => data()?.value?.items.find((item) => item.summary?.projectKey === effectiveKey())
  const effectiveEmptyLabel = () => {
    if (originSessionID) {
      const state = placementState()
      if (!state) return placementError() ? "UNAVAILABLE" : "LOADING"
      if (state.selection === "global") return "GLOBAL · NO PROJECT"
      return state.availability === "unavailable" ? "UNAVAILABLE" : "NOT IN REGISTRY"
    }
    const destination = homeDestination?.explicitDestination()
    if (!destination) return "NOT SET"
    if (destination.type === "new") return "NEW SESSION · NO PROJECT"
    return destination.projectKey ? "PROJECT NOT IN REGISTRY" : "DIRECTORY · NOT IN REGISTRY"
  }
  const [aligned, setAligned] = createSignal(false)
  const [mode, setMode] = createSignal<Mode>("browse")
  const [selectedIndex, setSelectedIndex] = createSignal(0)
  const [filterText, setFilterText] = createSignal("")
  const [hint, setHint] = createSignal<string | undefined>()
  const [pending, setPending] = createSignal(false)
  const [actionError, setActionError] = createSignal<string | undefined>()
  const [closeTarget, setCloseTarget] = createSignal<ProjectListItem>()
  // `typedName` accumulates the operator's keystrokes while in the
  // `confirm-delete` mode. `submitConfirmDelete` reads this buffer
  // and only fires the destructive HTTP call when the buffer
  // matches the selected project displayName exactly.
  const [typedName, setTypedName] = createSignal("")
  const [activeTab, setActiveTab] = createSignal<ProjectTab>("PROJECT.md")
  const [editStatus, setEditStatus] = createSignal<EditStatus>({ _tag: "idle" })
  const [editRelpath, setEditRelpath] = createSignal<string | undefined>()
  const [confirmEditRelpath, setConfirmEditRelpath] = createSignal<string | undefined>()
  const [confirmEditSensitive, setConfirmEditSensitive] = createSignal(false)
  const [editTarget, setEditTarget] = createSignal<"instructions" | "policy" | "metadata" | undefined>()
  // A rejected Solid resource throws when read during TUI rendering. Keep
  // failures as values so each pane can show its own error and retry action.
  const [data, { refetch }] = createResource(() =>
    settle(request<unknown>(props.api, "/experimental/positronic/projects").then((value) => {
      if (!value || typeof value !== "object" || !("items" in value) || !Array.isArray(value.items) ||
        !value.items.every((item: unknown) => item && typeof item === "object" && "projectRoot" in item && typeof item.projectRoot === "string" &&
          (!("summary" in item) || item.summary === undefined || (item.summary && typeof item.summary === "object" &&
            "name" in item.summary && typeof item.summary.name === "string" && "displayName" in item.summary && typeof item.summary.displayName === "string" &&
            "projectKey" in item.summary && typeof item.summary.projectKey === "string"))))
        throw new Error("invalid-payload: project registry must return valid items")
      return value as ProjectsResponse
    })),
  )
  const filteredItems = createMemo(() => filterProjects(data()?.value?.items ?? [], filterText()))
  // Invalid registry capsules remain visible in the browse pane as diagnostic
  // rows, but never enter the keyboard-selection model or any project action.
  const navigableItems = createMemo(() => {
    const items = (mode() === "filter" ? filteredItems() : (data()?.value?.items ?? [])).filter((item) => item.summary !== undefined)
    return orderProjects(items, effectiveKey())
  })
  createEffect(() => {
    if (aligned() || !data()?.value || (originSessionID && !placementState() && !placementError())) return
    const index = navigableItems().findIndex((item) => item.summary?.projectKey === effectiveKey())
    if (index >= 0) setSelectedIndex(index)
    setAligned(true)
  })
  const selected = createMemo(() => navigableItems().at(selectedIndex()))
  const selectedSummary = createMemo(() => selected()?.summary)
  const selectedKey = createMemo(() => selectedSummary()?.projectKey)
  const [journal, { refetch: refetchJournal }] = createResource(
    () => selectedKey(),
    (key) =>
      key
        ? settle(request<JournalResponse>(props.api, `/experimental/positronic/journal/${encodeURIComponent(key)}`))
        : undefined,
  )
  const [instructionsFile, { refetch: refetchInstructions }] = createResource(
    () => selectedKey(),
    (key) => (key ? settle(readProjectFile(props.api, key, ".positronic/PROJECT.md")) : undefined),
  )
  const [policyFile, { refetch: refetchPolicy }] = createResource(
    () => selectedKey(),
    (key) => (key ? settle(readProjectFile(props.api, key, ".positronic/policy.json")) : undefined),
  )
  const [metadataFile, { refetch: refetchMetadata }] = createResource(
    () => selectedKey(),
    (key) => (key ? settle(readProjectFile(props.api, key, ".positronic/project.json")) : undefined),
  )
  const [capabilities, { refetch: refetchCapabilities }] = createResource(
    () => selectedKey(),
    (key) =>
      key
        ? settle(
            request<ProjectCapabilitiesResponse>(
              props.api,
              `/experimental/positronic/projects/${encodeURIComponent(key)}/capabilities`,
            ),
          )
        : undefined,
  )
  const [showHidden, setShowHidden] = createSignal(false)
  const [showIgnored, setShowIgnored] = createSignal(false)
  const [treeDepth] = createSignal(3)
  const [expanded, setExpanded] = createSignal<Map<string, boolean>>(new Map())
  const [selectedTreePath, setSelectedTreePath] = createSignal(".")
  // Which pane owns the keyboard in the unified browse view.
  const [pane, setPane] = createSignal<Pane>("list")
  const [previousTree, setPreviousTree] = createSignal<Map<string, { size: number; mtime: number }> | undefined>(
    undefined,
  )
  const treeQueryKey = createMemo(() => {
    const key = selectedKey()
    if (!key) return undefined
    return `${key}?hidden=${showHidden()}&ignored=${showIgnored()}&depth=${treeDepth()}` as const
  })
  const [tree, { refetch: refetchTree }] = createResource(
    () => treeQueryKey(),
    (key) => {
      if (!key) return undefined
      const [name] = key.split("?")
      const url = `/experimental/positronic/projects/${encodeURIComponent(name)}/tree?depth=${treeDepth()}&includeHidden=${showHidden()}&includeIgnored=${showIgnored()}`
      return settle(request<TreeResponse>(props.api, url))
    },
  )
  createEffect(() => {
    selectedKey()
    setPreviousTree(undefined)
    setExpanded(new Map())
    setSelectedTreePath(".")
  })
  // Keep the preceding successful snapshot: comparing the current tree with
  // itself would prevent modified markers from ever rendering after refresh.
  createEffect((previous: Map<string, { size: number; mtime: number }> | undefined) => {
    const value = (tree.loading ? undefined : tree())?.value
    if (!value) return previous
    const map = new Map<string, { size: number; mtime: number }>()
    for (const node of value.nodes) {
      map.set(node.path, { size: node.size, mtime: node.mtime })
    }
    setPreviousTree(previous)
    return map
  })
  const viewMode = createMemo<Mode>(() => {
    if (pending()) return "loading"
    if (data.loading) return "loading"
    if (data()?.error) return "error"
    return mode()
  })
  const createdAt = createMemo(() => selectedSummary()?.createdAt ?? 0)


  function setSelected(name: string) {
    const items = navigableItems()
    const index = items.findIndex((item) => item.summary?.name === name)
    if (index >= 0) setSelectedIndex(index)
  }

  const pendingOpen: { key?: string; name?: string; placement: boolean; operator: boolean; operatorUncertain: boolean } = {
    placement: false,
    operator: false,
    operatorUncertain: false,
  }
  function confirmOperatorSelection(item: ProjectListItem) {
    pendingOpen.operator = true
    pendingOpen.operatorUncertain = false
    if (!originSessionID) homeDestination?.setDestination({
      type: "directory", directory: item.projectRoot, subdirectory: false,
      projectKey: item.summary?.projectKey, displayName: item.summary?.displayName,
    })
  }
  async function isOperatorSelectionConfirmed(projectKey: string) {
    try {
      const opened = await request<{ projects?: Array<{ projectKey?: string }> }>(props.api, "/experimental/positronic/projects/opened")
      return Array.isArray(opened.projects) && opened.projects.some((project) => project.projectKey === projectKey)
    } catch (error) {
      throw new Error(`operator selection result remains uncertain: ${stringify(error)}`)
    }
  }
  async function ensureOperatorOpen(item: ProjectListItem, projectKey: string) {
    if (pendingOpen.operator) return
    if (pendingOpen.operatorUncertain) {
      if (await isOperatorSelectionConfirmed(projectKey)) {
        confirmOperatorSelection(item)
        return
      }
      // The registry proves this request was not applied, so retrying the
      // same selection cannot create a second transition.
      pendingOpen.operatorUncertain = false
    }
    try {
      await requestNoContent(props.api, `/experimental/positronic/projects/${encodeURIComponent(projectKey)}/open`, { method: "POST" })
    } catch (error) {
      if (!(error instanceof RequestError) || error.status >= 500) pendingOpen.operatorUncertain = true
      throw error
    }
    confirmOperatorSelection(item)
  }
  async function refreshRegistry() {
    const refreshed = await refetch()
    if (!lifecycle.active || !refreshed?.value || !pendingOpen.key || !pendingOpen.name || !pendingOpen.operator) return refreshed
    const name = pendingOpen.name
    pendingOpen.key = undefined
    pendingOpen.name = undefined
    pendingOpen.placement = false
    pendingOpen.operator = false
    pendingOpen.operatorUncertain = false
    batch(() => {
      setSelected(name)
      setPending(false)
      setActionError(undefined)
      setMode("browse")
    })
    return refreshed
  }
  let activeOpen: Promise<void> | undefined
  async function openProject(item: ProjectListItem | undefined) {
    if (!item || activeOpen) return
    const operation = openProjectOperation(item)
    activeOpen = operation
    try {
      await operation
    } finally {
      if (activeOpen === operation) activeOpen = undefined
    }
  }
  async function openProjectOperation(item: ProjectListItem) {
    const key = item.summary?.name ?? item.projectRoot
    const projectKey = item.summary?.projectKey ?? item.projectRoot
    if (pendingOpen.key !== projectKey) {
      pendingOpen.key = projectKey
      pendingOpen.name = key
      pendingOpen.placement = false
      pendingOpen.operator = false
      pendingOpen.operatorUncertain = false
    }
    batch(() => {
      setPending(true)
      setActionError(undefined)
      setHint(undefined)
    })
    const currentSessionID = originSessionID
    try {
      if (currentSessionID && !pendingOpen.placement) {
        const result = await placement.select(currentSessionID, projectKey)
        if (!lifecycle.active) return
        pendingOpen.placement = true
        lifecycle.revision++
        setPlacementState(result.state)
        setPlacementError(undefined)
        setSelected(key)
        props.onProjectChange?.()
      }
    } catch (error) {
      if (!lifecycle.active) return
      setPending(false)
      setActionError(`Unable to confirm session selection; persisted operator selection unchanged: ${stringify(error)}. Press Enter to retry.`)
      return
    }
    try {
      await ensureOperatorOpen(item, projectKey)
      if (!lifecycle.active) return
      const refreshed = await refreshRegistry()
      if (!lifecycle.active) return
      if (!refreshed?.value) throw new Error(refreshed?.error ?? "registry refresh failed")
    } catch (error) {
      if (!lifecycle.active) return
      setPending(false)
      if (pendingOpen.operator) {
        setActionError(`${currentSessionID ? "Session and persisted operator selections confirmed" : "Persisted operator selection and Home destination confirmed"}; registry refresh failed: ${stringify(error)}. Press r to refresh without repeating them.`)
        return
      }
      if (pendingOpen.operatorUncertain) {
        setActionError(`${currentSessionID && pendingOpen.placement ? "Session selection confirmed; " : ""}persisted operator selection result uncertain: ${stringify(error)}. Press Enter to reconcile the request before retrying; Home destination remains unchanged until selection is confirmed.`)
        return
      }
      setActionError(`${currentSessionID && pendingOpen.placement ? "Session selection confirmed; " : ""}unable to confirm persisted operator selection: ${stringify(error)}.${currentSessionID ? "" : " Home destination unchanged."} Press Enter to retry.`)
    }
  }

  const pendingClose: { key?: string; revision?: number } = {}
  async function closeProject(item: ProjectListItem | undefined) {
    if (!item?.summary) return
    const key = item.summary.name
    batch(() => {
      setPending(true)
      setActionError(undefined)
    })
    const currentSessionID = originSessionID
    if (currentSessionID) {
      try {
        if (pendingClose.revision === undefined || pendingClose.key !== item.summary.projectKey) {
          const current = await placement.read(currentSessionID)
          if (current.selection !== "project" || current.projectKey !== item.summary.projectKey)
            throw new Error("selected project is not active in this session")
          pendingClose.key = item.summary.projectKey
          pendingClose.revision = current.revision
        }
        const result = await placement.close(currentSessionID, pendingClose.revision)
        pendingClose.key = undefined
        pendingClose.revision = undefined
        lifecycle.revision++
        if (!lifecycle.active) return
        setPlacementState(result.state)
        setPlacementError(undefined)
        props.onProjectChange?.()
        batch(() => {
          setPending(false)
          setMode("browse")
          setActiveTab("PROJECT.md")
        })
      } catch (error) {
        if (!(error instanceof SessionProjectError && error.requestID)) {
          pendingClose.key = undefined
          pendingClose.revision = undefined
        }
        batch(() => {
          setPending(false)
          setActionError(`unable to close: ${stringify(error)}`)
        })
      }
      return
    }
    homeDestination?.clear()
    batch(() => {
      setPending(false)
      setMode("browse")
      setActiveTab("PROJECT.md")
    })
    return
  }

  function startClose() {
    const item = effectiveItem()
    if (!item) {
      setHint(placementError() ? `Unable to read session selection: ${placementError()}` : "No effective project to close.")
      return
    }
    setCloseTarget(item)
    setMode("confirm-close")
    setActionError(undefined)
  }

  function startDelete(item: ProjectListItem | undefined) {
    if (!item?.summary) return
    setSelected(item.summary.name)
    setMode("confirm-delete")
    setActionError(undefined)
    // Start with an empty buffer so the operator must type the
    // full project name from scratch.
    setTypedName("")
  }

  async function deleteProject(item: ProjectListItem | undefined) {
    if (!item?.summary) return
    const key = item.summary.name
    batch(() => {
      setPending(true)
      setActionError(undefined)
    })
    try {
      await requestNoContent(props.api, `/experimental/positronic/projects/${encodeURIComponent(key)}/delete`, {
        method: "DELETE",
      })
      const refreshed = await refetch()
      if (refreshed?.error) throw new Error(refreshed.error)
      batch(() => {
        setPending(false)
        setMode("browse")
        setActiveTab("PROJECT.md")
        setTypedName("")
        // Land back at the top of the list so the operator can pick
        // the next project without having to scroll past a phantom
        // entry that no longer exists.
        setSelectedIndex(0)
      })
    } catch (error) {
      batch(() => {
        setPending(false)
        setActionError(`unable to delete: ${stringify(error)}`)
      })
    }
  }

  function showCreateHint() {
    setHint("To create a project, run /project-create from the agent prompt (or open it via the command palette).")
  }

  function showHelpHint() {
    setHint(
      "↑↓ select · Enter open/expand · / search · Tab files · e edit · c close · r refresh · H hidden · I ignored",
    )
  }

  function showTabs() {
    batch(() => {
      setMode("tabs")
      setActionError(undefined)
      setHint(undefined)
    })
  }

  function startStructuredEdit(target: "instructions" | "policy" | "metadata") {
    const key = selectedKey()
    if (!key) return
    setEditRelpath(undefined)
    setEditTarget(target)
    setEditStatus({ _tag: "loading" })
    setMode("edit-structured")
    void runStructuredEdit(key, target)
  }

  async function runStructuredEdit(
    projectKey: string,
    target: "instructions" | "policy" | "metadata",
    resume?: { current: FileResponse; value: string },
  ) {
    const relpath =
      target === "instructions"
        ? ".positronic/PROJECT.md"
        : target === "metadata"
          ? ".positronic/project.json"
          : ".positronic/policy.json"
    const extension = target === "instructions" ? "md" : "json"
    let original: FileResponse
    try {
      original = resume?.current ?? (await readProjectFile(props.api, projectKey, relpath))
    } catch (error) {
      setEditStatus({ _tag: "error", message: stringify(error) })
      return
    }
    const result = await spawnEditorOnTmp({
      api: props.api,
      value: resume?.value ?? original.content,
      extension,
      filename: relpath.split("/").at(-1) ?? `draft.${extension}`,
    })
    if (result._tag !== "ok") {
      if (result._tag === "no-editor") setEditStatus({ _tag: "no-editor", message: result.message })
      else if (result._tag === "exit") setEditStatus({ _tag: "exit", code: result.code, signal: result.signal })
      else if (result._tag === "read-error") setEditStatus({ _tag: "error", message: result.message })
      else if (result._tag === "spawn-error") setEditStatus({ _tag: "spawn-error", message: result.cause.message })
      return
    }
    if (result.value === original.content) {
      setEditStatus({ _tag: "ok" })
      setMode("tabs")
      return
    }
    try {
      if (target === "metadata") {
        const metadata = metadataPatch(original.content, result.value)
        if (Object.keys(metadata).length > 0)
          await updateProjectMetadata(props.api, projectKey, metadata, original.mtime)
      } else {
        await writeProjectFile(props.api, projectKey, {
          path: relpath,
          content: result.value,
          expectedMtime: original.mtime,
        })
      }
      const refreshed = await Promise.all([
        refetch(),
        refetchTree(),
        refetchInstructions(),
        refetchPolicy(),
        refetchMetadata(),
        refetchCapabilities(),
      ])
      const failed = refreshed.find((result) => result?.error)
      if (failed?.error) throw new Error(`unable to refresh: ${failed.error}`)
      setEditStatus({ _tag: "ok" })
      setMode("tabs")
    } catch (error) {
      if (isConflictError(error)) {
        setEditStatus({ _tag: "conflict", current: error.__conflict.current, base: original.content, draft: result.value })
        setMode("edit-conflict")
        return
      }
      setEditStatus({ _tag: "error", message: stringify(error) })
    }
  }

  function startArbitraryEdit(relpath: string) {
    const summary = selectedSummary()
    if (!summary) return
    const sensitive = (tree.loading ? undefined : tree())?.value?.nodes.find((n) => n.path === relpath)?.sensitive ?? false
    const action = actionFor({ trust: summary.trust, sensitive })
    if (action._tag === "block") {
      setHint(`editing ${relpath} is blocked by trust (${describeAction(action)})`)
      return
    }
    setEditTarget(undefined)
    if (action._tag === "confirm") {
      setConfirmEditRelpath(relpath)
      setConfirmEditSensitive(sensitive)
      setMode("confirm-edit")
      return
    }
    setEditRelpath(relpath)
    setEditStatus({ _tag: "loading" })
    setMode("edit-arbitrary")
    void runArbitraryEdit(summary.projectKey, relpath)
  }

  async function runArbitraryEdit(
    projectKey: string,
    relpath: string,
    resume?: { current: FileResponse; value: string },
  ) {
    const extension = relpath.includes(".") ? (relpath.split(".").pop() ?? "txt") : "txt"
    let original: FileResponse
    try {
      original = resume?.current ?? (await readProjectFile(props.api, projectKey, relpath))
    } catch (error) {
      setEditStatus({ _tag: "error", message: stringify(error) })
      return
    }
    const result = await spawnEditorOnTmp({
      api: props.api,
      value: resume?.value ?? original.content,
      extension,
      filename: relpath.split("/").at(-1) ?? `draft.${extension}`,
    })
    if (result._tag !== "ok") {
      if (result._tag === "no-editor") setEditStatus({ _tag: "no-editor", message: result.message })
      else if (result._tag === "exit") setEditStatus({ _tag: "exit", code: result.code, signal: result.signal })
      else if (result._tag === "read-error") setEditStatus({ _tag: "error", message: result.message })
      else if (result._tag === "spawn-error") setEditStatus({ _tag: "spawn-error", message: result.cause.message })
      return
    }
    if (result.value === original.content) {
      setEditStatus({ _tag: "ok" })
      void refetchTree()
      // Stay in browse mode so the tree+detail pane is still visible
      // after the editor returns.
      setMode("browse")
      return
    }
    try {
      await writeProjectFile(props.api, projectKey, {
        path: relpath,
        content: result.value,
        expectedMtime: original.mtime,
      })
      setEditStatus({ _tag: "ok" })
      await refetchTree()
      // Same as the no-op edit: stay in browse so the operator sees
      // the updated tree without re-entering the navigator.
      setMode("browse")
    } catch (error) {
      if (isConflictError(error)) {
        setEditStatus({ _tag: "conflict", current: error.__conflict.current, base: original.content, draft: result.value })
        setMode("edit-conflict")
        return
      }
      setEditStatus({ _tag: "error", message: stringify(error) })
    }
  }

  function showEditHint(target: "instructions" | "policy" | "metadata" | "file") {
    setHint(
      target === "instructions"
        ? "Editing PROJECT.md opens $EDITOR on .positronic/PROJECT.md."
        : target === "policy"
          ? "Editing policy.json opens $EDITOR on .positronic/policy.json."
          : "Press e on a tree entry to open it in $EDITOR.",
    )
  }

  function handleEdit() {
    if (mode() === "tabs") {
      const tab = activeTab()
      if (tab === "PROJECT.md") startStructuredEdit("instructions")
      else if (tab === "policy.json") startStructuredEdit("policy")
      else if (tab === "project.json") startStructuredEdit("metadata")
      else setHint("Journal is read-only in v1.")
      return
    }
    // The unified layout keeps the tree always visible. `e` edits the
    // currently selected node regardless of which pane is focused:
    //  - if the operator is on the list (or has nothing selected in the
    //    tree), fall back to the tree's selection
    //  - if the operator is focused on the tree, edit that node
    const path = selectedTreePath()
    const node = ((tree.loading ? undefined : tree())?.value?.nodes ?? []).find((entry) => entry.path === path)
    if (!node || node.type !== "file") {
      showEditHint("file")
      return
    }
    startArbitraryEdit(path)
  }

  function resolveConflict(strategy: "reload" | "keep-draft" | "cancel") {
    const status = editStatus()
    if (status._tag !== "conflict") return
    if (strategy === "cancel") {
      setEditStatus({ _tag: "idle" })
      if (editTarget()) {
        setMode("tabs")
        void Promise.all([refetchMetadata(), refetchInstructions(), refetchPolicy(), refetchCapabilities()])
        return
      }
      setMode("browse")
      void refetchTree()
      return
    }
    const key = selectedKey()
    const target = editTarget()
    const relpath = editRelpath()
    if (!key || (!target && !relpath)) return
    const value =
      strategy === "reload"
        ? status.current.content
        : target === "metadata"
          ? mergeMetadataDraft(status.base, status.draft, status.current.content)
          : status.draft
    setEditStatus({ _tag: "loading" })
    if (target) {
      setMode("edit-structured")
      void runStructuredEdit(key, target, { current: status.current, value })
      return
    }
    if (!relpath) return
    setMode("edit-arbitrary")
    void runArbitraryEdit(key, relpath, { current: status.current, value })
  }

  function toggleExpanded(path: string) {
    const current = new Map(expanded())
    current.set(path, !current.get(path))
    setExpanded(current)
  }

  function toggleHiddenFiles() {
    setShowHidden((value) => !value)
  }

  function toggleIgnoredFiles() {
    setShowIgnored((value) => !value)
  }

  function refreshTree() {
    void refetchTree()
  }

  function navigateTree(direction: 1 | -1) {
    const rows = buildRows((tree.loading ? undefined : tree())?.value?.nodes ?? [], expanded(), treeDepth())
    if (rows.length === 0) return
    const index = rows.findIndex((row) => row.path === selectedTreePath())
    const target = direction === 1 ? Math.min(rows.length - 1, index + 1) : Math.max(0, index - 1)
    // `target` is always in [0, nodes.length - 1]: when no item is
    // selected (`findIndex` returns -1) the clamp above still yields a
    // valid boundary, so the guard is unnecessary.
    setSelectedTreePath(rows[target].path)
  }

  // Helpers that operate on whichever pane owns the keyboard so the
  // dispatcher can stay readable.
  function isTreeFocused() {
    return pane() === "tree"
  }

  function moveList(direction: 1 | -1) {
    setAligned(true)
    if (isTreeFocused()) {
      navigateTree(direction)
      return
    }
    const length = navigableItems().length
    if (length === 0) return
    if (direction === -1) {
      setSelectedIndex((index) => Math.max(0, index - 1))
    } else {
      setSelectedIndex((index) => Math.min(length - 1, index + 1))
    }
  }

  function activateFocused() {
    if (isTreeFocused()) {
      const path = selectedTreePath()
      const node = ((tree.loading ? undefined : tree())?.value?.nodes ?? []).find((entry) => entry.path === path)
      if (!node) return
      if (node.type === "dir") toggleExpanded(path)
      else startArbitraryEdit(path)
      return
    }
    void openProject(selected())
  }

  function expandFocused() {
    if (isTreeFocused()) {
      toggleExpanded(selectedTreePath())
      return
    }
    showTabs()
  }

  function collapseFocused() {
    if (isTreeFocused()) {
      // Going "back" inside the tree means collapsing the current
      // directory; if we are at the root node, drop focus back to the
      // project list.
      const path = selectedTreePath()
      const node = ((tree.loading ? undefined : tree())?.value?.nodes ?? []).find((entry) => entry.path === path)
      if (node?.type === "dir" && expanded().get(path)) {
        toggleExpanded(path)
        return
      }
      // Either a leaf or a collapsed dir: hand focus back to the list.
      setPane("list")
      return
    }
    setMode("browse")
    setActiveTab("PROJECT.md")
  }

  useProjectsBindings(viewMode, {
    movePrevious: () => moveList(-1),
    moveNext: () => moveList(1),
    open: activateFocused,
    filter: () => {
      setAligned(true)
      setPane("list")
      setMode("filter")
      setHint(undefined)
    },
    close: startClose,
    delete: () => {
      const item = selected()
      if (!item?.summary) return
      // Soft-block at the UI level: refuse to open the dangerous
      // confirmation while the project is active. The server
      // enforces the same guard so the HTTP surface stays safe
      // under concurrent calls.
      if (item.summary.open || item.summary.projectKey === effectiveKey()) {
        setHint("Cannot delete an open project. Press c to close it first.")
        return
      }
      startDelete(item)
    },
    submitConfirmDelete: () => {
      const item = selected()
      const target = item?.summary?.displayName ?? ""
      if (typedName() !== target) {
        // Refuse to delete. Clear the buffer so the operator can
        // retype from scratch; the error message is surfaced in the
        // dialog body so they can read what was expected.
        setActionError(`typed name does not match "${target}" — nothing was deleted`)
        setTypedName("")
        return
      }
      setActionError(undefined)
      void deleteProject(item)
    },
    cancelDelete: () => {
      setMode("browse")
      setActionError(undefined)
      setTypedName("")
    },
    create: showCreateHint,
    refresh: () => {
      refreshPlacement()
      if (viewMode() === "error") {
        void refreshRegistry()
        return
      }
      if (mode() === "tabs") {
        if (activeTab() === "capabilities") void refetchCapabilities()
        else if (activeTab() === "project.json") void refetchMetadata()
        else if (activeTab() === "policy.json") void refetchPolicy()
        else if (activeTab() === "PROJECT.md") void refetchInstructions()
        else void refetchJournal()
        setHint(undefined)
        return
      }
      if (isTreeFocused()) {
        refreshTree()
        setHint(undefined)
        return
      }
      void refreshRegistry()
      setHint(undefined)
    },
    closeRoute: () => navigateToReturnRoute(props.api),
    help: showHelpHint,
    clearFilter: () => {
      setFilterText("")
      setMode("browse")
      setActiveTab("PROJECT.md")
      setHint(undefined)
    },
    exitFilter: () => {
      setMode("browse")
      setHint(undefined)
    },
    expand: expandFocused,
    collapse: collapseFocused,
    edit: handleEdit,
    reloadConflict: () => resolveConflict("reload"),
    keepConflictDraft: () => resolveConflict("keep-draft"),
    cancelConflict: () => resolveConflict("cancel"),
    toggleHidden: () => {
      // Cross-pane: H always flips the hidden-files filter, regardless
      // of which pane owns the keyboard. The previous implementation
      // only acted on the tree pane and showed a hint otherwise, which
      // surprised operators who pressed H from the list.
      toggleHiddenFiles()
    },
    toggleIgnored: () => {
      // Cross-pane: I always flips the gitignored-files filter,
      // regardless of which pane owns the keyboard.
      toggleIgnoredFiles()
    },
    focusPane: () => setPane((current) => (current === "list" ? "tree" : "list")),
    confirmClose: () => void closeProject(closeTarget()),
    cancelClose: () => {
      setMode("browse")
      setActionError(undefined)
    },
    confirmEdit: () => {
      const relpath = confirmEditRelpath()
      const summary = selectedSummary()
      if (!relpath || !summary) return
      setEditRelpath(relpath)
      setEditStatus({ _tag: "loading" })
      setMode("edit-arbitrary")
      setConfirmEditRelpath(undefined)
      void runArbitraryEdit(summary.projectKey, relpath)
    },
    cancelEdit: () => {
      setConfirmEditRelpath(undefined)
      setMode("browse")
    },
    tab1: () => {
      setMode("tabs")
      setActiveTab("PROJECT.md")
    },
    tab2: () => {
      setMode("tabs")
      setActiveTab("policy.json")
    },
    tab4: () => {
      setMode("tabs")
      setActiveTab("project.json")
    },
    tab5: () => {
      setMode("tabs")
      setActiveTab("capabilities")
    },
    tab3: () => {
      setMode("tabs")
      setActiveTab("journal")
    },
  })

  // Helper: are we currently showing the unified browse pane (i.e.
  // tree + detail side by side, no modal/editor on top)?
  const showUnifiedBrowse = createMemo(() => {
    const m = mode()
    return m === "browse" || m === "filter"
  })

  // Keep the application title stable. The selected project has a
  // dedicated identity card in the main pane, so duplicating its name
  // in the header only creates visual noise (and previously doubled
  // the frame's navigation glyph).
  const frameTitle = (): string => {
    return "Projects Navigator"
  }

  // Status row in the chrome footer: the active mode + which pane has
  // focus + the project count. Stays short so the footer keymap on
  // the right remains readable.
  const frameStatus = (): string => {
    if (viewMode() === "error") return "Project registry error"
    if (viewMode() === "loading") return "Loading projects"
    if (mode() === "confirm-close") {
      return `Close confirmation · ${closeTarget()?.summary?.displayName ?? "project"}`
    }
    if (mode() === "confirm-delete") {
      return `Delete confirmation · ${selectedSummary()?.displayName ?? "project"}`
    }
    const focus = pane() === "tree" ? "tree" : "list"
    return `${data()?.value?.items?.length ?? 0} projects · ${focus} focus`
  }

  // Renders the file tree at the top of the right pane, plus the
  // detail cards underneath. The tree always sits inside the right
  // pane so the operator never has to "navigate to" it.
  //
  // Layout strategy:
  //   1. A sticky tab bar (`PROJECT.md / policy.json / journal`) lets
  //      the operator jump into the focused view of any capsule file
  //      without losing the list/tree context.
  //   2. Below the tab bar the body splits vertically:
  //      - tree (top, scrollbox, capped at 40% of remaining height)
  //      - detail cards (bottom, fills the rest)
  //   The detail cards use `flexShrink={0}` per card so they keep
  //   their natural height — the empty space ends up *between* the
  //   tree and the first card, not stretched across the pane.
  function RightPaneTreeAndDetail() {
    return (
      <>
        <box
          data-testid="right-pane-tabbar"
          flexShrink={0}
          flexDirection="row"
          gap={1}
          paddingTop={1}
          paddingBottom={1}
          paddingLeft={2}
          paddingRight={2}
          border={["bottom"]}
          borderColor={props.api.theme.current.borderActive ?? props.api.theme.current.primary}
          backgroundColor={props.api.theme.current.backgroundPanel}
        >
          <For each={PROJECT_TABS}>
            {(tab) => (
              <box
                paddingLeft={1}
                paddingRight={1}
                backgroundColor={tab === activeTab() ? props.api.theme.current.backgroundElement : undefined}
                onMouseUp={() => {
                  setActiveTab(tab)
                  setMode("tabs")
                }}
              >
                <text
                  attributes={TextAttributes.BOLD}
                  fg={tab === activeTab() ? props.api.theme.current.primary : props.api.theme.current.textMuted}
                >
                  {`${tab === activeTab() ? "▸" : " "} ${tab}`}
                </text>
              </box>
            )}
          </For>
          <text fg={props.api.theme.current.textMuted}>{"  "}1/2/3 view · e edit</text>
        </box>
        <box
          data-testid="right-pane-tree"
          flexGrow={1}
          flexShrink={1}
          minHeight={12}
          flexDirection="column"
          paddingTop={1}
          paddingBottom={1}
          border={["bottom"]}
          borderColor={props.api.theme.current.borderSubtle ?? props.api.theme.current.textMuted}
        >
          <ProjectTree
            api={props.api}
            nodes={(tree.loading ? undefined : tree())?.value?.nodes ?? []}
            previous={previousTree()}
            expanded={expanded()}
            selectedPath={selectedTreePath()}
            truncated={(tree.loading ? undefined : tree())?.value?.truncated ?? false}
            showHidden={showHidden()}
            showIgnored={showIgnored()}
            depth={treeDepth()}
            trust={selectedSummary()?.trust ?? "default"}
            focused={pane() === "tree"}
            onSelect={(path) => {
              setSelectedTreePath(path)
              setPane("tree")
            }}
            onToggle={(path) => toggleExpanded(path)}
            onToggleHidden={toggleHiddenFiles}
            onToggleIgnored={toggleIgnoredFiles}
            onRefresh={refreshTree}
            onBack={() => setPane("list")}
            errorMessage={(tree.loading ? undefined : tree())?.error}
            pending={tree.loading}
            onRetry={() => void refetchTree()}
          />
        </box>
        <Show when={selectedSummary()}>
          {(summary) => (
            <ProjectDetail
              api={props.api}
              summary={summary()}
              effectiveLabel={summary().projectKey === effectiveKey() ? (originSessionID ? "session selection" : "Home destination") : undefined}
              journal={(journal.loading ? undefined : journal())?.value}
              journalError={(journal.loading ? undefined : journal())?.error}
              ageMs={Math.max(0, Date.now() - createdAt())}
              sensitivePaths={parsePolicySensitivePaths((policyFile.loading ? undefined : policyFile())?.value)}
            />
          )}
        </Show>
      </>
    )
  }

  return (
    <Frame
      api={props.api}
      title={frameTitle()}
      hint={actionError() && (mode() === "browse" || mode() === "filter") ? actionError() : placementError() ? `Session selection unavailable: ${placementError()}` : placementState()?.availability === "unavailable" ? "Session project unavailable" : hint()}
      status={frameStatus()}
      keymap={footer(viewMode(), mode(), pane(), !!hint())}
      headerHint={mode() === "confirm-close" ? "esc cancel" : undefined}
    >
      <box flexGrow={1} minHeight={0} flexDirection="row">
        <box
          data-testid="left-panel"
          width={42}
          minWidth={34}
          maxWidth={48}
          minHeight={0}
          flexDirection="column"
          paddingTop={1}
          paddingRight={1}
          border={["right"]}
          borderColor={props.api.theme.current.borderActive ?? props.api.theme.current.primary}
          backgroundColor={props.api.theme.current.backgroundPanel}
        >
          <Switch>
            <Match when={viewMode() === "loading"}>
              <ProjectsMessage message={pending() ? "Working..." : "Loading projects..."} />
            </Match>
            <Match when={viewMode() === "error"}>
              <ErrorView api={props.api} error={projectRegistryError(data()?.error)} label="projects" retry={() => void refreshRegistry()} />
            </Match>
            <Match when={mode() === "filter"}>
              <ProjectsFilter
                api={props.api}
                items={data()?.value?.items ?? []}
                filterText={filterText()}
                selectedIndex={Math.min(selectedIndex(), Math.max(navigableItems().length - 1, 0))}
                selectedProjectRoot={selected()?.projectRoot}
                effectiveProjectKey={effectiveKey()}
                effectiveLabel={originSessionID ? "session" : "destination"}
                effectiveEmptyLabel={effectiveEmptyLabel()}
                onFilterChange={(value) => {
                  setFilterText(value)
                  setSelectedIndex(0)
                }}
                onActivate={(item) => void openProject(item)}
                onClose={startClose}
                onCreateHint={showCreateHint}
                onHelpHint={showHelpHint}
              />
            </Match>
            <Match when={true}>
              <ProjectsBrowse
                api={props.api}
                items={data()?.value?.items ?? []}
                selectedIndex={selectedIndex()}
                selectedProjectRoot={selected()?.projectRoot}
                effectiveProjectKey={effectiveKey()}
                effectiveLabel={originSessionID ? "session" : "destination"}
                effectiveEmptyLabel={effectiveEmptyLabel()}
                focused={pane() === "list"}
                focusable={mode() !== "confirm-close" && mode() !== "confirm-delete" && mode() !== "confirm-edit"}
                pending={data.loading}
                error={projectRegistryError(data()?.error)}
                onRetry={() => void refreshRegistry()}
                onActivate={(item) => void openProject(item)}
                onClose={startClose}
                onCreateHint={showCreateHint}
                onHelpHint={showHelpHint}
              />
            </Match>
          </Switch>
        </box>
        <box
          data-testid="right-panel"
          flexGrow={1}
          minWidth={0}
          flexDirection="column"
          paddingTop={1}
          paddingLeft={2}
          paddingRight={1}
        >
          <Switch>
            <Match when={mode() === "confirm-close"}>
              <ConfirmClose
                api={props.api}
                item={closeTarget()}
                status={pending() ? "loading" : actionError() ? "error" : "idle"}
                errorMessage={actionError()}
              />
            </Match>
            <Match when={mode() === "confirm-delete"}>
              <ConfirmDelete
                api={props.api}
                item={selected()}
                status={pending() ? "loading" : actionError() ? "error" : "idle"}
                errorMessage={actionError()}
                typedName={typedName()}
                onTypedNameChange={setTypedName}
              />
            </Match>
            <Match when={mode() === "confirm-edit"}>
              <ConfirmEdit
                api={props.api}
                relpath={confirmEditRelpath() ?? "."}
                sensitive={confirmEditSensitive()}
                status={pending() ? "loading" : actionError() ? "error" : "idle"}
                errorMessage={actionError()}
              />
            </Match>
            <Match when={(mode() === "edit-structured" || mode() === "edit-conflict") && selectedSummary() && editTarget()}>
              <EditStructured
                api={props.api}
                projectKey={selectedKey() ?? ""}
                target={editTarget() ?? "instructions"}
                summary={selectedSummary()!}
                status={editStatus()}
              />
            </Match>
            <Match when={(mode() === "edit-arbitrary" || mode() === "edit-conflict") && selectedKey() && editRelpath()}>
              <EditArbitrary
                api={props.api}
                projectKey={selectedKey() ?? ""}
                relpath={editRelpath() ?? "."}
                status={editStatus()}
              />
            </Match>
            <Match when={mode() === "tabs" && selectedSummary()}>
              <ProjectTabs
                api={props.api}
                summary={selectedSummary()!}
                active={activeTab()}
                onSelect={(next) => setActiveTab(next)}
                journal={(journal.loading ? undefined : journal())?.value}
                journalPending={journal.loading}
                journalError={(journal.loading ? undefined : journal())?.error}
                onJournalRetry={() => void refetchJournal()}
                instructions={(instructionsFile.loading ? undefined : instructionsFile())?.value?.content}
                instructionsLoading={instructionsFile.loading}
                instructionsError={(instructionsFile.loading ? undefined : instructionsFile())?.error}
                metadataContent={(metadataFile.loading ? undefined : metadataFile())?.value?.content}
                metadataLoading={metadataFile.loading}
                metadataError={(metadataFile.loading ? undefined : metadataFile())?.error}
                capabilities={(capabilities.loading ? undefined : capabilities())?.value}
                capabilitiesLoading={capabilities.loading}
                capabilitiesError={(capabilities.loading ? undefined : capabilities())?.error}
                onCapabilitiesRetry={() => void refetchCapabilities()}
                policyContent={(policyFile.loading ? undefined : policyFile())?.value?.content}
                policyLoading={policyFile.loading}
                policyError={(policyFile.loading ? undefined : policyFile())?.error}
              />
            </Match>
            <Match when={showUnifiedBrowse() && !selectedSummary()}>
              <ProjectsMessage message="Select a project to inspect it." />
            </Match>
            <Match when={showUnifiedBrowse() && selectedSummary()}>
              <RightPaneTreeAndDetail />
            </Match>
            <Match when={true}>
              <ProjectsMessage message="Loading project details..." />
            </Match>
          </Switch>
        </box>
      </box>
      <Show when={hint()}>
        {(message) => (
          <text data-testid="projects-hint" flexShrink={0} fg={props.api.theme.current.textMuted}>
            {message()}
          </text>
        )}
      </Show>
    </Frame>
  )
}

function ProjectsMessage(props: { message: string; error?: boolean }) {
  return (
    <box flexGrow={1} alignItems="center" justifyContent="center">
      <text fg={props.error ? "red" : undefined}>{props.message}</text>
    </box>
  )
}

function parsePolicySensitivePaths(file: FileResponse | undefined | Error): ReadonlyArray<string> | undefined {
  if (!file || file instanceof Error) return undefined
  try {
    const parsed = JSON.parse(file.content) as { sensitivePaths?: unknown }
    if (Array.isArray(parsed.sensitivePaths)) {
      return parsed.sensitivePaths.filter((value): value is string => typeof value === "string")
    }
  } catch {
    // malformed policy.json is non-fatal here — the right pane shows
    // the existing description/journal cards and falls back to
    // `undefined`, which renders no list.
  }
  return undefined
}

/**
 * Build the footer keymap string the operator sees on the bottom-right
 * of the chrome. Exported so the unit tests can pin down the exact
 * wording instead of duplicating it; the renderer reads it from here
 * too.
 */
export function footer(viewMode: Mode, mode: Mode, pane: Pane, hasHint: boolean): string {
  if (hasHint) return "↑/↓ select · enter open · esc dismiss"
  if (viewMode === "loading") return "Working…"
  if (viewMode === "error") return "r retry · q close"
  if (mode === "browse") {
    const focus = pane === "tree" ? "tree" : "list"
    if (focus === "tree") {
      return "↑/↓ move · ↵ open · l expand · h back · e edit · D delete · R refresh · H hidden · I ignored · tab focus"
    }
    // Cross-pane keys (H, I, R, D) keep working when the list owns
    // the keyboard; we surface them so the operator can predict the
    // behaviour without reading the dispatcher.
    return "↑/↓ move · ↵ open · l tabs · c close · D delete · n new · r refresh · H hidden · I ignored · ? help · q close · tab focus"
  }
  if (mode === "filter") return "esc clear · ↵ open · q exit filter"
  if (mode === "confirm-close") return "y close · enter/n/esc cancel"
  if (mode === "confirm-delete") return "↵ submit typed name · esc/ctrl+c cancel"
  if (mode === "confirm-edit") return "y confirm · n/esc cancel"
  if (mode === "edit-conflict") return "y reload current · n keep draft · esc cancel"
  if (mode === "edit-structured" || mode === "edit-arbitrary") {
    return "$EDITOR owns terminal · Vim: i edit · Esc · :wq save · :cq cancel"
  }
  if (mode === "tabs") return `1/2/3/4/5 switch · e edit · h back · q close · ${PROJECT_TABS.join(" · ")}`
  return ""
}

function stringify(error: unknown): string {
  if (error instanceof Error) return error.message
  return String(error)
}

export function projectRegistryError(error: string | undefined): string | undefined {
  if (!error) return undefined
  if (error.startsWith("invalid-payload:")) return error
  if (/\b400\b/.test(error)) return "invalid-input: registry rejected the project request"
  if (/\b401\b|\b403\b/.test(error)) return "operator-required: project registry requires operator authorization"
  if (/\b404\b/.test(error)) return "project-not-found: project registry entry was not found"
  return `registry-unavailable: ${error}`
}
