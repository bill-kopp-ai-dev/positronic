/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { SyntaxStyle } from "@opentui/core"
import { For, Match, Show, Switch } from "solid-js"
import type { JournalResponse, ProjectSummary } from "./types"
import { Loading, ErrorView } from "./loading"

// A neutral syntax style is enough for the right-pane previews; the
// markdown / code blocks never overlap with the editor buffer.
const NEUTRAL_SYNTAX = SyntaxStyle.create()

export const PROJECT_TABS = ["PROJECT.md", "policy.json", "journal"] as const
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
  policyContent?: string
  policyLoading?: boolean
  policyError?: string
}

/**
 * `<ProjectTabs>` renders the three horizontal sub-tabs
 * (`PROJECT.md` / `policy.json` / `journal`) along with the content
 * for the active tab. `PROJECT.md` is a markdown rendering with a
 * description fallback (the server does not yet return the file body),
 * `policy.json` is a JSON syntax-highlighted block, and `journal`
 * reuses the read-only `JournalResponse` payload.
 *
 * `e` opens the editor for the active tab (via `onEdit`); v1 just
 * surfaces a stub action in the panel — the actual `$EDITOR` flow
 * lands in Épico 8.
 */
export function ProjectTabs(props: ProjectTabsProps) {
  return (
    <box data-testid="project-tabs" flexGrow={1} minHeight={0} flexDirection="column">
      <box data-testid="project-tabs-bar" flexShrink={0} flexDirection="row">
        <For each={PROJECT_TABS}>
          {(tab) => (
            <text
              data-testid={`project-tab-${tab}`}
              fg={tab === props.active ? props.api.theme.current.primary : props.api.theme.current.textMuted}
              onMouseUp={() => props.onSelect(tab)}
            >
              {tab === props.active ? `[ ${tab} ]` : `  ${tab}  `}
            </text>
          )}
        </For>
        <text fg={props.api.theme.current.textMuted}>  (1/2/3 or click)</text>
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
          <Match when={props.active === "journal"}>
            <JournalTab
              api={props.api}
              journal={props.journal}
              error={props.journalError}
              pending={props.journalPending}
              onRetry={props.onJournalRetry}
            />
          </Match>
        </Switch>
      </box>
      <text data-testid="project-tabs-footer" flexShrink={0} fg={props.api.theme.current.textMuted}>
        e edit · 1 PROJECT.md · 2 policy.json · 3 journal
      </text>
    </box>
  )
}

function ProjectMarkdown(props: {
  api: TuiPluginApi
  summary: ProjectSummary
  content?: string
  pending?: boolean
  error?: string
}) {
  if (props.error !== undefined) return <ErrorView api={props.api} error={props.error} label="PROJECT.md" />
  if (props.pending) return <Loading api={props.api} label="PROJECT.md" />
  if (props.content !== undefined) {
    return <markdown syntaxStyle={NEUTRAL_SYNTAX} conceal={false} content={props.content} />
  }
  // The optional fallback keeps the presentation component usable in
  // isolation; the navigator always supplies the endpoint-backed content.
  return (
    <Show
      when={props.summary.description}
      fallback={<text fg="gray">No PROJECT.md description registered.</text>}
    >
      {(desc) => (
        <markdown
          syntaxStyle={NEUTRAL_SYNTAX}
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
  if (props.error !== undefined) return <ErrorView api={props.api} error={props.error} label="policy.json" />
  if (props.pending) return <Loading api={props.api} label="policy.json" />
  if (props.content !== undefined) return <code syntaxStyle={NEUTRAL_SYNTAX} content={props.content} filetype="json" />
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
  return <code syntaxStyle={NEUTRAL_SYNTAX} content={payload} filetype="json" />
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
            <text>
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
