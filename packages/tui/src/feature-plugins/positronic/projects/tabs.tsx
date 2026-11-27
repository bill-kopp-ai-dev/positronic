/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { SyntaxStyle, TextAttributes } from "@opentui/core"
import { useRenderer } from "@opentui/solid"
import { For, Match, onCleanup, Show, Switch } from "solid-js"
import type { JournalResponse, ProjectCapabilitiesResponse, ProjectSummary } from "./types"
import { Loading, ErrorView } from "./loading"

export const PROJECT_TABS = ["PROJECT.md", "policy.json", "journal", "project.json", "capabilities"] as const
export type ProjectTab = (typeof PROJECT_TABS)[number]

export type ProjectTabsProps = {
  api: TuiPluginApi
  summary: ProjectSummary
  active: ProjectTab
  onSelect: (next: ProjectTab) => void
  journal?: JournalResponse
  journalError?: string
  journalPending?: boolean
  onJournalRetry?: () => void
  /** Real capsule content fetched through the project-file endpoint. */
  instructions?: string
  instructionsLoading?: boolean
  instructionsError?: string
  metadataContent?: string
  metadataLoading?: boolean
  metadataError?: string
  capabilities?: ProjectCapabilitiesResponse
  capabilitiesLoading?: boolean
  capabilitiesError?: string
  onCapabilitiesRetry?: () => void
  policyContent?: string
  policyLoading?: boolean
  policyError?: string
}

/**
 * `<ProjectTabs>` renders the three vertical tabs at the top of the
 * right pane (PROJECT.md / policy.json / journal) and the content for
 * the active tab. The tab indicator uses a `▸` arrow on the active
 * entry plus an `active` color, lazygit-style, so the active tab is
 * obvious even on a busy right pane.
 */
export function ProjectTabs(props: ProjectTabsProps) {
  const syntax = useNeutralSyntax()
  return (
    <box data-testid="project-tabs" flexGrow={1} minHeight={0} flexDirection="column">
      <box
        data-testid="project-tabs-bar"
        flexShrink={0}
        flexDirection="row"
        gap={1}
        paddingTop={1}
        paddingBottom={1}
        paddingLeft={1}
        paddingRight={1}
        border={["bottom"]}
        borderColor={props.api.theme.current.borderActive ?? props.api.theme.current.primary}
        backgroundColor={props.api.theme.current.backgroundPanel}
      >
        <For each={PROJECT_TABS}>
          {(tab) => (
            <box
              data-testid={`project-tab-${tab}`}
              paddingLeft={1}
              paddingRight={1}
              backgroundColor={tab === props.active ? props.api.theme.current.backgroundElement : undefined}
              onMouseUp={() => props.onSelect(tab)}
            >
              <text
                attributes={TextAttributes.BOLD}
                fg={tab === props.active ? props.api.theme.current.primary : props.api.theme.current.textMuted}
              >
                {tab === props.active ? `▸ ${tab}` : `  ${tab}`}
              </text>
            </box>
          )}
        </For>
      </box>
      <box data-testid="project-tabs-content" flexGrow={1} minHeight={0} flexDirection="column" paddingTop={1}>
        <Switch>
          <Match when={props.active === "PROJECT.md"}>
            <ProjectMarkdown
              api={props.api}
              summary={props.summary}
              content={props.instructions}
              pending={props.instructionsLoading}
              error={props.instructionsError}
            />
          </Match>
          <Match when={props.active === "policy.json"}>
            <PolicyJson
              api={props.api}
              summary={props.summary}
              content={props.policyContent}
              pending={props.policyLoading}
              error={props.policyError}
            />
          </Match>
          <Match when={props.active === "project.json"}>
            <text fg={props.api.theme.current.textMuted}>
              Edit display metadata and bounded image/server hints; host verifies every path and association.
            </text>
            <Switch>
              <Match when={props.metadataError !== undefined}>
                <ErrorView api={props.api} error={props.metadataError!} label="project.json" />
              </Match>
              <Match when={props.metadataLoading}>
                <Loading api={props.api} label="project.json" />
              </Match>
              <Match when={props.metadataContent !== undefined}>
                <code syntaxStyle={syntax} content={props.metadataContent!} filetype="json" />
              </Match>
            </Switch>
          </Match>
          <Match when={props.active === "journal"}>
            <JournalTab
              api={props.api}
              journal={props.journal}
              error={props.journalError}
              pending={props.journalPending}
              onRetry={props.onJournalRetry}
            />
          </Match>
          <Match when={props.active === "capabilities"}>
            <CapabilitiesTab
              api={props.api}
              value={props.capabilities}
              pending={props.capabilitiesLoading}
              error={props.capabilitiesError}
              onRetry={props.onCapabilitiesRetry}
            />
          </Match>
        </Switch>
      </box>
      <text data-testid="project-tabs-footer" flexShrink={0} fg={props.api.theme.current.textMuted} paddingTop={1}>
        e edit · 1 PROJECT.md · 2 policy.json · 3 journal · 4 metadata · 5 capabilities · r refresh
      </text>
    </box>
  )
}

