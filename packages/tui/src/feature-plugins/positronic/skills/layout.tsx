/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createMemo, createResource, createSignal, For, Match, Show, Switch } from "solid-js"
import { Frame, useCloseRoute } from "../projects/frame"
import { useSkillsBindings, type SkillsBindingActions } from "./bindings"
import { SkillBrowse } from "./browse"
import { ConfirmGlobal, ConfirmReject } from "./confirm"
import { SkillDetail } from "./detail"
import { EditSkill, spawnSkillEditor, type EditStatus } from "./edit"
import { SkillFilter } from "./filter"
import { Loading, ErrorView } from "./loading"
import { SkillTabs, type SkillTab } from "./tabs"
import type {
  ApproveRequest,
  Mode,
  ProposalInspectResponse,
  ProposalListResponse,
  ProposalSummary,
  RejectRequest,
  SkillDeleteRequest,
  SkillDeleteResponse,
  SkillEditRequest,
  SkillFile,
  SkillListResponse,
  SkillSummary,
} from "./types"

type AsyncState<T> = { pending: boolean; error?: unknown; value?: T }

async function request<T>(api: TuiPluginApi, path: string, init?: RequestInit): Promise<T> {
  const response = await api.request(path, init)
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`)
  return (await response.json()) as T
}

async function loadAll(api: TuiPluginApi): Promise<{
  proposals: readonly ProposalSummary[]
  globalSkills: readonly SkillSummary[]
  localSkills: readonly SkillSummary[]
}> {
  const proposals = await request<ProposalListResponse>(api, "/experimental/positronic/workshop")
  const globalSkills = await request<SkillListResponse>(
    api,
    "/experimental/positronic/skill/list?scope=global",
  )
  let localSkills: SkillListResponse = { skills: [] }
  try {
    localSkills = await request<SkillListResponse>(
      api,
      "/experimental/positronic/skill/list?scope=local",
    )
  } catch {
    localSkills = { skills: [] }
  }
  return {
    proposals: proposals.proposals,
    globalSkills: globalSkills.skills,
    localSkills: localSkills.skills,
  }
}

function phraseFor(operation: "create" | "update" | "delete", name: string): string {
  return `${operation} global skill ${name}`
}

export function SkillsLayout(props: { api: TuiPluginApi }) {
  useCloseRoute(props.api)

  const [data, setData] = createSignal<{
    proposals: readonly ProposalSummary[]
    globalSkills: readonly SkillSummary[]
    localSkills: readonly SkillSummary[]
  }>({ proposals: [], globalSkills: [], localSkills: [] })
  type Data = ReturnType<typeof data>
  const [state, setState] = createSignal<AsyncState<Data>>({ pending: true })

  async function refresh() {
    setState({ pending: true })
    try {
      const next = await loadAll(props.api)
      setData(next)
      setState({ pending: false, value: next })
    } catch (error) {
      setState({ pending: false, error })
    }
  }

  createResource(() => true, refresh)

  const [mode, setMode] = createSignal<Mode>("tabs")
  const [activeTab, setActiveTab] = createSignal<SkillTab>("staging")
  const [stagingIndex, setStagingIndex] = createSignal(0)
  const [globalIndex, setGlobalIndex] = createSignal(0)
  const [localIndex, setLocalIndex] = createSignal(0)
  const [filterText, setFilterText] = createSignal("")
  const [fileState, setFileState] = createSignal<AsyncState<SkillFile>>({ pending: false })
  const [proposalState, setProposalState] = createSignal<AsyncState<ProposalInspectResponse>>({ pending: false })
  const [editStatus, setEditStatus] = createSignal<EditStatus>({ _tag: "idle" })
  const [editScope, setEditScope] = createSignal<"global" | "local" | undefined>(undefined)
  const [editName, setEditName] = createSignal<string | undefined>(undefined)
  const [confirmOp, setConfirmOp] = createSignal<"create" | "update" | "delete" | undefined>(undefined)
  const [confirmProposal, setConfirmProposal] = createSignal<ProposalSummary | undefined>(undefined)
  const [confirmInput, setConfirmInput] = createSignal("")
  const [confirmStatus, setConfirmStatus] = createSignal<"idle" | "loading" | "error">("idle")
  const [confirmError, setConfirmError] = createSignal<string | undefined>(undefined)
  const [rejectStatus, setRejectStatus] = createSignal<"idle" | "loading" | "error">("idle")
  const [rejectError, setRejectError] = createSignal<string | undefined>(undefined)
  const [rejectReason, setRejectReason] = createSignal("")

  const visibleProposals = createMemo<ProposalSummary[]>(() => {
    if (!filterText()) return [...data().proposals]
    const needles = filterText().toLowerCase().split(/\s+/).filter(Boolean)
    return data().proposals.filter((p) =>
      needles.every((needle) =>
        [p.name, p.agentID, p.scopeLabel, p.status].filter((v): v is string => typeof v === "string").join("\n").toLowerCase().includes(needle),
      ),
    )
  })
  const visibleGlobal = createMemo<SkillSummary[]>(() => {
    if (!filterText()) return [...data().globalSkills]
    const needles = filterText().toLowerCase().split(/\s+/).filter(Boolean)
    return data().globalSkills.filter((s) =>
      needles.every((needle) =>
        [s.name, s.path, s.description].filter((v): v is string => typeof v === "string").join("\n").toLowerCase().includes(needle),
      ),
    )
  })
  const visibleLocal = createMemo<SkillSummary[]>(() => {
    if (!filterText()) return [...data().localSkills]
    const needles = filterText().toLowerCase().split(/\s+/).filter(Boolean)
    return data().localSkills.filter((s) =>
      needles.every((needle) =>
        [s.name, s.path, s.description].filter((v): v is string => typeof v === "string").join("\n").toLowerCase().includes(needle),
      ),
    )
  })

  async function loadSkill(scope: "global" | "local", name: string) {
    setFileState({ pending: true })
    try {
      const url = `/experimental/positronic/skill/show?name=${encodeURIComponent(name)}&scope=${scope}`
      const skill = await request<SkillFile>(props.api, url)
      setFileState({ pending: false, value: skill })
    } catch (error) {
      setFileState({ pending: false, error })
    }
  }

  async function loadProposal(agentID: string, proposalID: string) {
    setProposalState({ pending: true })
    try {
      const proposal = await request<ProposalInspectResponse>(
        props.api,
        `/experimental/positronic/workshop/${encodeURIComponent(agentID)}/${encodeURIComponent(proposalID)}`,
      )
      setProposalState({ pending: false, value: proposal })
    } catch (error) {
      setProposalState({ pending: false, error })
    }
  }

  async function approveProposal(agentID: string, proposalID: string, acknowledgeGlobal: boolean): Promise<string | undefined> {
    setState({ pending: true })
    const payload: ApproveRequest = { acknowledgeGlobal }
    try {
      await request<ProposalListResponse>(
        props.api,
        `/experimental/positronic/workshop/${encodeURIComponent(agentID)}/${encodeURIComponent(proposalID)}/approve`,
        { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) },
      )
      await refresh()
      setMode("tabs")
      return undefined
    } catch (error) {
      setState({ pending: false, error })
      return errorMessage(error)
    }
  }

  async function rejectProposal(agentID: string, proposalID: string, reason: string) {
    setRejectStatus("loading")
    setRejectError(undefined)
    const payload: RejectRequest = { reason }
    try {
      await request<ProposalListResponse>(
        props.api,
        `/experimental/positronic/workshop/${encodeURIComponent(agentID)}/${encodeURIComponent(proposalID)}/reject`,
        { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) },
      )
      await refresh()
      setRejectStatus("idle")
      setMode("tabs")
      setRejectReason("")
    } catch (error) {
      setRejectStatus("error")
      setRejectError(errorMessage(error))
    }
  }

  async function deleteSkill(
    scope: "global" | "local",
    name: string,
    acknowledgeGlobal?: boolean,
  ): Promise<string | undefined> {
    setState({ pending: true })
    const payload: SkillDeleteRequest = { name, scope, ...(acknowledgeGlobal ? { acknowledgeGlobal: true } : {}) }
    try {
      await request<SkillDeleteResponse>(props.api, "/experimental/positronic/skill/delete", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      })
      await refresh()
      setMode("tabs")
      return undefined
    } catch (error) {
      setState({ pending: false, error })
      return errorMessage(error)
    }
  }

  function selectedProposal(): ProposalSummary | undefined {
    return visibleProposals()[stagingIndex()]
  }
  function selectedGlobal(): SkillSummary | undefined {
    return visibleGlobal()[globalIndex()]
  }
  function selectedLocal(): SkillSummary | undefined {
    return visibleLocal()[localIndex()]
  }

  async function runEdit(scope: "global" | "local", name: string) {
    setMode("edit")
    setEditScope(scope)
    setEditName(name)
    setEditStatus({ _tag: "loading" })
    // Fetch the full SKILL.md (with content + mtime) before spawning the editor.
    const file = await request<SkillFile>(
      props.api,
      `/experimental/positronic/skill/show?name=${encodeURIComponent(name)}&scope=${scope}`,
    ).catch((error) => {
      setEditStatus({ _tag: "error", message: errorMessage(error) })
      return null
    })
    if (!file) return
    setFileState({ pending: false, value: file })

    const result = await spawnSkillEditor({
      api: props.api,
      value: file.content,
      extension: "md",
    })
    if (result._tag !== "ok") {
      if (result._tag === "no-editor") setEditStatus({ _tag: "no-editor", message: result.message })
      else if (result._tag === "exit") setEditStatus({ _tag: "exit", code: result.code, signal: result.signal })
      else if (result._tag === "spawn-error")
        setEditStatus({ _tag: "spawn-error", message: result.cause.message })
      return
    }
    if (result.value === file.content) {
      setEditStatus({ _tag: "ok", operation: scope === "local" ? "edit-local" : "stage-update-global" })
      await refresh()
      return
    }

    // Persist: Local writes in place; Global stages an update proposal.
    const payload: SkillEditRequest = {
      name,
      scope,
      content: result.value,
      expectedMtime: scope === "local" ? file.mtime : 0,
      acknowledgeGlobal: scope === "global",
    }
    try {
      await request<SkillFile>(props.api, "/experimental/positronic/skill/edit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      })
      setEditStatus({ _tag: "ok", operation: scope === "local" ? "edit-local" : "stage-update-global" })
      await refresh()
    } catch (error) {
      const message = errorMessage(error)
      if (message.includes("conflict") || message.includes("expectedMtime")) {
        setEditStatus({ _tag: "conflict", current: file, draft: result.value })
        return
      }
      if (message.includes("forbidden-global-action")) {
        setEditStatus({ _tag: "validation-error", message: "Refusing global mutation: phrase mismatch" })
        return
      }
      setEditStatus({ _tag: "error", message })
    }
  }

  const actions: SkillsBindingActions = {
    movePrevious() {
      if (mode() === "tab-staging") {
        setStagingIndex((index) => Math.max(0, index - 1))
      } else if (mode() === "tab-global") {
        setGlobalIndex((index) => Math.max(0, index - 1))
      } else if (mode() === "tab-local") {
        setLocalIndex((index) => Math.max(0, index - 1))
      }
    },
    moveNext() {
      if (mode() === "tab-staging") {
        setStagingIndex((index) => Math.min(visibleProposals().length - 1, index + 1))
      } else if (mode() === "tab-global") {
        setGlobalIndex((index) => Math.min(visibleGlobal().length - 1, index + 1))
      } else if (mode() === "tab-local") {
        setLocalIndex((index) => Math.min(visibleLocal().length - 1, index + 1))
      }
    },
    open() {
      const tab = activeTab()
      if (tab === "global") {
        const skill = selectedGlobal()
        if (skill) {
          setMode("tabs")
          loadSkill("global", skill.name)
        }
      } else if (tab === "local") {
        const skill = selectedLocal()
        if (skill) {
          setMode("tabs")
          loadSkill("local", skill.name)
        }
      } else if (tab === "staging") {
        const proposal = selectedProposal()
        if (proposal) loadProposal(proposal.agentID, proposal.id)
      }
    },
    filter() {
      setMode("filter")
    },
    refresh() {
      refresh()
    },
    help() {
      // Hint surfaced by the footer in `tabs`.
    },
    exitFilter() {
      setFilterText("")
      setMode("tabs")
    },
    exitEdit() {
      setMode("tabs")
      setEditStatus({ _tag: "idle" })
    },
    closeRoute() {
      props.api.route.navigate("home")
    },
    tabStaging() {
      setActiveTab("staging")
      setMode("tab-staging")
    },
    tabGlobal() {
      setActiveTab("global")
      setMode("tab-global")
    },
    tabLocal() {
      setActiveTab("local")
      setMode("tab-local")
    },
    edit() {
      const tab = activeTab()
      if (tab === "local") {
        const skill = selectedLocal()
        if (skill) void runEdit("local", skill.name)
      } else if (tab === "global") {
        const skill = selectedGlobal()
        if (skill) {
          setConfirmOp("update")
          setConfirmProposal(undefined)
          setConfirmInput("")
          setConfirmStatus("idle")
          setConfirmError(undefined)
          setMode("confirm-global")
        }
      } else if (tab === "staging") {
        const proposal = selectedProposal()
        if (proposal) loadProposal(proposal.agentID, proposal.id)
      }
    },
    delete() {
      const tab = activeTab()
      if (tab === "local") {
        const skill = selectedLocal()
        if (skill) deleteSkill("local", skill.name)
      } else if (tab === "global") {
        const skill = selectedGlobal()
        if (skill) {
          setConfirmOp("delete")
          setConfirmProposal(undefined)
          setConfirmInput("")
          setConfirmStatus("idle")
          setConfirmError(undefined)
          setMode("confirm-global")
        }
      }
    },
    approve() {
      const proposal = selectedProposal()
      if (!proposal) return
      if (proposal.scope !== "global") {
        void approveProposal(proposal.agentID, proposal.id, false)
        return
      }
      setConfirmOp(proposal.operation)
      setConfirmProposal(proposal)
      setConfirmInput("")
      setConfirmStatus("idle")
      setConfirmError(undefined)
      setMode("confirm-global")
    },
    reject() {
      const proposal = selectedProposal()
      if (!proposal) return
      setMode("confirm-reject")
      setRejectStatus("idle")
      setRejectReason("")
    },
    confirmGlobal() {
      const op = confirmOp()
      const proposal = confirmProposal()
      const skill = selectedGlobal()
      const name = proposal?.name ?? skill?.name
      if (!op || !name) return
      const expected = phraseFor(op, name)
      if (confirmInput() !== expected) {
        setConfirmStatus("error")
        setConfirmError(`Phrase must match exactly: ${expected}`)
        return
      }
      setConfirmStatus("loading")
      setConfirmError(undefined)
      void (async () => {
        try {
          if (proposal) {
            const failure = await approveProposal(proposal.agentID, proposal.id, true)
            if (failure) {
              setConfirmStatus("error")
              setConfirmError(failure)
              return
            }
          } else if (op === "delete") {
            const failure = await deleteSkill("global", name, true)
            if (failure) {
              setConfirmStatus("error")
              setConfirmError(failure)
              return
            }
          } else {
            // `update`: open $EDITOR seeded with the current SKILL.md
            // and stage an update proposal via the shared edit flow.
            // The edit flow owns its own mode transition into "edit",
            // so we intentionally do not flip mode here.
            void runEdit("global", name)
          }
          setConfirmStatus("idle")
          setConfirmInput("")
          setConfirmOp(undefined)
          setConfirmProposal(undefined)
          // Note: for the `update` branch we leave the mode alone —
          // `runEdit` has already switched it to "edit" so the user
          // sees the editor seed and the eventual "saved." / "staged."
          // message via the <EditSkill> right pane.
        } catch (error) {
          setConfirmStatus("error")
          setConfirmError(errorMessage(error))
        }
      })()
    },
    cancelGlobal() {
      setMode("tabs")
      setConfirmInput("")
      setConfirmStatus("idle")
      setConfirmError(undefined)
      setConfirmOp(undefined)
      setConfirmProposal(undefined)
    },
    confirmReject() {
      const proposal = selectedProposal()
      if (!proposal) return
      const reason = rejectReason().trim()
      if (!reason) return
      rejectProposal(proposal.agentID, proposal.id, reason)
    },
    cancelReject() {
      setMode("tabs")
      setRejectReason("")
      setRejectStatus("idle")
      setRejectError(undefined)
    },
    phraseInput() {
      actions.confirmGlobal()
    },
  }

  useSkillsBindings(mode, actions)

  const leftPane = (): unknown => {
    if (state().error && !data().proposals.length && !data().globalSkills.length && !data().localSkills.length) {
      return <ErrorView api={props.api} error={state().error} label="skills" retry={refresh} />
    }
    if (state().pending && !data().proposals.length) {
      return <Loading api={props.api} label="skills" />
    }
    if (mode() === "filter") {
      const items = activeTab() === "staging" ? (visibleProposals() as unknown as ProposalSummary[]) : activeTab() === "global" ? (visibleGlobal() as unknown as SkillSummary[]) : (visibleLocal() as unknown as SkillSummary[])
      return (
        <SkillFilter
          api={props.api}
          items={items as SkillSummary[] | ProposalSummary[]}
          filterText={filterText()}
          selectedIndex={
            activeTab() === "staging" ? stagingIndex() : activeTab() === "global" ? globalIndex() : localIndex()
          }
          onFilterChange={setFilterText}
        />
      )
    }
    if (mode() === "tab-staging") {
      return (
        <SkillBrowse
          api={props.api}
          items={visibleProposals() as unknown as ProposalSummary[]}
          selectedIndex={stagingIndex()}
          pending={state().pending}
          error={state().error}
          onRetry={refresh}
          emptyMessage="No staged proposals."
        />
      )
    }
    if (mode() === "tab-global") {
      return (
        <SkillBrowse
          api={props.api}
          items={visibleGlobal() as unknown as SkillSummary[]}
          selectedIndex={globalIndex()}
          pending={state().pending}
          error={state().error}
          onRetry={refresh}
          emptyMessage="No Global Skills installed."
        />
      )
    }
    if (mode() === "tab-local") {
      return (
        <SkillBrowse
          api={props.api}
          items={visibleLocal() as unknown as SkillSummary[]}
          selectedIndex={localIndex()}
          pending={state().pending}
          error={state().error}
          onRetry={refresh}
          emptyMessage="No Local Skills installed."
        />
      )
    }
    return (
      <SkillBrowse
        api={props.api}
        items={visibleProposals() as unknown as ProposalSummary[]}
        selectedIndex={stagingIndex()}
        pending={state().pending}
        error={state().error}
        onRetry={refresh}
        emptyMessage="No staged proposals."
      />
    )
  }

  const rightPane = (): unknown => {
    if (mode() === "confirm-global") {
      const op = confirmOp()
      const proposal = confirmProposal()
      const skill = selectedGlobal()
      const name = proposal?.name ?? skill?.name
      if (!op || !name) return null
      return (
        <ConfirmGlobal
          api={props.api}
          operation={op}
          name={name}
          phrase={phraseFor(op, name)}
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
      return (
        <EditSkill
          api={props.api}
          scope={editScope()!}
          skill={fileState().value!}
          status={editStatus()}
        />
      )
    }
    return (
      <SkillDetail
        api={props.api}
        file={fileState().value}
        filePending={fileState().pending}
        fileError={fileState().error !== undefined ? errorMessage(fileState().error) : undefined}
        proposal={proposalState().value}
        proposalPending={proposalState().pending}
        proposalError={proposalState().error !== undefined ? errorMessage(proposalState().error) : undefined}
        onRetryFile={() => {
          const skill = fileState().value
          if (skill) loadSkill(skill.scope, skill.name)
        }}
        onRetryProposal={() => {
          const proposal = proposalState().value
          if (proposal) loadProposal(proposal.agentID, proposal.id)
        }}
      />
    )
  }

  return (
    <Frame api={props.api} title="Positronic Skill Workshop">
      <box flexDirection="column" flexGrow={1} minHeight={0}>
        <SkillTabs
          api={props.api}
          active={activeTab()}
          onSelect={(next) => {
            setActiveTab(next)
            if (next === "staging") setMode("tab-staging")
            else if (next === "global") setMode("tab-global")
            else setMode("tab-local")
          }}
          proposalCount={data().proposals.length}
          globalSkills={data().globalSkills}
          localSkills={data().localSkills}
        />
        <box flexDirection="row" flexGrow={1} minHeight={0}>
          <box flexShrink={0} width="40%" flexDirection="column" border>
            {leftPane() as unknown as ReturnType<typeof SkillBrowse>}
          </box>
          <box flexGrow={1} minWidth={0} flexDirection="column" paddingLeft={1}>
            {rightPane() as unknown as ReturnType<typeof SkillDetail>}
          </box>
        </box>
      </box>
    </Frame>
  )
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === "string") return error
  if (error === null || error === undefined) return "unknown error"
  try {
    return JSON.stringify(error)
  } catch {
    return String(error)
  }
}
