/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { TextAttributes } from "@opentui/core"
import { useTerminalDimensions } from "@opentui/solid"
import { batch, createEffect, createMemo, createSignal, For, Match, onMount, Show, Switch } from "solid-js"
import { Frame, navigateToReturnRoute } from "../projects/frame"
import { useSkillsBindings, type SkillsBindingActions } from "./bindings"
import { SkillBrowse } from "./browse"
import { actionForInstalled, confirmationForProposal, phraseFor, type ConfirmationIntent } from "./actions"
import { ConfirmReject, ConfirmTypedPhrase } from "./confirm"
import { SkillDetail } from "./detail"
import { EditInstalledSkill, spawnSkillEditor, type EditStatus } from "./edit"
import { SkillFilter } from "./filter"
import { errorMessage, ErrorView, Loading } from "./loading"
import { reconcileIndex } from "./reconcile"
import { SkillTabs, type SkillTab } from "./tabs"
import type {
  DetailTab,
  Mode,
  Pane,
  ProposalInspectResponse,
  ProposalSummary,
  SkillDeleteRequest,
  SkillDeleteResponse,
  SkillEditRequest,
  SkillFile,
  SkillListResponse,
  SkillScope,
  SkillSummary,
} from "./types"

type AsyncState<T> = { pending: boolean; error?: unknown; value?: T }

export function skillsLayoutForWidth(width: number): "compact" | "split" {
  return width < 80 ? "compact" : "split"
}

export function skillsNavigationWidth(width: number): number {
  return width < 100 ? 34 : 42
}

export class RequestError extends Error {
  readonly status: number
  constructor(status: number, statusText: string, message: string) {
    super(message)
    this.name = "RequestError"
    this.status = status
    this.message = message || `${status} ${statusText}`
  }
}

async function safeBody(response: Response): Promise<string> {
  try {
    return await response.text()
  } catch {
    return ""
  }
}

async function request<T>(api: TuiPluginApi, path: string, init?: RequestInit): Promise<T> {
  const response = await api.request(path, init)
  if (!response.ok) {
    throw new RequestError(response.status, response.statusText, await safeBody(response))
  }
  return (await response.json()) as T
}

/**
 * Skills Navigator entry point. Three primary tabs (`staging`,
 * `global`, `local`), each with its own selected index, and an
 * orthogonal pane focus (`list` / `detail`). Refetches are
 * per-collection so a failure in one tab does not blank the others.
 */
