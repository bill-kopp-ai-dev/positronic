/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { TextAttributes, type InputRenderable, type ScrollBoxRenderable } from "@opentui/core"
import { useKeyboard } from "@opentui/solid"
import { createEffect, createMemo, createSignal, For, onMount, Show } from "solid-js"
import { OPENCODE_BASE_MODE, useBindings } from "../../../keymap"
import { Frame, navigateToReturnRoute } from "../projects/frame"
import { DialogSelect } from "../../../ui/dialog-select"
import { useDialog } from "../../../ui/dialog"
import { ManagedMcpApi, type Command, type InstalledServer, type ServerConfig, type ProjectItem, type TransitionChoices, type TransitionPreview } from "./managed-api"

function ProjectPicker(props: {
  api: TuiPluginApi
  items: ProjectItem[]
  initial: string[]
  sourceConfig?: ServerConfig
  sourceProjectRoot?: string
  currentProjectKey?: string
  activated?: boolean
  applyOnDone?: "scope" | "projects"
  onDone: (keys: string[]) => void
}) {
  const [selected, setSelected] = createSignal(new Set(props.initial))
  const [focused, setFocused] = createSignal("__done")
  const [filter, setFilter] = createSignal("")
  const options = createMemo(() => [
    { title: props.applyOnDone === "projects" && selected().size === 0 ? "Remove access from all projects" : props.applyOnDone ? `Apply · ${selected().size} selected` : `Done · ${selected().size} selected`, value: "__done",
      description: props.applyOnDone === "projects" && selected().size === 0 ? "Revoke access everywhere; keep saved project setups" : props.applyOnDone ? "Apply this project access list" : "Review this project selection",
      disabled: props.applyOnDone === "scope" && selected().size === 0 },
    { title: "Select all registered projects", value: "__all", description: "Broad local access" },
    { title: "Clear selection", value: "__clear" },
    ...props.items.map((item) => ({
      title: `${item.summary ? selected().has(item.summary.projectKey) ? "☑" : "☐" : "×"} ${item.summary?.displayName ?? item.projectRoot}`,
      value: item.summary?.projectKey ?? `__invalid:${item.projectRoot}`,
      description: item.summary ? `${props.initial.includes(item.summary.projectKey) ? "Allowed now · " : ""}${props.currentProjectKey === item.summary.projectKey ? "Current project · " : ""}${item.summary.projectRoot}` : item.issue ?? "Registration unavailable",
      disabled: !item.summary,
    })),
  ])
  function select(value: string) {
    if (value === "__done") {
      if (props.applyOnDone === "scope" && selected().size === 0) return
      props.onDone([...selected()]); return
    }
    if (value === "__all") { setSelected(new Set(props.items.flatMap((project) => project.summary ? [project.summary.projectKey] : []))); return }
    if (value === "__clear") { setSelected(new Set<string>()); return }
    if (value.startsWith("__invalid:")) return
    const next = new Set(selected())
    if (next.has(value)) next.delete(value)
    else next.add(value)
    setSelected(next)
  }
  useKeyboard((event) => {
    if (event.name !== "space" || filter()) return
    event.preventDefault()
    event.stopPropagation()
    select(focused())
  })
  return <DialogSelect
    title={props.applyOnDone === "scope" ? `Global → Local · ${selected().size} selected` : props.applyOnDone === "projects" ? `Local access · ${selected().size} selected` : `Allowed projects · ${selected().size} selected`}
    options={options()}
    preserveSelection
    footer={props.applyOnDone ? <box flexDirection="column">
      <text>{props.applyOnDone === "scope" ? "Selected projects will receive the global profile." : selected().size === 0 ? "Access will be revoked and the server deactivated; project setups stay saved." : "The selection defines project access. Previous setups are reused when available."} {selected().size ? `Activation stays ${props.activated ? "on when checks pass" : "off"}.` : ""}</text>
      <text>{props.sourceProjectRoot ? `New projects inherit the profile from ${props.sourceProjectRoot}. ` : ""}Network: {props.sourceConfig?.network ?? "not configured"} · {props.sourceConfig?.allowedTools.length ?? 0} tools</text>
      <For each={(props.sourceConfig?.mounts ?? []).slice(0, 2)}>{(mount) => <text>
        Reuse mount in selected projects: {mount.source} → {mount.target} ({mount.readonly ? "read-only" : "read/write"})
      </text>}</For>
      <Show when={(props.sourceConfig?.mounts.length ?? 0) > 2}>
        <text>And {props.sourceConfig!.mounts.length - 2} more mounts.</text>
      </Show>
      <text>Choose the projects, then select Apply to save this access list.</text>
    </box> : undefined}
    onMove={(item) => setFocused(item.value)}
    onFilter={setFilter}
    onSelect={(item) => select(item.value)}
  />
}

const sections = ["overview", "installed", "global", "local", "discover"] as const
type Section = (typeof sections)[number]
const imageLabel = (server?: InstalledServer) => server?.source.type === "local-image" ? server.source.imageId : server?.source.reference ?? ""
const isActive = (server: InstalledServer) => server.activated
type SetupDraft = Pick<ServerConfig, "network" | "mounts" | "allowedTools">

