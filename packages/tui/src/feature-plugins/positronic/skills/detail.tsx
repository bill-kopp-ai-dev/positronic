/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { SyntaxStyle, TextAttributes } from "@opentui/core"
import { Match, Show, Switch } from "solid-js"
import { Divider, KeyChip, SectionHeader } from "../projects/chrome"
import { Loading, ErrorView } from "./loading"
import type { DetailTab, ProposalInspectResponse, SkillFile } from "./types"

const NEUTRAL_SYNTAX = SyntaxStyle.create()

export type SkillDetailProps = {
  api: TuiPluginApi
  file?: SkillFile
  filePending?: boolean
  fileError?: string
  proposal?: ProposalInspectResponse
  proposalPending?: boolean
  proposalError?: string
  detailTab: DetailTab
  onDetailTabChange: (next: DetailTab) => void
  onRetryFile?: () => void
  onRetryProposal?: () => void
}

/**
 * `<SkillDetail>` renders the right pane. Two collections:
 *
 *   - a selected **installed skill** (`Global Skill` or `Local Skill`)
 *     with sub-tabs `SKILL.md` / `FRONTMATTER` / `META`;
 *   - a selected **staged proposal** shown as a single panel.
 */
export function SkillDetail(props: SkillDetailProps) {
  return (
    <box data-testid="skills-detail" flexGrow={1} minHeight={0} flexDirection="column">
      <SkillDetailBranch
        api={props.api}
        file={props.file}
        filePending={props.filePending}
        fileError={props.fileError}
        proposal={props.proposal}
        proposalPending={props.proposalPending}
        proposalError={props.proposalError}
        detailTab={props.detailTab}
        onDetailTabChange={props.onDetailTabChange}
        onRetryFile={props.onRetryFile}
        onRetryProposal={props.onRetryProposal}
      />
    </box>
  )
}

/**
 * Branching helper that returns the right element for the current
 * <SkillDetail> state. We use a small helper instead of `<Switch>`
 * because @opentui/solid's reconciler errors out on a `Switch` whose
 * first sibling falls through to an empty branch (orphan text on the
 * test renderer at 80x24).
 */
function SkillDetailBranch(props: SkillDetailProps) {
  if (props.filePending) return <Loading api={props.api} label="SKILL.md" />
  if (props.fileError !== undefined)
    return (
      <ErrorView
        api={props.api}
        error={props.fileError}
        label="SKILL.md"
        retry={props.onRetryFile}
      />
    )
  if (props.file)
    return (
      <InstalledSkill
        api={props.api}
        skill={props.file}
        detailTab={props.detailTab}
        onDetailTabChange={props.onDetailTabChange}
      />
    )
  if (props.proposalPending) return <Loading api={props.api} label="proposal" />
  if (props.proposalError !== undefined)
    return (
      <ErrorView
        api={props.api}
        error={props.proposalError}
        label="proposal"
        retry={props.onRetryProposal}
      />
    )
  if (props.proposal)
    return <ProposalDetail api={props.api} proposal={props.proposal} />
  return (
    <box flexGrow={1} alignItems="center" justifyContent="center">
      <text fg={props.api.theme.current.textMuted}>
        Select a skill or staged proposal.
      </text>
    </box>
  )
}

const DETAIL_TABS: readonly { id: DetailTab; label: string }[] = [
  { id: "skill-md", label: "SKILL.md" },
  { id: "frontmatter", label: "FRONTMATTER" },
  { id: "meta", label: "META" },
]

function DetailTabChip(props: {
  api: TuiPluginApi
  tab: DetailTab
  label: string
  selected: boolean
  onClick: () => void
}) {
  return (
    <box
      data-testid={`skills-detail-tab-${props.tab}`}
      paddingLeft={1}
      paddingRight={1}
      backgroundColor={
        props.selected ? props.api.theme.current.backgroundElement : undefined
      }
      onMouseUp={() => props.onClick()}
    >
      {props.selected ? (
        <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>
          {`▸ ${props.label}`}
        </text>
      ) : (
        <text fg={props.api.theme.current.textMuted}>{props.label}</text>
      )}
    </box>
  )
}

function InstalledSkillBody(props: {
  api: TuiPluginApi
  skill: SkillFile
  detailTab: DetailTab
}) {
  if (props.detailTab === "skill-md") {
    return (
      <box flexGrow={1} minHeight={0} paddingTop={1}>
        <code
          syntaxStyle={NEUTRAL_SYNTAX}
          content={props.skill.content}
          filetype="markdown"
        />
      </box>
    )
  }
  if (props.detailTab === "frontmatter") {
    return <FrontmatterView api={props.api} content={props.skill.content} />
  }
  return (
    <box flexGrow={1} minHeight={0} flexDirection="column" paddingTop={1}>
      <SectionHeader api={props.api} label="IDENTITY" />
      <text>{props.skill.scope === "global" ? "Global Skill" : "Local Skill"}</text>
      <text fg={props.api.theme.current.primary}>{props.skill.name}</text>
      <Show when={props.skill.description}>
        {(desc) => <text fg={props.api.theme.current.textMuted}>description: {desc()}</text>}
      </Show>
      <Divider api={props.api} width={40} />
      <SectionHeader api={props.api} label="META" />
      <text fg={props.api.theme.current.textMuted}>path: {props.skill.path}</text>
      <text fg={props.api.theme.current.textMuted}>mtime: {props.skill.mtime}</text>
      <text fg={props.api.theme.current.textMuted}>size: {props.skill.size} B</text>
    </box>
  )
}