export function SkillsLayout(props: { api: TuiPluginApi }) {
  const dimensions = useTerminalDimensions()
  const compact = createMemo(() => skillsLayoutForWidth(dimensions().width) === "compact")
  const navigationWidth = createMemo(() => skillsNavigationWidth(dimensions().width))
  // Per-collection fetched data and their async state. Loading/error
  // are kept independently so a single 5xx on `local` does not mask
  // successful global listings.
  const [proposals, setProposals] = createSignal<ProposalSummary[]>([])
  const [proposalsState, setProposalsState] = createSignal<AsyncState<ProposalSummary[]>>({
    pending: true,
  })
  const [globalSkills, setGlobalSkills] = createSignal<SkillSummary[]>([])
  const [globalState, setGlobalState] = createSignal<AsyncState<SkillSummary[]>>({
    pending: true,
  })
  const [localSkills, setLocalSkills] = createSignal<SkillSummary[]>([])
  const [localState, setLocalState] = createSignal<AsyncState<SkillSummary[]>>({
    pending: true,
  })

  // Filter is shared across the three tabs so the operator can keep the
  // query while switching tabs.
  const [filterText, setFilterText] = createSignal("")

  // The single selected item per primary tab. Indices are normalized
  // whenever the underlying list shrinks or the filter changes.
  const [activeTab, setActiveTab] = createSignal<SkillTab>("staging")
  const [stagingIndex, setStagingIndex] = createSignal(0)
  const [globalIndex, setGlobalIndex] = createSignal(0)
  const [localIndex, setLocalIndex] = createSignal(0)
  const [pane, setPane] = createSignal<Pane>("list")
  const [detailTab, setDetailTab] = createSignal<DetailTab>("skill-md")

  // Transient state.
  const [mode, setMode] = createSignal<Mode>("browse")
  const [fileState, setFileState] = createSignal<AsyncState<SkillFile>>({ pending: false })
  const [proposalState, setProposalState] = createSignal<AsyncState<ProposalInspectResponse>>({ pending: false })
  const [editStatus, setEditStatus] = createSignal<EditStatus>({ _tag: "idle" })
  const [editScope, setEditScope] = createSignal<SkillScope | undefined>(undefined)
  const [editName, setEditName] = createSignal<string | undefined>(undefined)
  const [pendingIntent, setPendingIntent] = createSignal<ConfirmationIntent | undefined>(undefined)
  const [pendingPhrase, setPendingPhrase] = createSignal("")
  const [confirmInput, setConfirmInput] = createSignal("")
  const [confirmStatus, setConfirmStatus] = createSignal<"idle" | "loading" | "error">("idle")
  const [confirmError, setConfirmError] = createSignal<string | undefined>(undefined)
  const [rejectStatus, setRejectStatus] = createSignal<"idle" | "loading" | "error">("idle")
  const [rejectError, setRejectError] = createSignal<string | undefined>(undefined)
  const [rejectReason, setRejectReason] = createSignal("")
  const [conflictDraft, setConflictDraft] = createSignal<string | undefined>(undefined)
  const [helpOverlay, setHelpOverlay] = createSignal(false)
  let detailRequestVersion = 0

  // ─────────────────────────────────────────────────────── Refreshes
  async function refreshProposals() {
    setProposalsState((s) => ({ ...s, pending: true }))
    try {
      const r = await request<{ proposals: ProposalSummary[] }>(props.api, "/experimental/positronic/workshop")
      const previous = visibleProposals()
      // The workshop endpoint deliberately includes its historical
      // decisions. The navigator is a review queue, so only staged work
      // is actionable or countable here.
      const next = r.proposals.filter((proposal) => proposal.status === "staged")
      setProposals(next)
      setProposalsState({ pending: false, value: next })
      const nextVisible = next.filter(filterForTab())
      setStagingIndex((current) => reconcileIndex(nextVisible, previous, current))
    } catch (error) {
      setProposalsState({ pending: false, error })
    }
  }

  async function refreshGlobal() {
    setGlobalState((s) => ({ ...s, pending: true }))
    try {
      const r = await request<SkillListResponse>(props.api, "/experimental/positronic/skill/list?scope=global")
      const previous = visibleGlobal()
      const next = r.skills
      setGlobalSkills(next)
      setGlobalState({ pending: false, value: next })
      const nextVisible = next.filter(filterForTab())
      setGlobalIndex((current) => reconcileIndex(nextVisible, previous, current))
    } catch (error) {
      setGlobalState({ pending: false, error })
    }
  }

  async function refreshLocal() {
    setLocalState((s) => ({ ...s, pending: true }))
    try {
      const r = await request<SkillListResponse>(props.api, "/experimental/positronic/skill/list?scope=local")
      const previous = visibleLocal()
      const next = r.skills
      setLocalSkills(next)
      setLocalState({ pending: false, value: next })
      const nextVisible = next.filter(filterForTab())
      setLocalIndex((current) => reconcileIndex(nextVisible, previous, current))
    } catch (error) {
      // Surface the failure rather than masking it as a list of zero.
      setLocalState({ pending: false, error })
    }
  }

  async function refreshAll() {
    await Promise.all([refreshProposals(), refreshGlobal(), refreshLocal()])
  }

  // ────────────────────────────────────────────────── Display helpers
  function filterForTab() {
    const q = filterText()
    return (item: ProposalSummary | SkillSummary) => {
      if (!q) return true
      const needles = q.toLowerCase().split(/\s+/).filter(Boolean)
      const haystack = (() => {
        if ("agentID" in item) {
          return [item.name, item.agentID, item.scopeLabel, item.status]
            .filter((v): v is string => typeof v === "string")
            .join("\n")
            .toLowerCase()
        }
        return [item.name, item.path, item.description]
          .filter((v): v is string => typeof v === "string")
          .join("\n")
          .toLowerCase()
      })()
      return needles.every((needle) => haystack.includes(needle))
    }
  }

  const visibleProposals = createMemo<ProposalSummary[]>(() => {
    const items = proposals()
    const pred = filterForTab()
    const filtered = items.filter((p) => pred(p))
    return filtered
  })
  const visibleGlobal = createMemo<SkillSummary[]>(() => {
    const items = globalSkills()
    const pred = filterForTab()
    const filtered = items.filter((s) => pred(s))
    return filtered
  })
  const visibleLocal = createMemo<SkillSummary[]>(() => {
    const items = localSkills()
    const pred = filterForTab()
    const filtered = items.filter((s) => pred(s))
    return filtered
  })

  function clampStagingIndex(value: number) {
    const max = Math.max(0, visibleProposals().length - 1)
    return Math.min(Math.max(value, 0), max)
  }
  function clampGlobalIndex(value: number) {
    const max = Math.max(0, visibleGlobal().length - 1)
    return Math.min(Math.max(value, 0), max)
  }
  function clampLocalIndex(value: number) {
    const max = Math.max(0, visibleLocal().length - 1)
    return Math.min(Math.max(value, 0), max)
  }

  // Re-clamp indexes whenever the visible list shrinks. We use
  // `createEffect` because writing to a signal is a side effect;
  // `createMemo` is for derived values that should not mutate state.
  createEffect(() => {
    void visibleProposals().length
    setStagingIndex((i) => clampStagingIndex(i))
  })
  createEffect(() => {
    void visibleGlobal().length
    setGlobalIndex((i) => clampGlobalIndex(i))
  })
  createEffect(() => {
    void visibleLocal().length
    setLocalIndex((i) => clampLocalIndex(i))
  })

  function selectedProposal(): ProposalSummary | undefined {
    return visibleProposals()[stagingIndex()]
  }
  function selectedGlobal(): SkillSummary | undefined {
    return visibleGlobal()[globalIndex()]
  }
  function selectedLocal(): SkillSummary | undefined {
    return visibleLocal()[localIndex()]
  }

  function selectedScope(): "global" | "local" | "staging" | undefined {
    const tab = activeTab()
    if (tab === "staging") return selectedProposal() ? "staging" : undefined
    if (tab === "global") return selectedGlobal() ? "global" : undefined
    if (tab === "local") return selectedLocal() ? "local" : undefined
    return undefined
  }

  function selectedDetailKey(): string | undefined {
    const tab = activeTab()
    if (tab === "staging") {
      const proposal = selectedProposal()
      return proposal ? `proposal:${proposal.agentID}:${proposal.id}` : undefined
    }
    const skill = tab === "global" ? selectedGlobal() : selectedLocal()
    return skill ? `skill:${skill.scope}:${skill.name}` : undefined
  }

  function clearDetail() {
    detailRequestVersion += 1
    batch(() => {
      setFileState({ pending: false })
      setProposalState({ pending: false })
    })
  }

  // A selection is the identity of the item, not its list slot. Keep the
  // detail pane honest when a tab/filter/refresh selects something else.
  createEffect((previous: string | undefined) => {
    const next = selectedDetailKey()
    if (next !== previous) clearDetail()
    return next
  }, undefined)

  // ─────────────────────────────────────────────────── HTTP actions
  async function loadSkill(scope: SkillScope, name: string) {
    const version = ++detailRequestVersion
    setFileState({ pending: true })
    setProposalState({ pending: false })
    try {
      const url = `/experimental/positronic/skill/show?name=${encodeURIComponent(name)}&scope=${scope}`
      const skill = await request<SkillFile>(props.api, url)
      if (version !== detailRequestVersion) return
      setFileState({ pending: false, value: skill })
      setDetailTab("skill-md")
    } catch (error) {
      if (version !== detailRequestVersion) return
      setFileState({ pending: false, error })
    }
  }

  async function loadProposal(agentID: string, proposalID: string) {
    const version = ++detailRequestVersion
    setProposalState({ pending: true })
    setFileState({ pending: false })
    try {
      const proposal = await request<ProposalInspectResponse>(
        props.api,
        `/experimental/positronic/workshop/${encodeURIComponent(agentID)}/${encodeURIComponent(proposalID)}`,
      )
      if (version !== detailRequestVersion) return
      setProposalState({ pending: false, value: proposal })
    } catch (error) {
      if (version !== detailRequestVersion) return
      setProposalState({ pending: false, error })
    }
  }

  function retryCurrentDetail() {
    const tab = activeTab()
    if (tab === "staging") {
      const proposal = selectedProposal()
      if (proposal) void loadProposal(proposal.agentID, proposal.id)
      return
    }
    const skill = tab === "global" ? selectedGlobal() : selectedLocal()
    if (skill) void loadSkill(skill.scope, skill.name)
  }

  async function approveProposal(
    agentID: string,
    proposalID: string,
    acknowledgeGlobal: boolean,
  ): Promise<string | undefined> {
    try {
      await request<{ proposals: ProposalSummary[] }>(
        props.api,
        `/experimental/positronic/workshop/${encodeURIComponent(agentID)}/${encodeURIComponent(proposalID)}/approve`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ acknowledgeGlobal } satisfies { acknowledgeGlobal?: boolean }),
        },
      )
      await refreshAll()
      return undefined
    } catch (error) {
      return errorMessage(error)
    }
  }

  async function rejectProposal(agentID: string, proposalID: string, reason: string) {
    setRejectStatus("loading")
    setRejectError(undefined)
    try {
      await request<{ proposals: ProposalSummary[] }>(
        props.api,
        `/experimental/positronic/workshop/${encodeURIComponent(agentID)}/${encodeURIComponent(proposalID)}/reject`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ reason }),
        },
      )
      await refreshProposals()
      batch(() => {
        setRejectStatus("idle")
        setRejectReason("")
        setMode("browse")
      })
    } catch (error) {
      batch(() => {
        setRejectStatus("error")
        setRejectError(errorMessage(error))
      })
    }
  }

  async function deleteSkill(
    scope: SkillScope,
    name: string,
    acknowledgeGlobal?: boolean,
  ): Promise<string | undefined> {
    try {
      const payload: SkillDeleteRequest = {
        name,
        scope,
        ...(acknowledgeGlobal ? { acknowledgeGlobal: true } : {}),
      }
      await request<SkillDeleteResponse>(props.api, "/experimental/positronic/skill/delete", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      })
      await refreshAll()
      return undefined
    } catch (error) {
      return errorMessage(error)
    }
  }

  async function refetchSkillAfterConflict(scope: SkillScope, name: string): Promise<SkillFile | undefined> {
    try {
      return await request<SkillFile>(
        props.api,
        `/experimental/positronic/skill/show?name=${encodeURIComponent(name)}&scope=${scope}`,
      )
    } catch (error) {
      setEditStatus({ _tag: "error", message: errorMessage(error) })
      return undefined
    }
  }

  // ───────────────────────────────────────────── Edit / conflict flow
  async function runEdit(scope: SkillScope, name: string) {
    setMode("edit")
    setEditScope(scope)
    setEditName(name)
    setEditStatus({ _tag: "loading" })
    const file = await request<SkillFile>(
      props.api,
      `/experimental/positronic/skill/show?name=${encodeURIComponent(name)}&scope=${scope}`,
    ).catch((error: unknown) => {
      setEditStatus({ _tag: "error", message: errorMessage(error) })
      return null
    })
    if (!file) return
    setFileState({ pending: false, value: file })
    await launchEditor(file, scope)
  }

  async function launchEditor(initial: SkillFile, scope: SkillScope) {
    const result = await spawnSkillEditor({
      api: props.api,
      value: initial.content,
      extension: "md",
      filename: "SKILL.md",
    })
    if (result._tag === "ok") {
      setEditStatus({ _tag: "loading", tmpfile: result.tmpfile })
      await persistEdit(result.value, scope, initial, "initial")
      return
    }
    if (result._tag === "no-editor") {
      setEditStatus({ _tag: "no-editor", message: result.message })
      return
    }
    if (result._tag === "exit") {
      setEditStatus({ _tag: "exit", code: result.code, signal: result.signal })
      return
    }
    if (result._tag === "read-error") {
      setEditStatus({ _tag: "error", message: result.message })
      return
    }
    setEditStatus({ _tag: "spawn-error", message: result.cause.message })
  }

  async function persistEdit(
    next: string,
    scope: SkillScope,
    file: SkillFile,
    strategy: "initial" | "reload" | "keep-draft",
  ) {
    if (next === file.content) {
      setEditStatus({
        _tag: "ok",
        operation: scope === "local" ? "edit-local" : "stage-update-global",
        nextMtime: file.mtime,
      })
      await refreshAll()
      return
    }
    const payload: SkillEditRequest = {
      name: file.name,
      scope,
      content: next,
      expectedMtime: scope === "local" ? file.mtime : 0,
      acknowledgeGlobal: scope === "global",
    }
    try {
      await request<SkillFile>(props.api, "/experimental/positronic/skill/edit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      })
      setEditStatus({
        _tag: "ok",
        operation: scope === "local" ? "edit-local" : "stage-update-global",
        nextMtime: file.mtime,
      })
      await refreshAll()
    } catch (error) {
      if (error instanceof RequestError && error.status === 409) {
        // Refresh the SKILL.md from the server before constructing the
        // ConflictView so the operator sees the actual current content,
        // not the snapshot they originally opened.
        const fresh = await refetchSkillAfterConflict(scope, file.name)
        if (!fresh) return
        setConflictDraft(next)
        setEditStatus({
          _tag: "conflict",
          current: fresh,
          draft: next,
          strategy,
        })
        return
      }
      if (error instanceof RequestError && error.status === 403) {
        setEditStatus({
          _tag: "validation-error",
          message: "Refusing global mutation: server rejected acknowledgement.",
        })
        return
      }
      setEditStatus({ _tag: "error", message: errorMessage(error) })
    }
  }

  async function retryEditFromConflict(strategy: "reload" | "keep-draft") {
    if (editStatus()._tag !== "conflict") return
    const draft = conflictDraft()
    const scope = editScope()
    const name = editName()
    if (draft === undefined || !scope || !name) return
    // Re-fetch the latest SKILL.md regardless of the strategy so the
    // operator can compare with truly current content.
    const fresh = await refetchSkillAfterConflict(scope, name)
    if (!fresh) return
    setFileState({ pending: false, value: fresh })
    setMode("edit")
    setEditStatus({ _tag: "loading" })
    const seed = strategy === "reload" ? fresh.content : draft
    const result = await spawnSkillEditor({
      api: props.api,
      value: seed,
      extension: "md",
      filename: "SKILL.md",
    })
    if (result._tag !== "ok") {
      if (result._tag === "no-editor") {
        setEditStatus({ _tag: "no-editor", message: result.message })
      } else if (result._tag === "exit") {
        setEditStatus({ _tag: "exit", code: result.code, signal: result.signal })
      } else if (result._tag === "read-error") {
        setEditStatus({ _tag: "error", message: result.message })
      } else {
        setEditStatus({ _tag: "spawn-error", message: result.cause.message })
      }
      return
    }
    await persistEdit(result.value, scope, fresh, strategy)
  }

  // ─────────────────────────────────────────────── Confirmation gate
  function startConfirmation(intent: ConfirmationIntent) {
    setPendingIntent(intent)
    setPendingPhrase(phraseFor(intent))
    setConfirmInput("")
    setConfirmStatus("idle")
    setConfirmError(undefined)
    setMode("confirm-typed-phrase")
  }

  async function commitConfirmed() {
    const intent = pendingIntent()
    const phrase = pendingPhrase()
    if (!intent) return
    if (confirmInput() !== phrase) {
      setConfirmStatus("error")
      setConfirmError(`Phrase must match exactly: ${phrase}`)
      return
    }
    setConfirmStatus("loading")
    setConfirmError(undefined)
    try {
      if (intent.kind === "delete-local") {
        const failure = await deleteSkill("local", intent.name)
        if (failure) {
          setConfirmStatus("error")
          setConfirmError(failure)
          return
        }
      } else if (intent.source === "proposal") {
        const target = intent.proposal
          ? proposals().find(
              (proposal) => proposal.agentID === intent.proposal!.agentID && proposal.id === intent.proposal!.id,
            )
          : undefined
        if (!target || target.scope !== "global") {
          setConfirmStatus("error")
          setConfirmError("Proposal is no longer staged.")
          return
        }
        const failure = await approveProposal(target.agentID, target.id, true)
        if (failure) {
          setConfirmStatus("error")
          setConfirmError(failure)
          return
        }
      } else if (intent.operation === "delete") {
        const failure = await deleteSkill("global", intent.name, true)
        if (failure) {
          setConfirmStatus("error")
          setConfirmError(failure)
          return
        }
      } else {
        // update: open $EDITOR seeded with current content and stage an
        // update proposal via the shared edit flow.
        await runEdit("global", intent.name)
        setConfirmInput("")
        setPendingIntent(undefined)
        setConfirmStatus("idle")
        return
      }
      batch(() => {
        setMode("browse")
        setConfirmInput("")
        setPendingIntent(undefined)
        setConfirmStatus("idle")
      })
    } catch (error) {
      setConfirmStatus("error")
      setConfirmError(errorMessage(error))
    }
  }

  function cancelConfirmation() {
    batch(() => {
      setMode("browse")
      setConfirmInput("")
      setConfirmStatus("idle")
      setConfirmError(undefined)
      setPendingIntent(undefined)
      setPendingPhrase("")
    })
  }

  function selectTab(next: SkillTab) {
    batch(() => {
      setActiveTab(next)
      setPane("list")
      setDetailTab("skill-md")
    })
  }

  // ───────────────────────────────────────────────── Actions (binding API)
  const actions: SkillsBindingActions = {
    movePrevious() {
      const tab = activeTab()
      if (tab === "staging") setStagingIndex((i) => clampStagingIndex(i - 1))
      else if (tab === "global") setGlobalIndex((i) => clampGlobalIndex(i - 1))
      else setLocalIndex((i) => clampLocalIndex(i - 1))
    },
    moveNext() {
      const tab = activeTab()
      if (tab === "staging") setStagingIndex((i) => clampStagingIndex(i + 1))
      else if (tab === "global") setGlobalIndex((i) => clampGlobalIndex(i + 1))
      else setLocalIndex((i) => clampLocalIndex(i + 1))
    },
    open() {
      const tab = activeTab()
      if (tab === "staging") {
        const proposal = selectedProposal()
        if (proposal) {
          setPane("detail")
          const loaded = proposalState().value
          if (!loaded || loaded.id !== proposal.id || loaded.agentID !== proposal.agentID) {
            void loadProposal(proposal.agentID, proposal.id)
          }
        }
        return
      }
      if (tab === "global") {
        const skill = selectedGlobal()
        if (skill) {
          setPane("detail")
          void loadSkill("global", skill.name)
        }
        return
      }
      const skill = selectedLocal()
      if (skill) {
        setPane("detail")
        void loadSkill("local", skill.name)
      }
    },
    filter() {
      setMode("filter")
    },
    refresh() {
      void refreshAll()
    },
    help() {
      setHelpOverlay(true)
      setMode("help")
    },
    exitFilter() {
      setFilterText("")
      setMode("browse")
    },
    exitHelp() {
      setHelpOverlay(false)
      setMode("browse")
    },
    exitEdit() {
      setMode("browse")
      setEditStatus({ _tag: "idle" })
    },
    closeRoute() {
      navigateToReturnRoute(props.api)
    },
    focusList() {
      setPane("list")
    },
    focusDetail() {
      // Detail sub-tabs only matter when an installed skill is loaded.
      if (activeTab() === "staging") {
        // Staging detail also uses `detail` pane for showing the proposal
        // body. No sub-tabs.
        setPane("detail")
        const proposal = selectedProposal()
        const loaded = proposalState().value
        if (proposal && (!loaded || loaded.id !== proposal.id || loaded.agentID !== proposal.agentID)) {
          void loadProposal(proposal.agentID, proposal.id)
        }
        return
      }
      const skill = activeTab() === "global" ? selectedGlobal() : selectedLocal()
      if (!skill) return
      setPane("detail")
      const loaded = fileState().value
      if (!loaded || loaded.name !== skill.name) {
        void loadSkill(skill.scope, skill.name)
      }
    },
    tabStaging() {
      selectTab("staging")
    },
    tabGlobal() {
      selectTab("global")
    },
    tabLocal() {
      selectTab("local")
    },
    edit() {
      const tab = activeTab()
      if (tab === "staging") return
      const scope: SkillScope = tab
      const skill = tab === "global" ? selectedGlobal() : selectedLocal()
      if (!skill) return
      const result = actionForInstalled(scope, "edit", skill.name)
      if (result.kind === "direct") {
        void runEdit(scope, skill.name)
        return
      }
      startConfirmation(result.intent)
    },
    delete() {
      const tab = activeTab()
      if (tab === "staging") {
        const proposal = selectedProposal()
        if (!proposal) return
        const result = confirmationForProposal(proposal)
        if (result.kind === "direct") {
          void approveProposal(proposal.agentID, proposal.id, false)
        } else {
          startConfirmation(result.intent)
        }
        return
      }
      const scope: SkillScope = tab
      const skill = tab === "global" ? selectedGlobal() : selectedLocal()
      if (!skill) return
      const result = actionForInstalled(scope, "delete", skill.name)
      if (result.kind === "direct") {
        void deleteSkill(scope, skill.name)
        return
      }
      startConfirmation(result.intent)
    },
    approve() {
      const proposal = selectedProposal()
      if (!proposal) return
      const result = confirmationForProposal(proposal)
      if (result.kind === "direct") {
        void approveProposal(proposal.agentID, proposal.id, false)
        return
      }
      startConfirmation(result.intent)
    },
    reject() {
      const proposal = selectedProposal()
      if (!proposal) return
      setMode("confirm-reject")
      setRejectStatus("idle")
      setRejectReason("")
    },
    confirmTypedPhrase: commitConfirmed,
    cancelTypedPhrase: cancelConfirmation,
    confirmReject() {
      const proposal = selectedProposal()
      if (!proposal) return
      const reason = rejectReason().trim()
      if (!reason) {
        setRejectStatus("error")
        setRejectError("A reason is required to reject a proposal.")
        return
      }
      void rejectProposal(proposal.agentID, proposal.id, reason)
    },
    cancelReject() {
      batch(() => {
        setMode("browse")
        setRejectReason("")
        setRejectStatus("idle")
        setRejectError(undefined)
      })
    },
    detailSkillMd() {
      setDetailTab("skill-md")
    },
    detailFrontmatter() {
      setDetailTab("frontmatter")
    },
    detailMeta() {
      setDetailTab("meta")
    },
    conflictReload() {
      void retryEditFromConflict("reload")
    },
    conflictKeepDraft() {
      void retryEditFromConflict("keep-draft")
    },
  }

  useSkillsBindings(
    mode,
    () => ({
      activeTab: activeTab(),
      pane: pane(),
      selectedScope: selectedScope(),
    }),
    actions,
  )

  // ──────────────────────────────────────────────────────── View
  onMount(() => {
    void refreshAll()
  })

  const title = (): string => {
    const tab = activeTab()
    if (tab === "staging") return "Staging"
    if (tab === "global") {
      const skill = selectedGlobal()
      return skill ? `Global · ${skill.name}` : "Global Skills"
    }
    const skill = selectedLocal()
    return skill ? `Local · ${skill.name}` : "Local Skills"
  }

  const status = (): string => {
    if (mode() === "confirm-typed-phrase") return "confirmation required"
    if (mode() === "confirm-reject") return "rejecting proposal"
    if (mode() === "filter") return `filter: ${filterText() || "(empty)"}`
    if (mode() === "help") return "help"
    if (mode() === "edit") return "$EDITOR owns terminal"
    return `${pane()} focus`
  }

  const hint = (): string => {
    const tab = activeTab()
    if (tab === "staging") return `staging · ${proposals().length} proposals`
    if (tab === "global") return `global · ${globalSkills().length} skills`
    return `local · ${localSkills().length} skills`
  }

  const keymap = (): string => {
    const m = mode()
    if (m === "confirm-typed-phrase") return "return confirm · esc cancel"
    if (m === "confirm-reject") return "return reject · esc cancel"
    if (m === "edit") return "esc back"
    if (m === "filter") return "type to filter · ↵ open · esc clear"
    if (m === "help") return "esc/? close help"
    if (pane() === "list") {
      if (activeTab() === "staging") {
        return "↵ inspect · a approve · x reject · ? help"
      }
      return "↵ open · e edit · d delete · ? help"
    }
    if (activeTab() === "staging") return "tab list · a approve · x reject · ? help"
    return "tab list · 1/2/3 view · e edit · ? help"
  }

  function renderListPane() {
    const tab = activeTab()
    if (tab === "staging") {
      const state = proposalsState()
      return (
        <Switch>
          <Match when={state.error && proposals().length === 0}>
            <ErrorView api={props.api} error={state.error} label="proposals" retry={() => void refreshProposals()} />
          </Match>
          <Match when={mode() === "filter"}>
            <SkillFilter
              api={props.api}
              items={visibleProposals()}
              filterText={filterText()}
              selectedIndex={stagingIndex()}
              onFilterChange={setFilterText}
              groupByScope
              focused={pane() === "list"}
              emptyMessage="No staged proposals"
              emptyDescription="New proposals from agents appear here."
            />
          </Match>
          <Match when={true}>
            <SkillBrowse
              api={props.api}
              items={visibleProposals()}
              selectedIndex={stagingIndex()}
              groupByScope
              pending={state.pending}
              error={state.error}
              onRetry={() => void refreshProposals()}
              emptyMessage="No staged proposals"
              emptyDescription="New proposals from agents appear here."
              focused={pane() === "list"}
            />
          </Match>
        </Switch>
      )
    }
    if (tab === "global") {
      const state = globalState()
      return (
        <Switch>
          <Match when={state.error && globalSkills().length === 0}>
            <ErrorView api={props.api} error={state.error} label="global skills" retry={() => void refreshGlobal()} />
          </Match>
          <Match when={mode() === "filter"}>
            <SkillFilter
              api={props.api}
              items={visibleGlobal()}
              filterText={filterText()}
              selectedIndex={globalIndex()}
              onFilterChange={setFilterText}
              focused={pane() === "list"}
              emptyMessage="No Global Skills installed"
              emptyDescription="Install or approve a Global Skill to see it here."
            />
          </Match>
          <Match when={true}>
            <SkillBrowse
              api={props.api}
              items={visibleGlobal()}
              selectedIndex={globalIndex()}
              pending={state.pending}
              error={state.error}
              onRetry={() => void refreshGlobal()}
              emptyMessage="No Global Skills installed"
              emptyDescription="Install or approve a Global Skill to see it here."
              focused={pane() === "list"}
            />
          </Match>
        </Switch>
      )
    }
    const state = localState()
    return (
      <Switch>
        <Match when={state.error && localSkills().length === 0}>
          <ErrorView api={props.api} error={state.error} label="local skills" retry={() => void refreshLocal()} />
        </Match>
        <Match when={mode() === "filter"}>
          <SkillFilter
            api={props.api}
            items={visibleLocal()}
            filterText={filterText()}
            selectedIndex={localIndex()}
            onFilterChange={setFilterText}
            focused={pane() === "list"}
            emptyMessage="No Local Skills in this project"
            emptyDescription="Create a Local Skill in the active project to see it here."
          />
        </Match>
        <Match when={true}>
          <SkillBrowse
            api={props.api}
            items={visibleLocal()}
            selectedIndex={localIndex()}
            pending={state.pending}
            error={state.error}
            onRetry={() => void refreshLocal()}
            emptyMessage="No Local Skills in this project"
            emptyDescription="Create a Local Skill in the active project to see it here."
            focused={pane() === "list"}
          />
        </Match>
      </Switch>
    )
  }

  function renderRightPane() {
    if (mode() === "confirm-typed-phrase") {
      const intent = pendingIntent()
      const phrase = pendingPhrase()
      if (!intent || !phrase) return null
      return (
        <ConfirmTypedPhrase
          api={props.api}
          intent={intent}
          phrase={phrase}
          input={confirmInput()}
          onInputChange={setConfirmInput}
          status={confirmStatus()}
          errorMessage={confirmError()}
        />
      )
    }
    if (mode() === "confirm-reject") {
      const proposal = selectedProposal()
      if (!proposal) return null
      return (
        <ConfirmReject
          api={props.api}
          proposalName={proposal.name}
          reason={rejectReason()}
          onReasonChange={setRejectReason}
          status={rejectStatus()}
          errorMessage={rejectError()}
        />
      )
    }
    if (mode() === "edit" && editScope() && fileState().value) {
      const scope = editScope()!
      const skill = fileState().value!
      return <EditInstalledSkill api={props.api} scope={scope} skill={skill} status={editStatus()} />
    }
    return (
      <Switch>
        <Match when={fileState().pending}>
          <Loading api={props.api} label="SKILL.md" />
        </Match>
        <Match when={fileState().error !== undefined}>
          <ErrorView
            api={props.api}
            error={errorMessage(fileState().error)}
            label="SKILL.md"
            retry={retryCurrentDetail}
          />
        </Match>
        <Match when={proposalState().pending}>
          <Loading api={props.api} label="proposal" />
        </Match>
        <Match when={proposalState().error !== undefined}>
          <ErrorView
            api={props.api}
            error={errorMessage(proposalState().error)}
            label="proposal"
            retry={retryCurrentDetail}
          />
        </Match>
        <Match when={true}>
          <SkillDetail
            api={props.api}
            file={fileState().value}
            filePending={false}
            fileError={undefined}
            proposal={proposalState().value}
            proposalPending={false}
            proposalError={undefined}
            detailTab={detailTab()}
            onDetailTabChange={setDetailTab}
            onRetryFile={retryCurrentDetail}
            onRetryProposal={retryCurrentDetail}
            focused={pane() === "detail"}
          />
        </Match>
      </Switch>
    )
  }

  function renderHelpOverlay() {
    if (!helpOverlay()) return null
    return (
      <box
        data-testid="skills-help-overlay"
        position="absolute"
        zIndex={100}
        left={Math.max(1, Math.floor((dimensions().width - Math.min(72, dimensions().width - 6)) / 2))}
        top={Math.max(1, Math.floor((dimensions().height - Math.min(22, dimensions().height - 4)) / 2))}
        width={Math.min(72, dimensions().width - 6)}
        height={Math.min(22, dimensions().height - 4)}
        border={["left", "right", "top", "bottom"]}
        borderColor={props.api.theme.current.borderActive ?? props.api.theme.current.primary}
        backgroundColor={props.api.theme.current.backgroundPanel}
        flexDirection="column"
        paddingLeft={2}
        paddingRight={2}
        paddingTop={1}
        paddingBottom={1}
      >
        <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>
          Skills Navigator · Keybindings
        </text>
        <For each={HELP_GROUPS}>
          {(group) => (
            <box flexDirection="column" paddingTop={1}>
              <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>
                {group.title}
              </text>
              <For each={group.lines}>{(line) => <text>{line}</text>}</For>
            </box>
          )}
        </For>
      </box>
    )
  }

  function renderNavigationPane() {
    return (
      <box flexGrow={1} minHeight={0} flexDirection="column">
        <SkillTabs
          api={props.api}
          active={activeTab()}
          onSelect={selectTab}
          proposalCount={proposalsState().value?.length ?? proposals().length}
          globalSkills={globalState().value ?? globalSkills()}
          localSkills={localState().value ?? localSkills()}
        />
        <Switch>
          <Match
            when={
              proposalsState().pending &&
              globalState().pending &&
              localState().pending &&
              proposals().length === 0 &&
              globalSkills().length === 0 &&
              localSkills().length === 0
            }
          >
            <Loading api={props.api} label="skills" />
          </Match>
          <Match when={true}>{renderListPane()}</Match>
        </Switch>
      </box>
    )
  }

  function renderDetailPanel() {
    return (
      <box flexGrow={1} minWidth={0} minHeight={0} flexDirection="column" paddingLeft={compact() ? 0 : 2}>
        {renderRightPane()}
      </box>
    )
  }

  const compactDetailVisible = () =>
    pane() === "detail" || mode() === "confirm-typed-phrase" || mode() === "confirm-reject" || mode() === "edit"

  return (
    <Frame
      api={props.api}
      title={`Skills Navigator › ${title()}`}
      hint={hint()}
      status={status()}
      keymap={keymap()}
      headerHint={mode() === "browse" ? "? help · esc close" : "esc cancel"}
    >
      <box flexDirection="row" flexGrow={1} minHeight={0}>
        <Show when={!compact()}>
          <box
            data-testid="skills-navigation-panel"
            flexShrink={0}
            width={navigationWidth()}
            minWidth={34}
            maxWidth={48}
            minHeight={0}
            flexDirection="column"
            paddingRight={1}
            border={["right"]}
            borderColor={
              pane() === "list"
                ? props.api.theme.current.primary
                : (props.api.theme.current.borderSubtle ?? props.api.theme.current.textMuted)
            }
            backgroundColor={props.api.theme.current.backgroundPanel}
          >
            {renderNavigationPane()}
          </box>
          {renderDetailPanel()}
        </Show>
        <Show when={compact()}>
          <Show when={compactDetailVisible()} fallback={renderNavigationPane()}>
            {renderDetailPanel()}
          </Show>
        </Show>
      </box>
      {renderHelpOverlay()}
    </Frame>
  )
}

const HELP_GROUPS = [
  {
    title: "NAVIGATION",
    lines: ["↑↓ move selection · return open", "1/2/3 tabs or detail views · tab change focus", "/ filter · r refresh"],
  },
  {
    title: "ACTIONS",
    lines: ["a approve · x reject", "e edit · d delete"],
  },
  {
    title: "VIEW",
    lines: ["? toggle help · esc cancel/close · q close"],
  },
]