export function SetupEditor(props: { api: TuiPluginApi; roots: (string | undefined)[]; initial?: ServerConfig; onDone: (value?: SetupDraft) => void }) {
  const dialog = useDialog()
  const [network, setNetwork] = createSignal(props.initial?.network ?? "none")
  const [mounts, setMounts] = createSignal(props.initial?.mounts.map((mount) => `${mount.source}|${mount.target}|${mount.readonly ? "ro" : "rw"}`).join("; ") ?? "")
  const [tools, setTools] = createSignal(props.initial?.allowedTools.join(", ") ?? "")
  const [error, setError] = createSignal("")
  let networkInput: InputRenderable | undefined
  let mountsInput: InputRenderable | undefined
  let toolsInput: InputRenderable | undefined
  const inputs = () => [networkInput, mountsInput, toolsInput]

  function submit() {
    const mode = network().trim()
    if (mode !== "none" && mode !== "bridge" && mode !== "host") { setError("Network must be none, bridge or host"); return }
    const parsed = mounts().trim() ? mounts().split(";").map((line) => {
      const [source, target, access] = line.trim().split("|").map((part) => part.trim())
      if (!source?.startsWith("/") || !target?.startsWith("/") || (access !== "ro" && access !== "rw")) return undefined
      return { source, target, readonly: access === "ro" }
    }) : []
    if (parsed.some((mount) => !mount)) { setError("Mount format: /source|/target|ro or rw; separate multiple mounts with ;"); return }
    props.onDone({ network: mode, mounts: parsed as ServerConfig["mounts"], allowedTools: tools().split(",").map((tool) => tool.trim()).filter(Boolean) })
  }

  useBindings(() => ({
    priority: 1,
    bindings: [
      { key: "tab", desc: "Next setup field", group: "Dialog", cmd: () => {
        const current = inputs().findIndex((input) => input?.focused)
        inputs()[(current + 1) % 3]?.focus()
      } },
      { key: "return", desc: "Save MCP setup", group: "Dialog", cmd: submit },
    ],
  }))
  onMount(() => { dialog.setSize("large"); setTimeout(() => networkInput?.focus(), 1) })

  return <box paddingLeft={2} paddingRight={2} paddingBottom={1} gap={1}>
    <text attributes={TextAttributes.BOLD}>Complete MCP setup · {props.roots.length} project{props.roots.length === 1 ? "" : "s"}</text>
    <For each={props.roots}>{(root) => <text wrapMode="word" fg={props.api.theme.current.textMuted}>• {root ?? "All projects (Global)"}</text>}</For>
    <text>Network · none, bridge or host</text>
    <input ref={(input: InputRenderable) => (networkInput = input)} value={network()} onInput={setNetwork} placeholder="none" />
    <text>Mounts · /source|/target|ro or rw; separate with ;</text>
    <input ref={(input: InputRenderable) => (mountsInput = input)} value={mounts()} onInput={setMounts} placeholder="No mounts" />
    <text>Allowed tools · comma-separated names</text>
    <input ref={(input: InputRenderable) => (toolsInput = input)} value={tools()} onInput={setTools} placeholder="No tools yet" />
    <Show when={error()}><text fg={props.api.theme.current.error}>{error()}</text></Show>
    <text fg={props.api.theme.current.textMuted}>Tab moves between fields · Enter saves · Esc cancels</text>
    <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary} onMouseUp={submit}>[ Save setup ]</text>
  </box>
}

const statusLabel = (status?: string) => {
  if (status === "ready") return "Ready"
  if (status === "pending-configuration") return "Needs setup"
  if (status === "pending-tools") return "Choose tools"
  if (status === "unassigned") return "No access"
  if (status === "disabled") return "Off"
  if (status === "image-missing") return "Image unavailable"
  if (status === "error") return "Needs attention"
  return "Checking"
}

