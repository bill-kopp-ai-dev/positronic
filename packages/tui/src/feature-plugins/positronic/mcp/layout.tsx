/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { McpManagedLayout } from "./manage"
import { TextAttributes } from "@opentui/core"
import { useTerminalDimensions } from "@opentui/solid"
import { createEffect, createMemo, createSignal, For, Show } from "solid-js"
import { Frame, navigateToReturnRoute } from "../projects/frame"
import { ErrorView, Loading } from "../skills/loading"
import { McpApi } from "./api"
import { mcpActions, type McpItemKind } from "./actions"
import { mcpBindings, useMcpBindings, type McpActions } from "./bindings"
import {
  MCP_SECTIONS,
  type AsyncState,
  type Catalog,
  type LegacyState,
  type McpMode,
  type McpPane,
  type McpSection,
  type OpenedProject,
  type ProfileDetail,
  type ProfileSummary,
  type Projection,
  type ServerDetail,
  type ServerSummary,
} from "./types"

export function mcpLayoutForWidth(width: number): "compact" | "split" {
  return width < 80 ? "compact" : "split"
}

export function mcpSection(value: unknown): McpSection {
  return typeof value === "string" && MCP_SECTIONS.some((section) => section === value)
    ? (value as McpSection)
    : "overview"
}

export function mcpDetailKey(row: { kind: McpItemKind; key: string }): string {
  return `${row.kind}:${row.key}`
}

export function McpLayout(props: { api: TuiPluginApi }) {
  return <McpManagedLayout api={props.api} />
}

