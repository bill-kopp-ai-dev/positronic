/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { SyntaxStyle } from "@opentui/core"
import { Match, Show, Switch } from "solid-js"
import { Loading, ErrorView } from "./loading"
import type { ProposalInspectResponse, SkillFile } from "./types"

const NEUTRAL_SYNTAX = SyntaxStyle.create()

export type SkillDetailProps = {
  api: TuiPluginApi
  /** Loaded SKILL.md content (global or local). */
  file?: SkillFile
  filePending?: boolean
  fileError?: string
  /** Optional selected proposal when the staging tab is active. */
  proposal?: ProposalInspectResponse
  proposalPending?: boolean
  proposalError?: string
  onRetryFile?: () => void
  onRetryProposal?: () => void
}

/**
 * `<SkillDetail>` renders the right pane. It handles three cases:
 *   - a selected **installed skill** (`Global Skill` or `Local Skill`)
 *     showing YAML frontmatter + body;
 *   - a selected **staged proposal** showing the proposed content plus
 *     the operator controls (approve/reject);
 *   - the empty state.
 */
export function SkillDetail(props: SkillDetailProps) {
  return (
    <box data-testid="skills-detail" flexGrow={1} minHeight={0} flexDirection="column">
      <Switch>
        <Match when={props.filePending}>
          <Loading api={props.api} label="SKILL.md" />
        </Match>
        <Match when={props.fileError !== undefined}>
          <ErrorView api={props.api} error={props.fileError} label="SKILL.md" retry={props.onRetryFile} />
        </Match>
        <Match when={props.file}>
          {(f) => (
            <Show when={f()}>
              {(skill) => <InstalledSkill api={props.api} skill={skill()} />}
            </Show>
          )}
        </Match>
        <Match when={props.proposalPending}>
          <Loading api={props.api} label="proposal" />
        </Match>
        <Match when={props.proposalError !== undefined}>
          <ErrorView api={props.api} error={props.proposalError} label="proposal" retry={props.onRetryProposal} />
        </Match>
        <Match when={props.proposal}>
          {(p) => (
            <Show when={p()}>
              {(proposal) => <ProposalDetail api={props.api} proposal={proposal()} />}
            </Show>
          )}
        </Match>
        <Match when={true}>
          <box flexGrow={1} alignItems="center" justifyContent="center">
            <text fg={props.api.theme.current.textMuted}>Select a skill or staged proposal.</text>
          </box>
        </Match>
      </Switch>
    </box>
  )
}

function InstalledSkill(props: { api: TuiPluginApi; skill: SkillFile }) {
  return (
    <box flexGrow={1} minHeight={0} flexDirection="column">
      <text attributes={1 as unknown as number} fg={props.api.theme.current.text}>
        {props.skill.scope === "global" ? "Global Skill" : "Local Skill"} · {props.skill.name}
      </text>
      <Show when={props.skill.description}>
        {(desc) => <text fg={props.api.theme.current.textMuted}>{desc()}</text>}
      </Show>
      <text fg={props.api.theme.current.textMuted}>{props.skill.path}</text>
      <box flexGrow={1} minHeight={0} paddingTop={1}>
        <code syntaxStyle={NEUTRAL_SYNTAX} content={props.skill.content} filetype="markdown" />
      </box>
    </box>
  )
}

function ProposalDetail(props: { api: TuiPluginApi; proposal: ProposalInspectResponse }) {
  const isGlobal = (): boolean => props.proposal.scope === "global"
  const hint = (): string =>
    isGlobal()
      ? "Approving a Global proposal requires --i-understand-this-is-global."
      : "Local proposal — approving will publish into this project."
  return (
    <box flexGrow={1} minHeight={0} flexDirection="column">
      <text fg={props.api.theme.current.primary}>
        {props.proposal.scopeLabel} · {props.proposal.operation} · {props.proposal.status}
      </text>
      <text fg={props.api.theme.current.textMuted}>by {props.proposal.agentID}</text>
      <text fg={props.api.theme.current.textMuted}>{hint()}</text>
      <box flexGrow={1} minHeight={0} paddingTop={1}>
        <code syntaxStyle={NEUTRAL_SYNTAX} content={props.proposal.content} filetype="markdown" />
      </box>
    </box>
  )
}