function CapabilitiesTab(props: {
  api: TuiPluginApi
  value?: ProjectCapabilitiesResponse
  pending?: boolean
  error?: string
  onRetry?: () => void
}) {
  if (props.error !== undefined)
    return <ErrorView api={props.api} error={props.error} label="capabilities" retry={props.onRetry} />
  if (props.pending || !props.value) return <Loading api={props.api} label="capabilities" />
  return (
    <box flexGrow={1} minHeight={0} flexDirection="column" paddingLeft={1} paddingRight={1}>
      <text fg={props.api.theme.current.primary}>
        {props.value.project.name} · {props.value.project.registered ? "registered" : "unresolved"} · observed {props.value.observedAt}
      </text>
      <text fg={props.api.theme.current.textMuted}>
        Host/project policy view. Session rules and agent permissions are rechecked when a native tool is invoked.
      </text>
      <text fg={props.api.theme.current.primary}>VCS · {props.value.vcs.state}{props.value.vcs.code ? ` (${props.value.vcs.code})` : ""}</text>
      <For each={props.value.vcs.repositories}>
        {(repository) => (
          <box flexDirection="column" paddingLeft={2}>
            <text>{repository.repository}</text>
            <For each={repository.refs}>
              {(ref) => <text fg={props.api.theme.current.textMuted}>{ref.ref} · status {ref.status} · publish {ref.publish}</text>}
            </For>
            <Show when={repository.truncated}><text fg={props.api.theme.current.textMuted}>Refs truncated.</text></Show>
          </box>
        )}
      </For>
      <For each={props.value.vcs.projectDiagnostics}>
        {(diagnostic) => (
          <box flexDirection="column" paddingLeft={2}>
            <text>VCS diagnosis · {diagnostic.state}{diagnostic.githubOwner ? ` · GitHub owner ${diagnostic.githubOwner}` : ""}</text>
            <text fg={props.api.theme.current.textMuted}>{vcsAction(diagnostic.state)}</text>
            <Show when={diagnostic.authenticationProfile}>
              <text fg={props.api.theme.current.textMuted}>
                Authentication profile {diagnostic.authenticationProfile} · revision {diagnostic.authenticationRevision ?? "unknown"}
              </text>
            </Show>
          </box>
        )}
      </For>
      <Show when={props.value.vcs.truncated}><text fg={props.api.theme.current.textMuted}>Repositories truncated.</text></Show>
      <text fg={props.api.theme.current.primary}>Images · {props.value.images.state}{props.value.images.code ? ` (${props.value.images.code})` : ""}</text>
      <For each={props.value.images.recipes}>
        {(recipe) => (
          <box flexDirection="column" paddingLeft={2}>
            <text>{recipe.recipe} · build {recipe.buildAvailable ? recipe.build : "not applicable"} · scan {recipe.scan}</text>
            <Show when={recipe.buildIssue}>
              <text fg={props.api.theme.current.textMuted}>Build input: {recipe.buildIssue}</text>
            </Show>
            <text fg={props.api.theme.current.textMuted}>
              gate {Array.isArray(recipe.scanGate) ? recipe.scanGate.join(", ") || "report-only" : recipe.scanGate}
            </text>
            <text fg={props.api.theme.current.textMuted}>
              managed association {recipe.association?.state ?? "not reported"}{recipe.association?.serverId ? ` · ${recipe.association.serverId}` : ""}
            </text>
            <text fg={props.api.theme.current.textMuted}>authorize {recipe.authorize} · remove {recipe.remove}</text>
          </box>
        )}
      </For>
      <Show when={props.value.images.truncated}><text fg={props.api.theme.current.textMuted}>Recipes truncated.</text></Show>
      <Show when={props.value.vcs.repositories.length === 0 && props.value.vcs.state === "available"}>
        <text fg={props.api.theme.current.textMuted}>No VCS target is announced; see the diagnosis above for the registration or authentication requirement.</text>
      </Show>
      <Show when={props.value.images.recipes.length === 0 && props.value.images.state === "available"}>
        <text fg={props.api.theme.current.textMuted}>No image recipe is announced; host defaults or build inputs may be unavailable.</text>
      </Show>
    </box>
  )
}