export function McpManagedLayout(props: { api: TuiPluginApi }) {
  let serverList: ScrollBoxRenderable | undefined
  let detailScroll: ScrollBoxRenderable | undefined
  const params: Record<string, unknown> | undefined = "params" in props.api.route.current ? props.api.route.current.params : undefined
  const initial = sections.find((item) => item === params?.section) ?? "overview"
  const [section, setSection] = createSignal<Section>(initial)
  const [inventory, setInventory] = createSignal<Awaited<ReturnType<typeof ManagedMcpApi.installed>>>({ servers: [], statuses: {}, projectStatuses: {}, retainedProjects: {}, currentDirectory: "" })
  const [selectedIndex, setSelectedIndex] = createSignal(0)
  const [detail, setDetail] = createSignal<{ server: InstalledServer; config?: ServerConfig }>()
  const [notice, setNotice] = createSignal(params?.section === "catalogs" || params?.section === "profiles"
    ? "Docker MCP catalogs and profiles are archived; use Installed to manage local images."
    : "")
  const [pending, setPending] = createSignal(false)
  const [operatorToken, setOperatorToken] = createSignal<string>()
  const [localTokenRejected, setLocalTokenRejected] = createSignal(false)
  const rows = createMemo(() => inventory().servers.filter((server) =>
    section() === "installed" || section() === "overview" ||
    (section() === "global" && server.scope === "global") ||
    (section() === "local" && server.scope === "local"),
  ))
  const selected = createMemo(() => rows()[Math.min(selectedIndex(), Math.max(0, rows().length - 1))])
  const detailState = createMemo(() => inventory().statuses[detail()?.server.id ?? ""]?.status ?? "pending-configuration")
  const selectedProjectStatuses = createMemo(() => detail()?.server.allowedProjects.map((project) => ({
    ...project, status: inventory().projectStatuses[detail()?.server.id ?? ""]?.[project.projectKey]?.status,
  })) ?? [])
  const projectsNeedingSetup = createMemo(() => selectedProjectStatuses().filter((project) => project.status === "pending-configuration"))
  const readyProjects = createMemo(() => selectedProjectStatuses().filter((project) => project.status === "ready").length)
  const detailStateColor = createMemo(() =>
    detailState() === "ready"
      ? (props.api.theme.current.success ?? props.api.theme.current.primary)
      : (props.api.theme.current.warning ?? props.api.theme.current.primary),
  )
  const nextAction = createMemo(() => {
    const status = detailState()
    if (status === "error" && inventory().statuses[detail()?.server.id ?? ""]?.reason?.includes("recovery")) return "Restore previous scope"
    if (detail()?.server.scope === "local") {
      if (!detail()?.server.allowedProjects.length) return "Choose local projects"
      if (projectsNeedingSetup().length) return `Complete setup for ${projectsNeedingSetup().length} project${projectsNeedingSetup().length === 1 ? "" : "s"}`
      if (selectedProjectStatuses().some((project) => project.status === "image-missing")) return "Choose available image"
      if (selectedProjectStatuses().some((project) => project.status === "error")) return "Review project setup"
      if (selectedProjectStatuses().some((project) => project.status === "pending-tools")) return "Choose allowed tools"
      if (!detail()?.server.activated) return "Turn on server"
      if (status === "unassigned") return inventory().currentProjectRoot ? "Add current project" : "Open an allowed project"
    }
    if (detail()?.server.scope === "global" && !detail()?.config) return "Complete global setup"
    if (!detail()?.server.activated) return "Turn on server"
    if (status === "pending-configuration") return "Complete global setup"
    if (status === "pending-tools") return "Choose allowed tools"
    if (status === "image-missing") return "Choose available image"
    if (status === "error") return "Review setup error"
    return ""
  })

  function switchSection(next: Section) {
    const id = selected()?.id
    setSection(next)
    const index = rows().findIndex((item) => item.id === id)
    setSelectedIndex(index >= 0 ? index : 0)
  }

  async function refresh() {
    setPending(true)
    try {
      const selectedId = selected()?.id
      const next = await ManagedMcpApi.installed(props.api)
      setInventory({ ...next, retainedProjects: next.retainedProjects ?? {}, currentDirectory: next.currentDirectory ?? "" })
      const index = rows().findIndex((item) => item.id === selectedId)
      setSelectedIndex(index >= 0 ? index : Math.min(selectedIndex(), Math.max(0, rows().length - 1)))
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : String(cause))
    } finally { setPending(false) }
  }

  async function loadDetail(server = selected(), projectRoot?: string) {
    if (!server) { setDetail(undefined); return }
    try {
      const root = projectRoot ?? (server.scope === "local"
        ? server.allowedProjects.find((project) => project.projectRoot === inventory().currentProjectRoot)?.projectRoot ?? server.allowedProjects[0]?.projectRoot
        : undefined)
      setDetail(await ManagedMcpApi.inspect(props.api, server.id, root))
    } catch (cause) {
      setDetail({ server })
      setNotice(cause instanceof Error ? cause.message : String(cause))
    }
  }

  function ask(title: string, value = "", placeholder = ""): Promise<string | undefined> {
    return new Promise((done) => {
      props.api.ui.dialog.replace(() => (
        <props.api.ui.DialogPrompt
          title={title}
          value={value}
          placeholder={placeholder}
          onConfirm={(text) => { done(text.trim()); props.api.ui.dialog.clear() }}
          onCancel={() => { done(undefined); props.api.ui.dialog.clear() }}
        />
      ), () => done(undefined))
    })
  }

  function choose<T extends string>(title: string, items: { title: string; value: T; description?: string }[]): Promise<T | undefined> {
    return new Promise((done) => {
      props.api.ui.dialog.replace(() => (
        <props.api.ui.DialogSelect
          title={title}
          options={items}
          onSelect={(item) => { done(item.value); props.api.ui.dialog.clear() }}
        />
      ), () => done(undefined))
    })
  }

  function editSetup(roots: (string | undefined)[], initial?: ServerConfig): Promise<SetupDraft | undefined> {
    return new Promise((done) => props.api.ui.dialog.replace(() => <SetupEditor api={props.api} roots={roots} initial={initial} onDone={(value) => {
      done(value); props.api.ui.dialog.clear()
    }} />, () => done(undefined)))
  }

  async function token(): Promise<string | undefined> {
    if (operatorToken()) return operatorToken()
    const local = localTokenRejected() ? undefined : await ManagedMcpApi.localToken()
    if (local) { setOperatorToken(local); return local }
    const entered = await ask("Operator token (stored only in this TUI session)", "", "Paste operator token")
    if (entered) setOperatorToken(entered)
    return entered
  }

  async function adminCommand(input: Command) {
    const credential = await token()
    if (!credential) throw new Error("Operator credential required")
    try {
      return await ManagedMcpApi.command(props.api, input, credential)
    } catch (cause) {
      if (!(cause instanceof Error) || !/\(401\)/.test(cause.message)) throw cause
      setOperatorToken(undefined)
      setLocalTokenRejected(true)
      const replacement = await token()
      if (!replacement) throw new Error("Operator credential required")
      return await ManagedMcpApi.command(props.api, input, replacement)
    }
  }

  async function run(input: Command) {
    setPending(true)
    try {
      const result = await adminCommand(input)
      await refresh()
      if ("backup" in result && result.backup) setNotice(`Saved backup: ${result.backup}`)
      else if (input.action === "activate" && "activated" in input) setNotice(`${input.activated ? "Activated" : "Deactivated"} ${input.id}`)
      else if (input.action === "forget-config") setNotice("Saved project setup deleted")
      else setNotice(`${input.action} complete`)
      await loadDetail(inventory().servers.find((item) => item.id === ("id" in input ? input.id : "")))
    } catch (cause) {
      await refresh().catch(() => {})
      setNotice(cause instanceof Error ? cause.message : String(cause))
      if (cause instanceof Error && /401/.test(cause.message)) setOperatorToken(undefined)
    } finally { setPending(false) }
  }

  async function install() {
    let imageId: string | undefined
    try {
      const images = (await ManagedMcpApi.images(props.api)).images.filter((image) => image.id.startsWith("sha256:"))
      imageId = await choose("Local Docker image", [
        ...images.map((image) => ({ title: `${image.repository}:${image.tag}`, value: image.id, description: image.id })),
        { title: "Enter full image ID", value: "manual", description: "sha256:…" },
      ])
    } catch (cause) { setNotice(cause instanceof Error ? cause.message : String(cause)); return }
    if (imageId === "manual") imageId = await ask("Full local image ID", "sha256:")
    if (!imageId) return
    const id = await ask("Server ID", "", "lowercase ID")
    if (!id) return
    const displayName = await ask("Display name", id)
    if (displayName === undefined) return
    const description = await ask("Description", "")
    if (description === undefined) return
    const version = await ask("Version", "0.1.0")
    if (version === undefined) return
    const scope = await choose("Scope", [
      { title: "Local", value: "local", description: "Explicit projects only" },
      { title: "Global", value: "global", description: "All projects" },
    ])
    if (!scope) return
    await run({ action: "install", id, displayName, description, version, scope, source: { type: "local-image", imageId } })
  }

  async function configure(server: InstalledServer, unfinishedOnly = false) {
    const candidates = server.scope === "local"
      ? unfinishedOnly ? projectsNeedingSetup() : server.allowedProjects
      : []
    if (server.scope === "local" && !candidates.length) { setNotice("Assign a project before configuring this local server"); return }
    const selected = server.scope === "global" ? "__global" : candidates.length === 1 ? candidates[0]!.projectRoot : await choose("Complete project setup", [
      { title: `Configure all ${candidates.length} projects`, value: "__all", description: "Use the same network, mounts and tools in each project" },
      ...candidates.map((project) => ({ title: project.projectRoot, value: project.projectRoot, description: statusLabel(inventory().projectStatuses[server.id]?.[project.projectKey]?.status) })),
    ])
    if (!selected) return
    const roots = selected === "__global" ? [undefined] : selected === "__all" ? candidates.map((project) => project.projectRoot) : [selected]
    const current = await ManagedMcpApi.inspect(props.api, server.id, roots[0])
    const existing = current.config ?? (server.scope === "local" && server.allowedProjects.length
      ? (await ManagedMcpApi.inspect(props.api, server.id, server.allowedProjects.find((project) =>
        inventory().projectStatuses[server.id]?.[project.projectKey]?.status === "ready")?.projectRoot ?? server.allowedProjects[0]!.projectRoot)).config
      : undefined)
    const draft = await editSetup(roots, existing)
    if (!draft) return
    if (roots.length > 1 && draft.mounts.some((mount) => !mount.readonly)) {
      const confirmation = await choose(`Share writable mounts across ${roots.length} projects?`, [
        { title: "Apply shared setup", value: "apply", description: draft.mounts.filter((mount) => !mount.readonly).map((mount) => `${mount.source} → ${mount.target}`).join("; ") },
        { title: "Cancel", value: "cancel" },
      ])
      if (confirmation !== "apply") return
    }
    setPending(true)
    let completed = 0
    try {
      for (const root of roots) {
        const profile = root === roots[0] ? current.config : (await ManagedMcpApi.inspect(props.api, server.id, root)).config
        await adminCommand({ action: "save-config", id: server.id, projectRoot: root, ...draft, revision: profile?.revision ?? 0 })
        completed++
      }
      await refresh()
      await loadDetail(inventory().servers.find((item) => item.id === server.id))
      setNotice(`Setup saved for ${roots.length} project${roots.length === 1 ? "" : "s"}`)
    } catch (cause) {
      await refresh()
      setNotice(`${completed}/${roots.length} project setups saved · ${cause instanceof Error ? cause.message : String(cause)}`)
    } finally { setPending(false) }
  }

  async function changeScope(server: InstalledServer) {
    await transition(server, "scope")
  }

  function pickProjects(items: ProjectItem[], initial: string[], options: { sourceConfig?: ServerConfig; sourceProjectRoot?: string; currentProjectKey?: string; activated?: boolean; applyOnDone?: "scope" | "projects" } = {}): Promise<string[] | undefined> {
    return new Promise((done) => {
      props.api.ui.dialog.replace(() => <ProjectPicker api={props.api} items={items} initial={initial} {...options} onDone={(keys) => {
        done(keys); props.api.ui.dialog.clear()
      }} />, () => done(undefined))
    })
  }

  async function transition(server: InstalledServer, kind: "scope" | "projects") {
    const credential = await token()
    if (!credential) return
    const targetScope = kind === "projects" ? "local" : server.scope === "local" ? "global" : "local"
    let projectKeys: string[] = []
    let currentProjectKey: string | undefined
    if (targetScope === "local") {
      const projects = await ManagedMcpApi.projects(props.api)
      if (!projects.items.length) { setNotice("No registered projects. Open /projects to register one."); return }
      const directGlobalToLocal = kind === "scope" && server.scope === "global"
      currentProjectKey = projects.items.find((item) => item.summary?.projectRoot === inventory().currentProjectRoot)?.summary?.projectKey
      const allowedKeys = server.allowedProjects.map((item) => item.projectKey)
      const initial = kind === "projects" ? [...new Set([...allowedKeys, ...(detailState() === "unassigned" && currentProjectKey ? [currentProjectKey] : [])])] : []
      const sourceProject = server.scope === "local" ? server.allowedProjects[0] : undefined
      const sourceConfig = directGlobalToLocal
        ? (await ManagedMcpApi.inspect(props.api, server.id)).config
        : sourceProject ? (await ManagedMcpApi.inspect(props.api, server.id, sourceProject.projectRoot)).config : undefined
      const selected = await pickProjects(projects.items, initial, {
        sourceConfig, sourceProjectRoot: sourceProject?.projectRoot, currentProjectKey,
        activated: server.activated, applyOnDone: directGlobalToLocal ? "scope" : kind === "projects" ? "projects" : undefined,
      })
      if (!selected) return
      projectKeys = selected
    }
    if (kind === "projects" && server.scope === "local" &&
      projectKeys.length === server.allowedProjects.length && projectKeys.every((key) => server.allowedProjects.some((project) => project.projectKey === key))) {
      setNotice("No changes: these projects already have access. Select a different project or change the checkboxes to update access.")
      return
    }
    const removeAllLocalAccess = kind === "projects" && projectKeys.length === 0
    let choices: TransitionChoices = { id: server.id, targetScope, expectedServerRevision: server.revision,
      projectKeys, activateWhenReady: removeAllLocalAccess ? false : server.activated,
      ...(removeAllLocalAccess ? { saveDisabledDraft: true } : {}) }
    let preview = await ManagedMcpApi.preview(props.api, kind, choices, credential)
    if (preview.sourceProfiles.filter((item) => item.config).length > 1 && targetScope === "global") {
      const source = await choose("Source profile for Global", preview.sourceProfiles.filter((item) => item.config).map((item) => ({
        title: item.projectKey, value: item.projectKey, description: item.config ? `${item.config.network} · ${item.config.allowedTools.length} tools · ${item.config.mounts.length} mounts` : "",
      })))
      if (!source) return
      choices = { ...choices, sourceProjectKey: source }
      preview = await ManagedMcpApi.preview(props.api, kind, choices, credential)
    }
    const targets = targetScope === "global" ? ["global"] : projectKeys.filter((key) =>
      !server.allowedProjects.some((project) => project.projectKey === key) || server.scope === "global")
    const source = preview.sourceProfiles.find((item) => item.projectKey === (choices.sourceProjectKey ?? "global"))?.config
      ?? preview.sourceProfiles.find((item) => item.config)?.config
    const mountDecisions: Record<string, "reuse" | "omit"> = {}
    if (targetScope === "global" && source?.mounts.length) mountDecisions.global = "reuse"
    if (kind === "projects" && server.scope === "local" && source?.mounts.length) {
      for (const key of targets) if (!server.allowedProjects.some((project) => project.projectKey === key)) mountDecisions[key] = "reuse"
    }
    if (targetScope === "local" && server.scope === "global" && source?.mounts.length) {
      for (const key of targets) mountDecisions[key] = "reuse"
    }
    for (const key of targetScope === "global" || (targetScope === "local" && server.scope === "global") || kind === "projects" ? [] : targets) {
      if (!source?.mounts.length) break
      const decision = await choose(`Mounts for ${key}`, [
        { title: "Reuse mounted paths", value: "reuse", description: source.mounts.map((mount) => `${mount.source} → ${mount.target} (${mount.readonly ? "ro" : "rw"})`).join("; ") },
        { title: "Omit mounts", value: "omit", description: "Destination may need later configuration" },
      ])
      if (!decision) return
      mountDecisions[key] = decision
    }
    choices = { ...choices, mountDecisions }
    preview = await ManagedMcpApi.preview(props.api, kind, choices, credential)
    if (preview.blockers.length) {
      const draft = await choose("Incomplete transition", [
        { title: "Save deactivated draft", value: "draft", description: preview.blockers.join("; ") },
        { title: "Cancel", value: "cancel" },
      ])
      if (draft !== "draft") return
      choices = { ...choices, activateWhenReady: false, saveDisabledDraft: true }
      preview = await ManagedMcpApi.preview(props.api, kind, choices, credential)
    }
    if (preview.blockers.length) { setNotice(preview.blockers.join("; ")); return }
    await reviewAndApply(kind, preview, credential)
  }

  async function confirmGlobalTransition(preview: TransitionPreview): Promise<boolean> {
    const id = preview.proposal.id
    const from = preview.before.scope === "global" ? "all projects" : preview.before.projects.map((item) => item.projectRoot).join(", ") || "no projects"
    return new Promise((done) => props.api.ui.dialog.replace(() => (
      <props.api.ui.DialogPrompt
        title={`Grant ${id} access to every project?`}
        placeholder={`Type ${id} to confirm`}
        description={() => <box flexDirection="column" gap={1}>
          <text>Reach: {from} → all projects</text>
          <text>Activation: {preview.after.activated ? "on when all checks pass" : "off"}</text>
          <For each={preview.destinationProfiles}>{(item) => <text>
            Global profile: network {item.config?.network ?? "not set"}; {item.config?.allowedTools.length ?? 0} tools ({item.config?.allowedTools.slice(0, 6).join(", ") ?? "none"}{(item.config?.allowedTools.length ?? 0) > 6 ? ", …" : ""})
          </text>}</For>
          <For each={preview.destinationProfiles.flatMap((item) => item.config?.mounts ?? [])}>{(mount) => <text>
            Shared mount: {mount.source} → {mount.target} ({mount.readonly ? "read-only" : "read/write"})
          </text>}</For>
          <For each={preview.warnings}>{(warning) => <text fg={props.api.theme.current.warning}>{warning}</text>}</For>
          <text>Typing the server ID confirms this server and its listed mounts can be used from every project.</text>
        </box>}
        onConfirm={(value) => { done(value.trim() === id); props.api.ui.dialog.clear() }}
        onCancel={() => { done(false); props.api.ui.dialog.clear() }}
      />
    ), () => done(false)))
  }

  async function reviewAndApply(kind: "scope" | "projects", preview: TransitionPreview, credential: string) {
    const before = preview.before.scope === "global" ? "all projects" : preview.before.projects.map((item) => item.projectRoot).join(", ") || "none"
    const after = preview.after.scope === "global" ? "all projects" : preview.after.projects.map((item) => item.projectRoot).join(", ") || "none"
    const expandsToGlobal = preview.before.scope === "local" && preview.after.scope === "global"
    let confirmationId: string | undefined
    if (expandsToGlobal) {
      if (!await confirmGlobalTransition(preview)) return
      confirmationId = preview.proposal.id
    } else if (kind === "projects" || (preview.before.scope === "global" && preview.after.scope === "local")) {
      // The project picker showed the resulting reach and configuration; applying
      // its selection completes that explicit review.
    } else {
      const review = await choose("Review MCP reach and configuration", [
        { title: "Apply transition", value: "apply", description: `${before} → ${after} · activation ${preview.after.activated ? "on" : "off"} · ${preview.destinationProfiles.map((item) => `${item.projectKey}: ${item.config?.network ?? "no profile"}, ${item.config?.allowedTools.length ?? 0} tools, ${item.config?.mounts.length ?? 0} mounts, ${item.availability}`).join("; ")} · ${preview.warnings.join("; ")}` },
        { title: "Cancel", value: "cancel", description: preview.differences.map((item) => `${item.projectKey}: ${[item.network && "network", item.tools && "tools", item.mounts && "mounts"].filter(Boolean).join(", ")}`).join("; ") || "No changes made" },
      ])
      if (review !== "apply") return
    }
    setPending(true)
    try {
      const result = await ManagedMcpApi.apply(props.api, kind, { proposal: preview.proposal, previewToken: preview.previewToken,
        idempotencyKey: crypto.randomUUID(), confirmationId }, credential)
      await refresh()
      await loadDetail(result.server)
      setNotice(`Transition complete · recovery: ${result.backup}`)
    } catch (cause) {
      await refresh()
      setNotice(cause instanceof Error && /\(409\)/.test(cause.message)
        ? "MCP settings changed while you reviewed them. No transition was applied; refresh the server and try again."
        : cause instanceof Error ? cause.message : String(cause))
    } finally { setPending(false) }
  }

  async function changeImage(server: InstalledServer) {
    const imageId = await ask("Full new local image ID", server.source.type === "local-image" ? server.source.imageId : "sha256:")
    if (!imageId) return
    await run({ action: "image", id: server.id, source: { type: "local-image", imageId }, revision: server.revision })
  }

  async function changeMetadata(server: InstalledServer) {
    const displayName = await ask("Display name", server.displayName)
    if (displayName === undefined) return
    const description = await ask("Description", server.description)
    if (description === undefined) return
    const version = await ask("Version", server.version)
    if (version === undefined) return
    await run({ action: "metadata", id: server.id, displayName, description, version, revision: server.revision })
  }

  async function deleteServer(server: InstalledServer) {
    const confirmation = await ask(`Delete ${server.id} from Positronic? Type its ID`, "")
    if (confirmation !== server.id) return
    await run({ action: "delete", id: server.id, revision: server.revision, confirmation })
  }

  async function forgetRetained(server: InstalledServer) {
    const roots = inventory().retainedProjects[server.id] ?? []
    if (!roots.length) { setNotice("No saved setups for unassigned projects"); return }
    const projectRoot = roots.length === 1 ? roots[0] : await choose("Saved project setup", roots.map((root) => ({ title: root, value: root })))
    if (!projectRoot) return
    const confirmation = await choose(`Delete saved setup for ${projectRoot}?`, [
      { title: "Delete saved setup", value: "delete", description: "The project currently has no access. Reassigning it later will require new setup." },
      { title: "Cancel", value: "cancel" },
    ])
    if (confirmation !== "delete") return
    await run({ action: "forget-config", id: server.id, projectRoot, revision: server.revision })
  }

  async function discoverTools(server: InstalledServer, pendingOnly = false) {
    const candidates = pendingOnly ? server.allowedProjects.filter((project) =>
      inventory().projectStatuses[server.id]?.[project.projectKey]?.status === "pending-tools") : server.allowedProjects
    if (server.scope === "local" && !candidates.length) { setNotice("Assign a project before discovering tools"); return }
    const projectRoot = server.scope === "local"
      ? candidates.length === 1 ? candidates[0]!.projectRoot : await choose("Project for tool discovery", candidates.map((project) => ({ title: project.projectRoot, value: project.projectRoot })))
      : undefined
    if (server.scope === "local" && !projectRoot) return
    const current = await ManagedMcpApi.inspect(props.api, server.id, projectRoot)
    if (!current.config) { setNotice("Save network and mounts before discovering tools"); return }
    const result = await adminCommand({ action: "discover", id: server.id, projectRoot })
    if (!("tools" in result)) return
    const chosen = await ask("Allowed tools from discovery (comma-separated)", result.tools.join(", "))
    if (chosen === undefined) return
    await run({
      action: "save-config", id: server.id, projectRoot,
      network: current.config.network, mounts: current.config.mounts,
      allowedTools: chosen.split(",").map((tool) => tool.trim()).filter(Boolean),
      revision: current.config.revision,
    })
  }

  async function actions() {
    if (pending()) return
    const server = selected()
    const serverOptions = server ? [
      ...(nextAction() ? [{ title: nextAction(), value: "resolve" }] : []),
      { title: isActive(server) ? "Deactivate" : "Activate", value: "activate" },
      { title: "Configure network, mounts and tools", value: "configure" },
      { title: "Discover and allow tools", value: "discover" },
      { title: server.scope === "global" ? "Switch to Local" : "Switch to Global", value: "scope" },
      { title: "Update image ID", value: "image" },
      { title: "Edit name, description and version", value: "metadata" },
      ...(server.scope === "local" ? [{ title: "Manage allowed projects", value: "projects" }] : []),
      ...(inventory().retainedProjects[server.id]?.length ? [{ title: "Delete a saved project setup", value: "forget" }] : []),
      { title: "Delete server", value: "delete" },
    ] : []
    const options = [
      { title: "Install local image", value: "install" },
      { title: "Restore deleted server from backup", value: "restore" },
      { title: "Restore previous scope from snapshot", value: "recover" },
      ...serverOptions,
    ]
    const action = await choose("MCP actions", options)
    if (!action) return
    try {
      if (action === "install") return await install()
      if (action === "restore") {
        const backup = await ask("Private MCP backup directory", "")
        if (backup) await run({ action: "restore", backup })
        return
      }
      if (action === "recover") {
        if (!server) return
        const backup = await ask("Scope transition snapshot directory", "")
        if (!backup) return
        const confirmation = await ask(`Type ${server.id} to restore its previous scope`)
        if (confirmation === server.id) await run({ action: "recover-transition", id: server.id, backup, revision: server.revision, confirmation })
        return
      }
      if (!server) return
      if (action === "resolve") {
        if (detailState() === "error" && inventory().statuses[server.id]?.reason?.includes("recovery")) {
          const backup = await ask("Scope transition snapshot directory", "")
          if (!backup) return
          const confirmation = await ask(`Type ${server.id} to restore its previous scope`)
          if (confirmation === server.id) await run({ action: "recover-transition", id: server.id, backup, revision: server.revision, confirmation })
          return
        }
        if (server.scope === "local" && projectsNeedingSetup().length) return await configure(server, true)
        if (server.scope === "local" && !server.allowedProjects.length) return await transition(server, "projects")
        if (server.scope === "local" && selectedProjectStatuses().some((project) => project.status === "image-missing")) return await changeImage(server)
        if (server.scope === "local" && selectedProjectStatuses().some((project) => project.status === "error")) return await configure(server)
        if (server.scope === "local" && selectedProjectStatuses().some((project) => project.status === "pending-tools")) return await discoverTools(server, true)
        if (server.scope === "global" && !detail()?.config) return await configure(server)
        if (!server.activated) return await run({ action: "activate", id: server.id, activated: true, revision: server.revision })
        if (detailState() === "unassigned" && !inventory().currentProjectRoot) return props.api.route.navigate("projects", { returnRoute: props.api.route.current })
        if (detailState() === "unassigned") return await transition(server, "projects")
        if (detailState() === "pending-tools") return await discoverTools(server)
        if (detailState() === "image-missing") return await changeImage(server)
        return await configure(server)
      }
      if (action === "activate") return await run({ action: "activate", id: server.id, activated: !isActive(server), revision: server.revision })
      if (action === "configure") return await configure(server)
      if (action === "discover") return await discoverTools(server)
      if (action === "scope") return await changeScope(server)
      if (action === "image") return await changeImage(server)
      if (action === "metadata") return await changeMetadata(server)
      if (action === "delete") return await deleteServer(server)
      if (action === "projects") return await transition(server, "projects")
      if (action === "forget") return await forgetRetained(server)
    } catch (cause) { setNotice(cause instanceof Error ? cause.message : String(cause)) }
  }

  useBindings(() => ({
    // The MCP view is mounted inside the base-mode route (no `useXxxModalStack`
    // push), so anchoring the bindings to `OPENCODE_BASE_MODE` keeps them
    // inactive whenever a modal dialog (e.g. the project picker or any
    // DialogPrompt) takes over. The explicit `priority: 1` is still required
    // to outrank the global `OPENCODE_BASE_MODE` bindings that share the same
    // mode and would otherwise race for `up`/`down`.
    mode: OPENCODE_BASE_MODE,
    priority: 1,
    commands: [
      ...sections.map((item) => ({ name: `positronic.mcp.${item}`, title: item, category: "Positronic MCP", run: () => switchSection(item) })),
      { name: "positronic.mcp.previous", title: "Previous server", category: "Positronic MCP", run: () => setSelectedIndex(Math.max(0, selectedIndex() - 1)) },
      { name: "positronic.mcp.next", title: "Next server", category: "Positronic MCP", run: () => setSelectedIndex(Math.min(rows().length - 1, selectedIndex() + 1)) },
      { name: "positronic.mcp.detail.up", title: "Scroll details up", category: "Positronic MCP", run: () => detailScroll?.scrollBy(-Math.max(1, detailScroll.viewport.height - 2)) },
      { name: "positronic.mcp.detail.down", title: "Scroll details down", category: "Positronic MCP", run: () => detailScroll?.scrollBy(Math.max(1, detailScroll.viewport.height - 2)) },
      { name: "positronic.mcp.actions", title: "MCP actions", category: "Positronic MCP", run: () => void actions() },
      { name: "positronic.mcp.refresh", title: "Refresh MCP", category: "Positronic MCP", run: () => void refresh() },
      { name: "positronic.mcp.close", title: "Close MCP", category: "Positronic MCP", run: () => navigateToReturnRoute(props.api) },
    ],
    bindings: [
      ...sections.map((item, index) => ({ key: String(index + 1), cmd: `positronic.mcp.${item}`, desc: item })),
      { key: "up", cmd: "positronic.mcp.previous", desc: "Previous server" },
      { key: "down", cmd: "positronic.mcp.next", desc: "Next server" },
      { key: "pageup", cmd: "positronic.mcp.detail.up", desc: "Scroll details up" },
      { key: "pagedown", cmd: "positronic.mcp.detail.down", desc: "Scroll details down" },
      { key: "a", cmd: "positronic.mcp.actions", desc: "Actions" },
      { key: "r", cmd: "positronic.mcp.refresh", desc: "Refresh" },
      { key: "q", cmd: "positronic.mcp.close", desc: "Close" },
    ],
  }))

  // The MCP layout fetches the server inventory on mount only. Using
  // `createEffect` would track `selected()` (which `refresh()` reads
  // synchronously before its first await), so every navigation would
  // re-trigger a full `installed` round-trip. On a backend that returns a
  // freshly allocated object on each call, that loop re-rendered the
  // server list and made `up`/`down` look like it kept cycling between
  // servers without any further input.
  onMount(() => { void refresh() })
  createEffect(() => { void loadDetail(selected()) })
  createEffect(() => {
    section()
    const id = selected()?.id
    if (id) requestAnimationFrame(() => serverList?.scrollChildIntoView(`mcp-server-${id}`))
  })
  createEffect(() => {
    detail()
    requestAnimationFrame(() => detailScroll?.scrollTo(0))
  })

  return (
    <Frame api={props.api} title={`MCP › ${section()}`} hint={notice() || `${rows().length} installed · ${pending() ? "loading" : "ready"}`} keymap="1-5 sections · ↑↓ select · PgUp/PgDn details · a actions · r refresh · q close">
      <box flexDirection="row" gap={1} border={["bottom"]} borderColor={props.api.theme.current.borderSubtle ?? props.api.theme.current.textMuted}>
        <For each={sections}>{(item, index) => <box onMouseUp={() => switchSection(item)} paddingRight={1}><text fg={section() === item ? props.api.theme.current.primary : props.api.theme.current.textMuted}>{`${index() + 1} ${item.toUpperCase()}`}</text></box>}</For>
      </box>
      <Show when={section() === "discover"}>
        <box flexDirection="column" padding={1}><text attributes={TextAttributes.BOLD}>Repository discovery</text><text>Available in a future release. Install local images from Installed.</text></box>
      </Show>
      <Show when={section() !== "discover"}>
        <box flexDirection="row" flexGrow={1} minHeight={0}>
          <box width="30%" flexShrink={0} minWidth={0} border={["right"]} borderColor={props.api.theme.current.borderSubtle ?? props.api.theme.current.textMuted} flexDirection="column">
            <Show when={section() === "overview"}><text>{inventory().servers.length} installed · {inventory().servers.filter(isActive).length} on</text></Show>
            <Show when={rows().length === 0}><text fg={props.api.theme.current.textMuted}>No servers. Press a to install a local image.</text></Show>
            <scrollbox ref={(element: ScrollBoxRenderable) => (serverList = element)} flexGrow={1} minHeight={0} verticalScrollbarOptions={{ visible: false }}>
              <For each={rows()}>{(server, index) => <box id={`mcp-server-${server.id}`} onMouseUp={() => setSelectedIndex(index())} paddingLeft={1} paddingBottom={1} backgroundColor={selected()?.id === server.id ? props.api.theme.current.backgroundElement : undefined} flexDirection="column"><text fg={selected()?.id === server.id ? props.api.theme.current.primary : props.api.theme.current.text}>{selected()?.id === server.id ? "▸ " : "  "}{server.displayName}</text><text fg={props.api.theme.current.textMuted}>{server.id} · {server.scope} · {server.scope === "local" ? `${Object.values(inventory().projectStatuses[server.id] ?? {}).filter((item) => item.status === "ready").length}/${server.allowedProjects.length} set up` : statusLabel(inventory().statuses[server.id]?.status)}</text></box>}</For>
            </scrollbox>
          </box>
          <scrollbox ref={(element: ScrollBoxRenderable) => (detailScroll = element)} flexGrow={1} minWidth={0} minHeight={0} paddingLeft={2} paddingRight={1} paddingTop={1} verticalScrollbarOptions={{ visible: false }}>
            <Show when={detail()} fallback={<text>Select a server or press a to install.</text>}>
              <box flexDirection="column" padding={1} marginBottom={1} border={["left"]} borderColor={props.api.theme.current.primary} backgroundColor={props.api.theme.current.backgroundElement}>
                <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>{detail()?.server.displayName}</text>
                <text wrapMode="word">{detail()?.server.description}</text>
                <text fg={props.api.theme.current.textMuted}>{detail()?.server.id}  ·  version {detail()?.server.version}</text>
              </box>

              <box flexDirection="column" padding={1} marginBottom={1} border={["left"]} borderColor={detailStateColor()} backgroundColor={props.api.theme.current.backgroundElement}>
                <text fg={props.api.theme.current.textMuted}>SCOPE &amp; STATE</text>
                <text attributes={TextAttributes.BOLD} fg={detailStateColor()}>Scope: {detail()?.server.scope}</text>
                <text>Activation: {detail()?.server.activated ? "on" : "off"}{detail()?.server.activated && detail()?.server.scope === "local" && readyProjects() < selectedProjectStatuses().length ? " · waiting for project setup" : ""}</text>
                <Show when={detail()?.server.scope === "local"}><text>Project setups complete: {readyProjects()} of {selectedProjectStatuses().length}</text></Show>
                <text wrapMode="word">Current session: {inventory().currentDirectory || "checking"}</text>
                <text>Access here: {statusLabel(detailState())}{detailState() === "unassigned" && inventory().currentProjectRoot ? ` · ${inventory().currentProjectRoot} is not assigned` : ""}</text>
                <Show when={nextAction()}><text fg={props.api.theme.current.warning ?? props.api.theme.current.primary}>Next: {nextAction()}</text></Show>
                <Show when={inventory().statuses[detail()?.server.id ?? ""]?.reason}><text fg={props.api.theme.current.error}>{inventory().statuses[detail()?.server.id ?? ""]?.reason}</text></Show>
              </box>

              <box flexDirection="column" padding={1} marginBottom={1} border={["left"]} borderColor={props.api.theme.current.borderSubtle ?? props.api.theme.current.textMuted} backgroundColor={props.api.theme.current.backgroundPanel}>
                <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>CONFIGURATION</text>
                <text fg={props.api.theme.current.textMuted}>NETWORK</text>
                <text>{detail()?.config?.network ?? "Not configured"}</text>
                <text fg={props.api.theme.current.textMuted}>IMAGE</text>
                <text wrapMode="char">{imageLabel(detail()?.server)}</text>
              </box>

              <box flexDirection="column" padding={1} marginBottom={1} border={["left"]} borderColor={props.api.theme.current.borderSubtle ?? props.api.theme.current.textMuted} backgroundColor={props.api.theme.current.backgroundPanel}>
                <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>TOOLS  ·  {detail()?.config?.allowedTools.length ?? 0}</text>
                <Show when={detail()?.config?.allowedTools.length} fallback={<text fg={props.api.theme.current.textMuted}>No tools allowed</text>}>
                  <For each={detail()?.config?.allowedTools ?? []}>{(tool) => <text wrapMode="char">• {tool}</text>}</For>
                </Show>
              </box>

              <box flexDirection="column" padding={1} marginBottom={1} border={["left"]} borderColor={props.api.theme.current.borderSubtle ?? props.api.theme.current.textMuted} backgroundColor={props.api.theme.current.backgroundPanel}>
                <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>MOUNTS  ·  {detail()?.config?.mounts.length ?? 0}</text>
                <Show when={detail()?.config?.mounts.length} fallback={<text fg={props.api.theme.current.textMuted}>No mounts</text>}>
                  <For each={detail()?.config?.mounts ?? []}>{(mount) => <box flexDirection="column" paddingTop={1}><text wrapMode="char">{mount.source}</text><text wrapMode="char" fg={props.api.theme.current.textMuted}>→ {mount.target}  ·  {mount.readonly ? "read only" : "read/write"}</text></box>}</For>
                </Show>
              </box>

              <Show when={detail()?.server.scope === "local"}>
                <box flexDirection="column" padding={1} marginBottom={1} border={["left"]} borderColor={props.api.theme.current.borderSubtle ?? props.api.theme.current.textMuted} backgroundColor={props.api.theme.current.backgroundPanel}>
                  <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>PROJECTS  ·  {detail()?.server.allowedProjects.length ?? 0}</text>
                  <Show when={detail()?.server.allowedProjects.length} fallback={<text fg={props.api.theme.current.textMuted}>No projects assigned</text>}>
                    <For each={selectedProjectStatuses()}>{(project) => <text wrapMode="word">• {project.projectRoot} · {project.status === "ready" && !detail()?.server.activated ? "Setup complete" : statusLabel(project.status)}{project.projectRoot === inventory().currentProjectRoot ? " · current project" : ""}</text>}</For>
                  </Show>
                  <Show when={inventory().retainedProjects[detail()?.server.id ?? ""]?.length}><text fg={props.api.theme.current.textMuted}>Saved setups without access: {inventory().retainedProjects[detail()?.server.id ?? ""]?.length}</text></Show>
                </box>
              </Show>
              <text fg={props.api.theme.current.textMuted}>Press a to configure, activate, assign projects or delete.</text>
            </Show>
          </scrollbox>
        </box>
      </Show>
    </Frame>
  )
}