function InstalledSkill(props: {
  api: TuiPluginApi
  skill: SkillFile
  detailTab: DetailTab
  onDetailTabChange: (next: DetailTab) => void
}) {
  return (
    <box flexGrow={1} minHeight={0} flexDirection="column">
      <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.text}>
        {props.skill.scope === "global" ? "Global Skill" : "Local Skill"} · {props.skill.name}
      </text>
      <Show when={props.skill.description}>
        {(desc) => <text fg={props.api.theme.current.textMuted}>{desc()}</text>}
      </Show>
      <text fg={props.api.theme.current.textMuted}>{props.skill.path}</text>
      <box flexShrink={0} flexDirection="row" gap={1} paddingTop={1} paddingBottom={1}>
        <DetailTabChip
          api={props.api}
          tab="skill-md"
          selected={props.detailTab === "skill-md"}
          onClick={() => props.onDetailTabChange("skill-md")}
          label="SKILL.md"
        />
        <DetailTabChip
          api={props.api}
          tab="frontmatter"
          selected={props.detailTab === "frontmatter"}
          onClick={() => props.onDetailTabChange("frontmatter")}
          label="FRONTMATTER"
        />
        <DetailTabChip
          api={props.api}
          tab="meta"
          selected={props.detailTab === "meta"}
          onClick={() => props.onDetailTabChange("meta")}
          label="META"
        />
        <text fg={props.api.theme.current.textMuted}>1/2/3 view</text>
      </box>
      <Divider api={props.api} width={80} />
      <InstalledSkillBody
        api={props.api}
        skill={props.skill}
        detailTab={props.detailTab}
      />
    </box>
  )
}

function ProposalDetail(props: { api: TuiPluginApi; proposal: ProposalInspectResponse }) {
  const isGlobal = (): boolean => props.proposal.scope === "global"
  const hint = (): string =>
    isGlobal()
      ? "Approving a Global proposal requires typing the exact phrase."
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
      <KeyChip api={props.api} label="return approve · x reject" emphasis="muted" />
    </box>
  )
}

function FrontmatterView(props: { api: TuiPluginApi; content: string }) {
  const fm = (): FrontmatterSplit => splitFrontmatter(props.content)
  return (
    <box flexGrow={1} minHeight={0} flexDirection="column" paddingTop={1}>
      <text fg={props.api.theme.current.textMuted}>
        {fm().kind === "ok" ? "(yaml frontmatter)" : "(no frontmatter detected)"}
      </text>
      <Show when={fm().kind === "ok" && (fm() as Extract<FrontmatterSplit, { kind: "ok" }>)}>
        {(split) => (
          <code
            syntaxStyle={NEUTRAL_SYNTAX}
            content={(split() as Extract<FrontmatterSplit, { kind: "ok" }>).yaml}
            filetype="markdown"
          />
        )}
      </Show>
      <Show when={fm().kind === "malformed"}>
        <text fg={props.api.theme.current.warning}>
          frontmatter delimiters were found but the closing marker is missing — showing
          raw content.
        </text>
        <code
          syntaxStyle={NEUTRAL_SYNTAX}
          content={(fm() as Extract<FrontmatterSplit, { kind: "malformed" }>).raw}
          filetype="markdown"
        />
      </Show>
    </box>
  )
}

type FrontmatterSplit =
  | { readonly kind: "ok"; readonly yaml: string; readonly body: string }
  | { readonly kind: "none"; readonly body: string }
  | { readonly kind: "malformed"; readonly raw: string }

/**
 * Naive YAML frontmatter extractor. Only supports the `--- ... ---`
 * leading-delimited form (RFC-style frontmatter used in SKILL.md). When
 * the closing marker is missing we report `malformed` and let the
 * caller decide whether to render the raw chunk.
 */
export function splitFrontmatter(content: string): FrontmatterSplit {
  if (!content.startsWith("---")) return { kind: "none", body: content }
  const trimmed = content.slice(3)
  // Match either `\n---` or `\r\n---` for Windows line endings.
  const closeLf = trimmed.indexOf("\n---")
  const closeCrLf = trimmed.indexOf("\r\n---")
  const close = candidateIndex(closeLf, closeCrLf)
  if (close < 0) return { kind: "malformed", raw: content }
  const isCrLf = close === closeCrLf
  const yaml = trimmed.slice(0, close).replace(/^\r?\n/, "")
  // Skip the closing CRLF separator plus the `---` marker so the body
  // starts at the first content character.
  const offset = isCrLf ? 6 : 5
  const body = trimmed.slice(close + offset).replace(/^\r?\n/, "")
  return { kind: "ok", yaml, body }
}

function candidateIndex(a: number, b: number): number {
  if (a < 0) return b
  if (b < 0) return a
  return a < b ? a : b
}