export function LegacyMcpLayout(props: { api: TuiPluginApi }) {
  const dimensions = useTerminalDimensions()
  const compact = createMemo(() => mcpLayoutForWidth(dimensions().width) === "compact")
  const params: Record<string, unknown> | undefined =
    "params" in props.api.route.current ? props.api.route.current.params : undefined
  const [section, setSection] = createSignal<McpSection>(mcpSection(params?.section))
  const [mode, setMode] = createSignal<McpMode>("browse")
  const [pane, setPane] = createSignal<McpPane>("list")
  const [query, setQuery] = createSignal("")
  const [indices, setIndices] = createSignal<Record<McpSection, number>>({
    overview: 0,
    catalogs: 0,
    profiles: 0,
    legacy: 0,
  })
  const [overview, setOverview] = createSignal<AsyncState<LegacyState>>({ pending: false })
  const [legacy, setLegacy] = createSignal<AsyncState<LegacyState>>({ pending: false })
  const [catalogs, setCatalogs] = createSignal<AsyncState<Catalog[]>>({ pending: false })
  const [profiles, setProfiles] = createSignal<AsyncState<ProfileSummary[]>>({ pending: false })
  const [project, setProject] = createSignal<OpenedProject | undefined>()
  const [projectError, setProjectError] = createSignal<unknown>()
  const [details, setDetails] = createSignal<Record<string, AsyncState<unknown>>>({})
  const [server, setServer] = createSignal<AsyncState<ServerDetail> & { name?: string }>({ pending: false })
  const [projection, setProjection] = createSignal<AsyncState<Projection> & { validated?: boolean }>({ pending: false })
  const [notice, setNotice] = createSignal("")
  const refreshRequests: Record<McpSection, number> = { overview: 0, catalogs: 0, profiles: 0, legacy: 0 }
  const detailRequests = new Map<string, number>()
  let projectRequest = 0
  let serverRequest = 0
  let projectionRequest = 0

  async function refreshProject() {
    const request = ++projectRequest
    try {
      const value = await McpApi.project(props.api)
      if (request === projectRequest) {
        setProject(value)
        setProjectError(undefined)
      }
    } catch (error) {
      if (request === projectRequest) {
        setProject(undefined)
        setProjectError(error)
      }
    }
  }

  function invalidateDetails(kind: "catalog" | "profile") {
    const prefix = `${kind}:`
    for (const key of detailRequests.keys()) {
      if (key.startsWith(prefix)) detailRequests.set(key, detailRequests.get(key)! + 1)
    }
    setDetails((current) => Object.fromEntries(Object.entries(current).filter(([key]) => !key.startsWith(prefix))))
  }

  function stateFor(value: McpSection): AsyncState<unknown> {
    if (value === "overview") return overview()
    if (value === "catalogs") return catalogs()
    if (value === "profiles") return profiles()
    return legacy()
  }

  async function refresh(value = section()) {
    const request = ++refreshRequests[value]
    if (value === "overview") {
      setOverview((state) => ({ ...state, pending: true, error: undefined }))
      const opened = refreshProject()
      try {
        const result = await McpApi.overview(props.api)
        if (request === refreshRequests[value]) setOverview({ pending: false, value: result })
      } catch (error) {
        if (request === refreshRequests[value]) setOverview((state) => ({ ...state, pending: false, error }))
      }
      await opened
      return
    }
    if (value === "legacy") {
      setLegacy((state) => ({ ...state, pending: true, error: undefined }))
      try {
        const result = await McpApi.overview(props.api)
        if (request === refreshRequests[value]) setLegacy({ pending: false, value: result })
      } catch (error) {
        if (request === refreshRequests[value]) setLegacy((state) => ({ ...state, pending: false, error }))
      }
      return
    }
    if (value === "catalogs") {
      setCatalogs((state) => ({ ...state, pending: true, error: undefined }))
      try {
        const result = await McpApi.catalogs(props.api)
        if (request === refreshRequests[value]) {
          invalidateDetails("catalog")
          serverRequest++
          setServer({ pending: false })
          setCatalogs({ pending: false, value: result })
        }
      } catch (error) {
        if (request === refreshRequests[value]) setCatalogs((state) => ({ ...state, pending: false, error }))
      }
      return
    }
    setProfiles((state) => ({ ...state, pending: true, error: undefined }))
    const opened = refreshProject()
    try {
      const result = await McpApi.profiles(props.api)
      if (request === refreshRequests[value]) {
        invalidateDetails("profile")
        setProfiles({ pending: false, value: result })
      }
    } catch (error) {
      if (request === refreshRequests[value]) setProfiles((state) => ({ ...state, pending: false, error }))
    }
    await opened
  }

  type Row = { key: string; title: string; description?: string; kind: McpItemKind }
  const rows = createMemo<Row[]>(() => {
    const value = section()
    const result: Row[] =
      value === "overview"
        ? [{ key: "overview", title: "MCP Docker", description: "F5 status and project composition", kind: "overview" }]
        : value === "catalogs"
          ? (catalogs().value ?? []).map((item) => ({
              key: item.ref,
              title: item.title ?? item.ref,
              description: item.ref,
              kind: "catalog" as const,
            }))
          : value === "profiles"
            ? [
                ...(project()
                  ? [
                      {
                        key: project()!.projectRoot,
                        title: `Current project: ${project()!.displayName}`,
                        description: project()!.projectRoot,
                        kind: "project" as const,
                      },
                    ]
                  : []),
                ...(profiles().value ?? []).map((item) => ({
                  key: item.id,
                  title: item.name ?? item.id,
                  description: item.id,
                  kind: "profile" as const,
                })),
              ]
            : [
                ...(legacy().value?.manifests ?? []).map((item) => ({
                  key: item.id,
                  title: item.displayName,
                  description: `${item.id} · ${item.scope}`,
                  kind: "manifest" as const,
                })),
                ...(legacy().value?.containers ?? []).map((item) => ({
                  key: item.id,
                  title: item.manifestID,
                  description: `${item.status} · ${item.id}`,
                  kind: "container" as const,
                })),
              ]
    const needle = query().trim().toLowerCase()
    return needle
      ? result.filter((item) => `${item.title}\n${item.description ?? ""}`.toLowerCase().includes(needle))
      : result
  })
  const selected = createMemo(() => rows()[Math.min(indices()[section()], Math.max(0, rows().length - 1))])

  function select(delta: number) {
    if (!rows().length || pane() === "detail") return
    setIndices((current) => ({
      ...current,
      [section()]: Math.min(rows().length - 1, Math.max(0, current[section()] + delta)),
    }))
  }
  function navigate(next: McpSection) {
    projectionRequest++
    setProjection({ pending: false })
    setSection(next)
    setPane("list")
    setQuery("")
    setMode("browse")
    setNotice("")
  }
  async function loadDetail(row = selected(), force = false) {
    if (!row || !["catalog", "profile"].includes(row.kind)) return
    const key = mcpDetailKey(row)
    if (!force && details()[key]) return
    const request = (detailRequests.get(key) ?? 0) + 1
    detailRequests.set(key, request)
    setDetails((current) => ({ ...current, [key]: { pending: true } }))
    try {
      const value =
        row.kind === "catalog"
          ? { catalog: await McpApi.catalog(props.api, row.key), servers: await McpApi.servers(props.api, row.key) }
          : await McpApi.profile(props.api, row.key)
      if (request === detailRequests.get(key)) setDetails((current) => ({ ...current, [key]: { pending: false, value } }))
    } catch (error) {
      if (request === detailRequests.get(key)) setDetails((current) => ({ ...current, [key]: { pending: false, error } }))
    }
  }
  function open() {
    if (!selected()) return
    setPane("detail")
    setMode("browse")
    void loadDetail()
  }
  async function preview(validate: boolean, path: string) {
    const request = ++projectionRequest
    setProjection({ pending: true, validated: validate })
    setPane("detail")
    try {
      const value = validate ? await McpApi.validate(props.api, path) : await McpApi.preview(props.api, path)
      if (request === projectionRequest) setProjection({ pending: false, value, validated: validate })
    } catch (error) {
      if (request === projectionRequest) setProjection({ pending: false, error, validated: validate })
    }
  }
  function projectPrompt(validate: boolean) {
    setMode("prompt")
    props.api.ui.dialog.replace(() => (
      <props.api.ui.DialogPrompt
        title={validate ? "Validate project MCP profile" : "Preview project MCP profile"}
        value={project()?.projectRoot ?? ""}
        placeholder="Absolute project path"
        onConfirm={(path) => {
          props.api.ui.dialog.clear()
          setMode("browse")
          if (path.trim()) void preview(validate, path.trim())
        }}
        onCancel={() => {
          props.api.ui.dialog.clear()
          setMode("browse")
        }}
      />
    ))
  }
  function verify(catalog: Catalog) {
    setMode("prompt")
    props.api.ui.dialog.replace(() => (
      <props.api.ui.DialogPrompt
        title="Verify catalog digest"
        value={`sha256:${catalog.digest}`}
        placeholder="sha256:…"
        onConfirm={async (digest) => {
          props.api.ui.dialog.clear()
          setMode("browse")
          try {
            await McpApi.verify(props.api, catalog.ref, digest.trim())
            setNotice("Catalog digest verified")
          } catch (error) {
            setNotice(error instanceof Error ? error.message : "Catalog verification failed")
          }
        }}
        onCancel={() => {
          props.api.ui.dialog.clear()
          setMode("browse")
        }}
      />
    ))
  }
  function inspectServer(reference: string, items: ServerSummary[]) {
    props.api.ui.dialog.replace(() => (
      <props.api.ui.DialogSelect
        title="Inspect catalog server"
        options={items.map((item) => ({ title: item.name, value: item.name, description: item.image }))}
        onSelect={(item) => {
          props.api.ui.dialog.clear()
          const request = ++serverRequest
          setServer({ pending: true, name: item.value })
          void McpApi.server(props.api, reference, item.value).then(
            (value) => { if (request === serverRequest) setServer({ pending: false, value, name: item.value }) },
            (error) => { if (request === serverRequest) setServer({ pending: false, error, name: item.value }) },
          )
          setPane("detail")
        }}
      />
    ))
  }
  function actions() {
    const row = selected()
    if (!row || section() === "legacy") return
    const catalog = details()[mcpDetailKey(row)]?.value as { catalog: Catalog; servers: ServerSummary[] } | undefined
    const options = mcpActions(row.kind, catalog?.servers.length)
    props.api.ui.dialog.replace(() => (
      <props.api.ui.DialogSelect
        title="MCP actions"
        options={options}
        onSelect={(item) => {
          props.api.ui.dialog.clear()
          if (item.value === "show" || item.value === "servers") {
            setPane("detail")
            void loadDetail(row, true)
          }
          if (item.value === "inspect" && catalog) inspectServer(row.key, catalog.servers)
          if (item.value === "verify") {
            const identity = catalog?.catalog ?? catalogs().value?.find((entry) => entry.ref === row.key)
            if (identity) verify(identity)
          }
          if (item.value === "preview" || item.value === "validate") projectPrompt(item.value === "validate")
        }}
      />
    ))
  }

  const handlers: McpActions = {
    previous: () => select(-1),
    next: () => select(1),
    open,
    focusList: () => setPane("list"),
    focusDetail: open,
    overview: () => navigate("overview"),
    catalogs: () => navigate("catalogs"),
    profiles: () => navigate("profiles"),
    legacy: () => navigate("legacy"),
    actions,
    filter: () => {
      setMode("filter")
      setPane("list")
    },
    refresh: () => {
      void refresh()
    },
    help: () => setMode("help"),
    exitFilter: () => {
      setQuery("")
      setMode("browse")
    },
    exitHelp: () => setMode("browse"),
    close: () => navigateToReturnRoute(props.api),
    back: () => setPane("list"),
  }
  useMcpBindings(mode, pane, section, handlers)

  createEffect(() => {
    const current = section()
    if (!stateFor(current).value && !stateFor(current).pending && !stateFor(current).error) void refresh(current)
  })
  createEffect(() => {
    const count = rows().length
    const current = section()
    if (indices()[current] >= count && count > 0) setIndices((value) => ({ ...value, [current]: count - 1 }))
  })
  createEffect(() => {
    if (section() === "catalogs" || section() === "profiles") void loadDetail(selected())
  })
  createEffect((previous: string | undefined) => {
    const key = selected() ? mcpDetailKey(selected()!) : undefined
    if (key !== previous) {
      serverRequest++
      setServer({ pending: false })
    }
    return key
  }, undefined)

  const status = createMemo(() => stateFor(section()))
  const footer = createMemo(() =>
    mcpBindings(mode(), pane(), section())
      .filter((item) => ["up", "down", "return", "a", "/", "r", "?"].includes(item.key))
      .map((item) => `${item.key} ${item.desc.toLowerCase()}`)
      .join(" · "),
  )

  return (
    <Frame
      api={props.api}
      title={`MCP Docker › ${section()[0]!.toUpperCase()}${section().slice(1)}`}
      hint={notice() || `${rows().length} items · ${pane()} focus`}
      keymap={footer()}
    >
      <box
        flexDirection="row"
        flexShrink={0}
        gap={2}
        border={["bottom"]}
        borderColor={props.api.theme.current.borderSubtle ?? props.api.theme.current.textMuted}
      >
        <For each={MCP_SECTIONS}>
          {(item, index) => (
            <box
              onMouseUp={() => navigate(item)}
              paddingLeft={1}
              paddingRight={1}
              backgroundColor={section() === item ? props.api.theme.current.backgroundElement : undefined}
            >
              <text
                attributes={section() === item ? TextAttributes.BOLD : undefined}
                fg={section() === item ? props.api.theme.current.primary : props.api.theme.current.textMuted}
              >{`${index() + 1} ${item.toUpperCase()}`}</text>
            </box>
          )}
        </For>
      </box>
      <Show
        when={mode() === "help"}
        fallback={
          <box flexGrow={1} minHeight={0} flexDirection="row">
            <Show when={!compact() || pane() === "list"}>
              <box
                flexDirection="column"
                width={compact() ? "100%" : "42%"}
                border={!compact() ? ["right"] : undefined}
                borderColor={props.api.theme.current.borderSubtle ?? props.api.theme.current.textMuted}
              >
                <text attributes={TextAttributes.BOLD}>
                  {section().toUpperCase()} ({rows().length})
                </text>
                <Show when={mode() === "filter"}>
                  <box flexDirection="row">
                    <text>/ </text>
                    <input
                      flexGrow={1}
                      value={query()}
                      onInput={setQuery}
                      placeholder="Filter current section"
                      cursorColor={props.api.theme.current.primary}
                    />
                  </box>
                </Show>
                <Show when={status().error && !status().value}>
                  <ErrorView api={props.api} label={section()} error={status().error} retry={() => void refresh()} />
                </Show>
                <Show when={status().error && status().value}>
                  <text fg={props.api.theme.current.error}>Refresh failed · press r to retry</text>
                </Show>
                <Show when={status().pending && !status().value}>
                  <Loading api={props.api} label={section()} />
                </Show>
                <Show when={!status().pending && !status().error && rows().length === 0}>
                  <text fg={props.api.theme.current.textMuted}>No items. Press r to refresh.</text>
                </Show>
                <For each={rows()}>
                  {(row, index) => (
                    <box
                      onMouseUp={() => {
                        setIndices((value) => ({ ...value, [section()]: index() }))
                        open()
                      }}
                      flexDirection="column"
                      paddingLeft={1}
                      backgroundColor={
                        selected()?.key === row.key ? props.api.theme.current.backgroundElement : undefined
                      }
                    >
                      <text
                        fg={
                          selected()?.key === row.key ? props.api.theme.current.primary : props.api.theme.current.text
                        }
                      >
                        {selected()?.key === row.key ? "▸ " : "  "}
                        {row.title}
                      </text>
                      <Show when={row.description}>
                        <text fg={props.api.theme.current.textMuted}> {row.description}</text>
                      </Show>
                    </box>
                  )}
                </For>
              </box>
            </Show>
            <Show when={!compact() || pane() === "detail"}>
              <box flexGrow={1} minWidth={0} flexDirection="column" paddingLeft={2}>
                <McpDetail
                  api={props.api}
                  section={section()}
                  selected={selected()}
                  status={status()}
                  detail={selected() ? details()[mcpDetailKey(selected()!)] : undefined}
                  server={server()}
                  projection={projection()}
                  project={project()}
                  projectError={projectError()}
                  onRetry={() => void loadDetail(selected(), true)}
                />
              </box>
            </Show>
          </box>
        }
      >
        <box flexDirection="column" padding={1}>
          <text attributes={TextAttributes.BOLD}>MCP HELP</text>
          <box flexDirection="column" marginTop={2}>
            <For each={mcpHelpGroups}>
              {(group) => (
                <box flexDirection="column">
                  <text attributes={TextAttributes.DIM}>{group.label}</text>
                  <text>{group.items.join(" · ")}</text>
                </box>
              )}
            </For>
          </box>
        </box>
      </Show>
    </Frame>
  )
}

