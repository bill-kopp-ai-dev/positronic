/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { TextAttributes } from "@opentui/core"
import { createEffect, createMemo, createSignal, For, Show } from "solid-js"
import { useBindings } from "../../../keymap"
import { Frame, navigateToReturnRoute } from "../projects/frame"
import { ManagedMcpApi, type Command, type InstalledServer, type ServerConfig } from "./managed-api"

const sections = ["overview", "installed", "global", "local", "discover", "legacy"] as const
type Section = (typeof sections)[number]
const imageLabel = (server?: InstalledServer) => server?.source.type === "local-image" ? server.source.imageId : server?.source.reference ?? ""
const isActive = (server: InstalledServer) => server.legacy ? server.legacyEnabled !== false : server.activated

export function McpManagedLayout(props: { api: TuiPluginApi }) {
  const params: Record<string, unknown> | undefined = "params" in props.api.route.current ? props.api.route.current.params : undefined
  const initial = sections.find((item) => item === params?.section) ?? "overview"
  const [section, setSection] = createSignal<Section>(initial)
  const [inventory, setInventory] = createSignal<{ servers: InstalledServer[]; legacy: boolean; statuses: Record<string, { status: string; reason?: string }> }>({ servers: [], legacy: false, statuses: {} })
  const [selectedIndex, setSelectedIndex] = createSignal(0)
  const [detail, setDetail] = createSignal<{ server: InstalledServer; config?: ServerConfig }>()
  const [notice, setNotice] = createSignal(params?.section === "catalogs" || params?.section === "profiles"
    ? "Docker MCP catalogs and profiles are archived; use Installed to manage local images."
    : "")
  const [pending, setPending] = createSignal(false)
  const [operatorToken, setOperatorToken] = createSignal<string>()
  const [localTokenRejected, setLocalTokenRejected] = createSignal(false)
  const [legacy, setLegacy] = createSignal<{ manifests: { id: string; displayName: string }[] }>({ manifests: [] })
  const rows = createMemo(() => inventory().servers.filter((server) =>
    section() === "installed" || section() === "overview" ||
    (section() === "global" && server.scope === "global") ||
    (section() === "local" && server.scope === "local"),
  ))
  const selected = createMemo(() => rows()[Math.min(selectedIndex(), Math.max(0, rows().length - 1))])

  async function refresh() {
    setPending(true)
    try {
      const next = await ManagedMcpApi.installed(props.api)
      setInventory(next)
      if (selectedIndex() >= next.servers.length) setSelectedIndex(Math.max(0, next.servers.length - 1))
      if (next.legacy) {
        const response = await props.api.request("/experimental/positronic/mcp")
        if (response.ok) setLegacy(await response.json() as { manifests: { id: string; displayName: string }[] })
      }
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
          onConfirm={(text) => { props.api.ui.dialog.clear(); done(text.trim()) }}
          onCancel={() => { props.api.ui.dialog.clear(); done(undefined) }}
        />
      ))
    })
  }

  function choose<T extends string>(title: string, items: { title: string; value: T; description?: string }[]): Promise<T | undefined> {
    return new Promise((done) => {
      props.api.ui.dialog.replace(() => (
        <props.api.ui.DialogSelect
          title={title}
          options={items}
          onSelect={(item) => { props.api.ui.dialog.clear(); done(item.value) }}
        />
      ))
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
      else setNotice(`${input.action} complete`)
      await loadDetail(inventory().servers.find((item) => item.id === ("id" in input ? input.id : "")))
    } catch (cause) {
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
    const scope = server.scope === "global" ? "local" : "global"
    const confirmation = scope === "global" ? await ask(`Type ${server.id} to enable global reach`) : undefined
    if (scope === "global" && confirmation !== server.id) return
    await run({ action: "scope", id: server.id, scope, revision: server.revision, confirmation })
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

  async function migrate() {
    try {
      const preview = await adminCommand({ action: "migrate", dryRun: true })
      const servers = "servers" in preview ? preview.servers : []
      if (!servers.length) { setNotice("No v1 registry to migrate"); return }
      const confirmation = await ask(`Migrate ${servers.join(", ")}? Type MIGRATE`, "")
      if (confirmation === "MIGRATE") await run({ action: "migrate", dryRun: false })
    } catch (cause) { setNotice(cause instanceof Error ? cause.message : String(cause)) }
  }

  async function actions() {
    const server = selected()
    const serverOptions = server ? [
      { title: isActive(server) ? "Deactivate" : "Activate", value: "activate" },
      { title: "Configure network, mounts and tools", value: "configure" },
      { title: "Discover and allow tools", value: "discover" },
      { title: "Switch Global/Local", value: "scope" },
      { title: "Update image ID", value: "image" },
      { title: "Edit name, description and version", value: "metadata" },
      ...(server.scope === "local" ? [
        { title: "Allow project", value: "allow" },
        { title: "Revoke project", value: "revoke" },
      ] : []),
      { title: "Delete server", value: "delete" },
      ...(server.legacy ? [{ title: "Promote from legacy v1", value: "promote" }] : []),
    ] : []
    const options = [
      { title: "Install local image", value: "install" },
      { title: "Restore deleted server from backup", value: "restore" },
      ...(inventory().legacy ? [{ title: "Migrate v1 registry", value: "migrate" }] : []),
      ...(inventory().legacy ? [{ title: "Rollback v1 migration", value: "rollback" }] : []),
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
      if (action === "migrate") return await migrate()
      if (action === "rollback") {
        const backup = await ask("V1 migration backup directory", "")
        if (!backup) return
        const confirmation = await ask("Type ROLLBACK to restore v1 registry and activations", "")
        if (confirmation === "ROLLBACK") await run({ action: "rollback-migration", backup, confirmation })
        return
      }
      if (!server) return
      if (action === "activate") return await run({ action: "activate", id: server.id, activated: !isActive(server), revision: server.revision })
      if (action === "configure") return await configure(server)
      if (action === "discover") return await discoverTools(server)
      if (action === "scope") return await changeScope(server)
      if (action === "image") return await changeImage(server)
      if (action === "metadata") return await changeMetadata(server)
      if (action === "delete") return await deleteServer(server)
      if (action === "promote") {
        const confirmation = await ask(`Promote ${server.id} and replace v1 execution? Type its ID`, "")
        if (confirmation === server.id) await run({ action: "promote", id: server.id, revision: server.revision, confirmation })
      }
      if (action === "allow") {
        const project = await ask("Registered project path or ID", "")
        if (project) await run({ action: "allow-project", id: server.id, project, revision: server.revision })
      }
      if (action === "revoke") {
        const projectKey = await choose("Revoke project", server.allowedProjects.map((project) => ({ title: project.projectRoot, value: project.projectKey })))
        if (projectKey) await run({ action: "revoke-project", id: server.id, projectKey, revision: server.revision })
      }
    } catch (cause) { setNotice(cause instanceof Error ? cause.message : String(cause)) }
  }

  useBindings(() => ({
    commands: [
      ...sections.map((item, index) => ({ name: `positronic.mcp.${item}`, title: item, category: "Positronic MCP", run: () => { setSection(item); setSelectedIndex(0) } })),
      { name: "positronic.mcp.previous", title: "Previous server", category: "Positronic MCP", run: () => setSelectedIndex(Math.max(0, selectedIndex() - 1)) },
      { name: "positronic.mcp.next", title: "Next server", category: "Positronic MCP", run: () => setSelectedIndex(Math.min(rows().length - 1, selectedIndex() + 1)) },
      { name: "positronic.mcp.actions", title: "MCP actions", category: "Positronic MCP", run: () => void actions() },
      { name: "positronic.mcp.refresh", title: "Refresh MCP", category: "Positronic MCP", run: () => void refresh() },
      { name: "positronic.mcp.close", title: "Close MCP", category: "Positronic MCP", run: () => navigateToReturnRoute(props.api) },
    ],
    bindings: [
      ...sections.map((item, index) => ({ key: String(index + 1), cmd: `positronic.mcp.${item}`, desc: item })),
      { key: "up", cmd: "positronic.mcp.previous", desc: "Previous server" },
      { key: "down", cmd: "positronic.mcp.next", desc: "Next server" },
      { key: "a", cmd: "positronic.mcp.actions", desc: "Actions" },
      { key: "return", cmd: "positronic.mcp.actions", desc: "Actions" },
      { key: "r", cmd: "positronic.mcp.refresh", desc: "Refresh" },
      { key: "q", cmd: "positronic.mcp.close", desc: "Close" },
    ],
  }))

  createEffect(() => { void refresh() })
  createEffect(() => { void loadDetail(selected()) })

  return (
    <Frame api={props.api} title={`MCP › ${section()}`} hint={notice() || `${rows().length} installed · ${pending() ? "loading" : "ready"}`} keymap="1-6 sections · ↑↓ select · a actions · r refresh · q close">
      <box flexDirection="row" gap={1} border={["bottom"]} borderColor={props.api.theme.current.borderSubtle ?? props.api.theme.current.textMuted}>
        <For each={sections}>{(item, index) => <box onMouseUp={() => { setSection(item); setSelectedIndex(0) }} paddingRight={1}><text fg={section() === item ? props.api.theme.current.primary : props.api.theme.current.textMuted}>{`${index() + 1} ${item.toUpperCase()}`}</text></box>}</For>
      </box>
      <Show when={section() === "discover"}>
        <box flexDirection="column" padding={1}><text attributes={TextAttributes.BOLD}>Repository discovery</text><text>Available in a future release. Install local images from Installed.</text></box>
      </Show>
      <Show when={section() === "legacy"}>
        <box flexDirection="column" padding={1}><text attributes={TextAttributes.BOLD}>Legacy v1 servers</text><For each={legacy().manifests}>{(item) => <text>{item.id} · {item.displayName}</text>}</For><text>Press a in Overview to migrate with a backup.</text></box>
      </Show>
      <Show when={section() !== "discover" && section() !== "legacy"}>
        <box flexDirection="row" flexGrow={1} minHeight={0}>
          <box width="42%" border={["right"]} borderColor={props.api.theme.current.borderSubtle ?? props.api.theme.current.textMuted} flexDirection="column">
            <Show when={section() === "overview"}><text>{inventory().servers.length} installed · {inventory().servers.filter(isActive).length} activated</text></Show>
            <Show when={rows().length === 0}><text fg={props.api.theme.current.textMuted}>No servers. Press a to install a local image.</text></Show>
            <For each={rows()}>{(server, index) => <box onMouseUp={() => setSelectedIndex(index())} paddingLeft={1} backgroundColor={selected()?.id === server.id ? props.api.theme.current.backgroundElement : undefined} flexDirection="column"><text fg={selected()?.id === server.id ? props.api.theme.current.primary : props.api.theme.current.text}>{selected()?.id === server.id ? "▸ " : "  "}{server.displayName}</text><text fg={props.api.theme.current.textMuted}>{server.id} · {server.scope} · {inventory().statuses[server.id]?.status ?? (isActive(server) ? "activated" : "disabled")}</text></box>}</For>
          </box>
          <box flexGrow={1} minWidth={0} flexDirection="column" paddingLeft={2}>
            <Show when={detail()} fallback={<text>Select a server or press a to install.</text>}>
              <text attributes={TextAttributes.BOLD}>{detail()?.server.displayName}</text>
              <text>{detail()?.server.description}</text>
              <text>ID: {detail()?.server.id} · version {detail()?.server.version}</text>
              <text>Scope: {detail()?.server.scope} · {detail()?.server.legacy && detail()?.server.legacyEnabled ? "legacy v1 still active" : detail()?.server.activated ? (detail()?.config ? "configured" : "configuration pending") : "disabled"}</text>
              <Show when={inventory().statuses[detail()?.server.id ?? ""]?.reason}><text fg={props.api.theme.current.error}>{inventory().statuses[detail()?.server.id ?? ""]?.reason}</text></Show>
              <text>Image: {imageLabel(detail()?.server)}</text>
              <text>Network: {detail()?.config?.network ?? "not configured"}</text>
              <text>Tools: {detail()?.config?.allowedTools.join(", ") || "none allowed"}</text>
              <text>Mounts: {detail()?.config?.mounts.length ?? 0}</text>
              <For each={detail()?.config?.mounts ?? []}>{(mount) => <text>{mount.source} → {mount.target} {mount.readonly ? "(read only)" : "(read/write)"}</text>}</For>
              <Show when={detail()?.server.scope === "local"}><text>Projects: {detail()?.server.allowedProjects.length ?? 0}</text><For each={detail()?.server.allowedProjects ?? []}>{(project) => <text>{project.projectRoot}</text>}</For></Show>
              <text fg={props.api.theme.current.textMuted}>Press a to configure, activate, assign projects or delete.</text>
            </Show>
          </box>
        </box>
      </Show>
    </Frame>
  )
}
