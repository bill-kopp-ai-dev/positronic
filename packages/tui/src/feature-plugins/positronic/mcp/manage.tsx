/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { TextAttributes, type ScrollBoxRenderable } from "@opentui/core"
import { useKeyboard } from "@opentui/solid"
import { createEffect, createMemo, createSignal, For, onMount, Show } from "solid-js"
import { OPENCODE_BASE_MODE, useBindings } from "../../../keymap"
import { Frame, navigateToReturnRoute } from "../projects/frame"
import { DialogSelect } from "../../../ui/dialog-select"
import { ManagedMcpApi, type Command, type InstalledServer, type ServerConfig, type ProjectItem, type TransitionChoices, type TransitionPreview } from "./managed-api"

function ProjectPicker(props: {
  api: TuiPluginApi
  items: ProjectItem[]
  initial: string[]
  sourceConfig?: ServerConfig
  activated?: boolean
  applyOnDone?: boolean
  onDone: (keys: string[]) => void
}) {
  const [selected, setSelected] = createSignal(new Set(props.initial))
  const [focused, setFocused] = createSignal("__done")
  const [filter, setFilter] = createSignal("")
  const options = createMemo(() => [
    { title: props.applyOnDone ? `Apply to ${selected().size} selected projects` : `Done · ${selected().size} selected`, value: "__done",
      description: props.applyOnDone ? "Selecting this applies the Local scope" : "Review this project selection",
      disabled: props.applyOnDone && selected().size === 0 },
    { title: "Select all registered projects", value: "__all", description: "Broad local access" },
    { title: "Clear selection", value: "__clear" },
    ...props.items.map((item) => ({
      title: `${item.summary ? selected().has(item.summary.projectKey) ? "☑" : "☐" : "×"} ${item.summary?.displayName ?? item.projectRoot}`,
      value: item.summary?.projectKey ?? `__invalid:${item.projectRoot}`,
      description: item.summary ? item.summary.projectRoot : item.issue ?? "Registration unavailable",
      disabled: !item.summary,
    })),
  ])
  function select(value: string) {
    if (value === "__done") {
      if (props.applyOnDone && selected().size === 0) return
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
    title={props.applyOnDone ? `Global → Local · ${selected().size} selected` : `Allowed projects · ${selected().size} selected`}
    options={options()}
    preserveSelection
    footer={props.applyOnDone ? <box flexDirection="column">
      <text>These projects will receive the global profile; activation stays {props.activated ? "on when checks pass" : "off"}.</text>
      <text>Network: {props.sourceConfig?.network ?? "not configured"} · {props.sourceConfig?.allowedTools.length ?? 0} tools</text>
      <For each={(props.sourceConfig?.mounts ?? []).slice(0, 2)}>{(mount) => <text>
        Reuse mount in selected projects: {mount.source} → {mount.target} ({mount.readonly ? "read-only" : "read/write"})
      </text>}</For>
      <Show when={(props.sourceConfig?.mounts.length ?? 0) > 2}>
        <text>And {props.sourceConfig!.mounts.length - 2} more mounts.</text>
      </Show>
      <text>Choose the projects, then select Apply to commit this scope change.</text>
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

export function McpManagedLayout(props: { api: TuiPluginApi }) {
  let serverList: ScrollBoxRenderable | undefined
  let detailScroll: ScrollBoxRenderable | undefined
  const params: Record<string, unknown> | undefined = "params" in props.api.route.current ? props.api.route.current.params : undefined
  const initial = sections.find((item) => item === params?.section) ?? "overview"
  const [section, setSection] = createSignal<Section>(initial)
  const [inventory, setInventory] = createSignal<{ servers: InstalledServer[]; statuses: Record<string, { status: string; reason?: string }>; projectStatuses: Record<string, Record<string, { status: string; reason?: string }>> }>({ servers: [], statuses: {}, projectStatuses: {} })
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
  const detailStateColor = createMemo(() =>
    detailState() === "ready"
      ? (props.api.theme.current.success ?? props.api.theme.current.primary)
      : (props.api.theme.current.warning ?? props.api.theme.current.primary),
  )
  const nextAction = createMemo(() => {
    const status = detailState()
    if (status === "pending-configuration") return detail()?.server.scope === "global" ? "Complete global setup" : "Configure selected project"
    if (status === "unassigned") return "Choose local projects"
    if (status === "pending-tools") return "Review pending tools"
    if (status === "error" && inventory().statuses[detail()?.server.id ?? ""]?.reason?.includes("recovery")) return "Restore previous scope"
    if (status === "image-missing" || status === "error") return "Fix validation error"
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
      setInventory(next)
      const index = rows().findIndex((item) => item.id === selectedId)
      setSelectedIndex(index >= 0 ? index : Math.min(selectedIndex(), Math.max(0, rows().length - 1)))
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : String(cause))
    } finally { setPending(false) }
  }

  async function loadDetail(server = selected(), projectRoot?: string) {
    if (!server) { setDetail(undefined); return }
    try {
      const root = projectRoot ?? (server.scope === "local" ? server.allowedProjects[0]?.projectRoot : undefined)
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

  async function configure(server: InstalledServer) {
    let projectRoot: string | undefined
    if (server.scope === "local") {
      if (!server.allowedProjects.length) { setNotice("Assign a project before configuring this local server"); return }
      projectRoot = await choose("Project configuration", server.allowedProjects.map((project) => ({ title: project.projectRoot, value: project.projectRoot, description: project.projectKey })))
      if (!projectRoot) return
    }
    const current = await ManagedMcpApi.inspect(props.api, server.id, projectRoot)
    const network = await choose("Container network", ["none", "bridge", "host"].map((value) => ({ title: value, value, description: value === current.config?.network ? "current" : undefined })))
    if (network !== "none" && network !== "bridge" && network !== "host") return
    const mounts = await ask("Mounts: source|target|ro; separate with ;", current.config?.mounts.map((mount) => `${mount.source}|${mount.target}|${mount.readonly ? "ro" : "rw"}`).join("; ") ?? "")
    if (mounts === undefined) return
    const parsed = mounts ? mounts.split(";").map((line) => {
      const [source, target, mode] = line.trim().split("|").map((part) => part.trim())
      if (!source?.startsWith("/") || !target?.startsWith("/") || !["ro", "rw"].includes(mode ?? "")) throw new Error("Mount format: /source|/target|ro or rw")
      return { source, target, readonly: mode === "ro" }
    }) : []
    const tools = await ask("Allowed tools (comma-separated names)", current.config?.allowedTools.join(", ") ?? "")
    if (tools === undefined) return
    await run({ action: "save-config", id: server.id, projectRoot, network, mounts: parsed, allowedTools: tools.split(",").map((tool) => tool.trim()).filter(Boolean), revision: current.config?.revision ?? 0 })
  }

  async function changeScope(server: InstalledServer) {
    await transition(server, "scope")
  }

  function pickProjects(items: ProjectItem[], initial: string[], options: { sourceConfig?: ServerConfig; activated?: boolean; applyOnDone?: boolean } = {}): Promise<string[] | undefined> {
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
    if (targetScope === "local") {
      const projects = await ManagedMcpApi.projects(props.api)
      if (!projects.items.length) { setNotice("No registered projects. Open /projects to register one."); return }
      const directGlobalToLocal = kind === "scope" && server.scope === "global"
      const sourceConfig = directGlobalToLocal ? (await ManagedMcpApi.inspect(props.api, server.id)).config : undefined
      const selected = await pickProjects(projects.items, kind === "projects" ? server.allowedProjects.map((item) => item.projectKey) : [], {
        sourceConfig, activated: server.activated, applyOnDone: directGlobalToLocal,
      })
      if (!selected) return
      projectKeys = selected
    }
    let choices: TransitionChoices = { id: server.id, targetScope, expectedServerRevision: server.revision,
      projectKeys, activateWhenReady: server.activated }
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
    if (targetScope === "local" && server.scope === "global" && source?.mounts.length) {
      for (const key of targets) mountDecisions[key] = "reuse"
    }
    for (const key of targetScope === "global" || (targetScope === "local" && server.scope === "global") ? [] : targets) {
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
    } else if (kind === "scope" && preview.before.scope === "global" && preview.after.scope === "local") {
      // The project picker already showed the resulting reach and configuration;
      // applying its selection completes that explicit review.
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

  async function discoverTools(server: InstalledServer) {
    const projectRoot = server.scope === "local"
      ? await choose("Project for tool discovery", server.allowedProjects.map((project) => ({ title: project.projectRoot, value: project.projectRoot })))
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
        if (detailState() === "unassigned") return await transition(server, "projects")
        if (detailState() === "pending-tools") return await discoverTools(server)
        if (detailState() === "error" && inventory().statuses[server.id]?.reason?.includes("recovery")) {
          const backup = await ask("Scope transition snapshot directory", "")
          if (!backup) return
          const confirmation = await ask(`Type ${server.id} to restore its previous scope`)
          if (confirmation === server.id) await run({ action: "recover-transition", id: server.id, backup, revision: server.revision, confirmation })
          return
        }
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
            <Show when={section() === "overview"}><text>{inventory().servers.length} installed · {inventory().servers.filter(isActive).length} activated</text></Show>
            <Show when={rows().length === 0}><text fg={props.api.theme.current.textMuted}>No servers. Press a to install a local image.</text></Show>
            <scrollbox ref={(element: ScrollBoxRenderable) => (serverList = element)} flexGrow={1} minHeight={0} verticalScrollbarOptions={{ visible: false }}>
              <For each={rows()}>{(server, index) => <box id={`mcp-server-${server.id}`} onMouseUp={() => setSelectedIndex(index())} paddingLeft={1} paddingBottom={1} backgroundColor={selected()?.id === server.id ? props.api.theme.current.backgroundElement : undefined} flexDirection="column"><text fg={selected()?.id === server.id ? props.api.theme.current.primary : props.api.theme.current.text}>{selected()?.id === server.id ? "▸ " : "  "}{server.displayName}</text><text fg={props.api.theme.current.textMuted}>{server.id} · {server.scope} · {inventory().statuses[server.id]?.status ?? (isActive(server) ? "activated" : "disabled")}</text></box>}</For>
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
                <text>Activation: {detail()?.server.activated ? "requested" : "off"}</text>
                <text>Availability: {detailState()}</text>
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
                    <For each={detail()?.server.allowedProjects ?? []}>{(project) => <text wrapMode="char">• {project.projectRoot} · {inventory().projectStatuses[detail()?.server.id ?? ""]?.[project.projectKey]?.status ?? "unknown"}</text>}</For>
                  </Show>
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