export function McpDetail(props: {
  api: TuiPluginApi
  section: McpSection
  selected?: { key: string; title: string; kind: string }
  status: AsyncState<unknown>
  detail?: AsyncState<unknown>
  server: AsyncState<ServerDetail> & { name?: string }
  projection: AsyncState<Projection> & { validated?: boolean }
  project?: OpenedProject
  projectError?: unknown
  onRetry: () => void
}) {
  const catalog = () => props.detail?.value as { catalog: Catalog; servers: ServerSummary[] } | undefined
  const profile = () => props.detail?.value as ProfileDetail | undefined
  const legacy = () => props.status.value as LegacyState | undefined
  return (
    <box flexDirection="column" flexGrow={1} minHeight={0}>
      <text attributes={TextAttributes.BOLD}>
        DETAIL — {props.selected?.kind.toUpperCase() ?? props.section.toUpperCase()}
      </text>
      <Show when={props.section === "overview"}>
        <text>Docker MCP plugin: {legacy()?.pluginAvailable ? "available" : "unavailable"}</text>
        <text>Current project: {props.project?.displayName ?? (props.projectError ? "unavailable" : "none")}</text>
        <Show when={props.project}>
          <text>{props.project!.projectRoot}</text>
        </Show>
        <text>Managed profile: {legacy()?.managedProfile?.profile ?? "none"}</text>
        <text>
          F2.1 manifests: {legacy()?.manifests.length ?? 0} · broker containers: {legacy()?.containers.length ?? 0}
        </text>
        <text fg={props.api.theme.current.warning}>
          F5 agent gate is pending. A reconciled profile does not enable agent tools.
        </text>
        <text fg={props.api.theme.current.textMuted}>
          Reconcile requires administrative server authorization; use the operator CLI.
        </text>
      </Show>
      <Show when={props.section === "legacy"}>
        <text fg={props.api.theme.current.warning}>Legacy F2.1 state · read-only · mutations live in CLI</text>
        <text fg={props.api.theme.current.textMuted}>
          positronic mcp-docker up | down | logs | containers | activate | deactivate
        </text>
        <Show when={props.selected?.kind === "manifest"}>
          <text>Manifest: {props.selected?.key}</text>
          <text>
            Capabilities:{" "}
            {legacy()
              ?.manifests.find((item) => item.id === props.selected?.key)
              ?.capabilities?.join(", ") ?? "none"}
          </text>
        </Show>
        <Show when={props.selected?.kind === "container"}>
          <text>Broker container: {props.selected?.key}</text>
        </Show>
      </Show>
      <Show when={props.detail?.pending}>
        <Loading api={props.api} label="detail" />
      </Show>
      <Show when={props.detail?.error}>
        <ErrorView api={props.api} label="detail" error={props.detail?.error} retry={props.onRetry} />
      </Show>
      <Show when={props.section === "catalogs" && catalog()}>
        <text>reference {catalog()!.catalog.ref}</text>
        <text>digest sha256:{catalog()!.catalog.digest}</text>
        <text>title {catalog()!.catalog.title ?? "—"}</text>
        <text>servers {catalog()!.servers.length}</text>
        <For each={catalog()!.servers}>
          {(item) => (
            <text>
              {" "}
              {item.name}
              {item.image ? ` · ${item.image}` : ""}
            </text>
          )}
        </For>
        <Show when={props.server.pending}>
          <Loading api={props.api} label="server" />
        </Show>
        <Show when={props.server.error}>
          <ErrorView api={props.api} label="server" error={props.server.error} />
        </Show>
        <Show when={props.server.value}>
          <text attributes={TextAttributes.BOLD}>SERVER — {props.server.name}</text>
          <text>type {props.server.value!.type}</text>
          <text>source {props.server.value!.image ?? props.server.value!.source ?? "—"}</text>
          <text>tools {props.server.value!.snapshot.server.tools?.map((item) => item.name).join(", ") ?? "unknown"}</text>
        </Show>
      </Show>
      <Show when={props.section === "profiles" && props.selected?.kind === "profile" && profile()}>
        <text>
          profile {profile()!.name} ({profile()!.id})
        </text>
        <For each={profile()!.servers}>
          {(item) => (
            <text>
              {item.snapshot?.server.name ?? item.image ?? item.source ?? "server"} · tools{" "}
              {item.tools === null ? "all" : (item.tools?.join(", ") ?? "unspecified")}
            </text>
          )}
        </For>
      </Show>
      <Show when={props.section === "profiles" && props.selected?.kind === "project"}>
        <text>Project: {props.selected?.key}</text>
        <text fg={props.api.theme.current.textMuted}>Press a for preview or validate.</text>
      </Show>
      <Show when={(props.section === "overview" || props.selected?.kind === "project") && props.projection.pending}>
        <Loading api={props.api} label="projection" />
      </Show>
      <Show when={(props.section === "overview" || props.selected?.kind === "project") && props.projection.error}>
        <ErrorView api={props.api} label="projection" error={props.projection.error} />
      </Show>
      <Show when={(props.section === "overview" || props.selected?.kind === "project") && props.projection.value}>
        <text attributes={TextAttributes.BOLD}>
          {props.projection.validated ? "VALIDATED" : "PREVIEW"} — {props.projection.value!.dockerProfile}
        </text>
        <For each={props.projection.value!.servers}>
          {(item) => (
            <text>
              {item.id} [{item.scope}/{item.profile}] · {item.tools.join(", ")}
            </text>
          )}
        </For>
        <text fg={props.api.theme.current.warning}>F5 agent gate is pending; this does not enable agent tools.</text>
      </Show>
    </box>
  )
}

const mcpHelpGroups: readonly { label: string; items: readonly string[] }[] = [
  {
    label: "NAVIGATION",
    items: [
      "↑↓ select",
      "↵ open detail",
      "tab / shift+tab focus panes",
      "1/2/3/4 sections",
    ],
  },
  {
    label: "ACTIONS",
    items: [
      "a actions menu",
      "/ filter",
      "r refresh section",
    ],
  },
  {
    label: "VIEW",
    items: [
      "? toggle help",
      "h / esc back to list",
      "q close MCP",
    ],
  },
]