function vcsAction(state: ProjectCapabilitiesResponse["vcs"]["projectDiagnostics"][number]["state"]) {
  if (state === "granted") return "Host VCS grant resolved for this project."
  if (state === "static-override") return "A static host repository policy owns this project; change that policy through the host administration channel."
  if (state === "no-git") return "Initialize or repair Git in the project, then refresh."
  if (state === "no-remote") return "Add remote.origin.url, then refresh."
  if (state === "unsupported-remote") return "The remote format is unsupported by the configured authentication method; ask the host operator to review it."
  if (state === "owner-profile-missing") return "No host identity profile is mapped for this GitHub owner; ask the host operator to configure one."
  if (state === "authentication-incompatible") return "The selected host identity profile does not support this remote; ask the host operator to review the profile mapping."
  if (state === "no-refs") return "Create a local branch before requesting VCS publication."
  return "The host could not resolve a valid repository grant; ask the host operator to inspect the VCS policy."
}

function ProjectMarkdown(props: {
  api: TuiPluginApi
  summary: ProjectSummary
  content?: string
  pending?: boolean
  error?: string
}) {
  const syntax = useNeutralSyntax()
  if (props.error !== undefined) return <ErrorView api={props.api} error={props.error} label="PROJECT.md" />
  if (props.pending) return <Loading api={props.api} label="PROJECT.md" />
  if (props.content !== undefined) {
    return <markdown syntaxStyle={syntax} conceal={false} content={props.content} />
  }
  // The optional fallback keeps the presentation component usable in
  // isolation; the navigator always supplies the endpoint-backed content.
  return (
    <Show
      when={props.summary.description}
      fallback={<text fg={props.api.theme.current.textMuted}>No PROJECT.md description registered.</text>}
    >
      {(desc) => (
        <markdown
          syntaxStyle={syntax}
          conceal={false}
          content={`# ${props.summary.displayName}\n\n${desc()}\n`}
        />
      )}
    </Show>
  )
}

function PolicyJson(props: {
  api: TuiPluginApi
  summary: ProjectSummary
  content?: string
  pending?: boolean
  error?: string
}) {
  const syntax = useNeutralSyntax()
  if (props.error !== undefined) return <ErrorView api={props.api} error={props.error} label="policy.json" />
  if (props.pending) return <Loading api={props.api} label="policy.json" />
  if (props.content !== undefined) return <code syntaxStyle={syntax} content={props.content} filetype="json" />
  const payload = JSON.stringify(
    {
      schemaVersion: 1,
      projectKey: props.summary.projectKey,
      trust: props.summary.trust,
      sensitivePaths: trustDefaults(props.summary.trust),
    },
    null,
    2,
  )
  return <code syntaxStyle={syntax} content={payload} filetype="json" />
}

function useNeutralSyntax() {
  const syntax = SyntaxStyle.create(useRenderer().nativeScene)
  onCleanup(() => syntax.destroy())
  return syntax
}

function JournalTab(props: {
  api: TuiPluginApi
  journal?: JournalResponse
  error?: string
  pending?: boolean
  onRetry?: () => void
}) {
  return (
    <Switch>
      <Match when={props.error !== undefined}>
        <ErrorView api={props.api} error={props.error} label="journal" retry={props.onRetry} />
      </Match>
      <Match when={props.pending}>
        <Loading api={props.api} label="journal" />
      </Match>
      <Match when={props.journal}>
        {(j) => (
          <box flexGrow={1} minHeight={0} flexDirection="column">
            <text fg={props.api.theme.current.primary}>
              {j().header.displayName} · {j().entries.length} entries
            </text>
            <For each={j().entries.slice(0, 20)}>
              {(entry) => (
                <text fg={props.api.theme.current.text}>
                  {new Date(entry.timestamp).toLocaleString()} {entry.author}: {entry.preview}
                </text>
              )}
            </For>
          </box>
        )}
      </Match>
    </Switch>
  )
}

function trustDefaults(trust: ProjectSummary["trust"]): string[] {
  if (trust === "minimal") return [".env", ".env.*", "*.key", "*.pem", ".positronic/journal/**"]
  if (trust === "default") return [".env", ".env.*"]
  return []
}
