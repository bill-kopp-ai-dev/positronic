/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { SyntaxStyle, TextAttributes } from "@opentui/core"
import { useRenderer } from "@opentui/solid"
import { onCleanup, Show } from "solid-js"
import { Card, KeyChip } from "../projects/chrome"
import { ContentPanel, EmptyState, OperationBadge, ScopeBadge } from "./chrome"
import { Loading, ErrorView } from "./loading"
import type { DetailTab, ProposalInspectResponse, SkillFile } from "./types"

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
  focused?: boolean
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
        focused={props.focused}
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
    return <ErrorView api={props.api} error={props.fileError} label="SKILL.md" retry={props.onRetryFile} />
  if (props.file)
    return (
      <InstalledSkill
        api={props.api}
        skill={props.file}
        detailTab={props.detailTab}
        onDetailTabChange={props.onDetailTabChange}
        focused={props.focused}
      />
    )
  if (props.proposalPending) return <Loading api={props.api} label="proposal" />
  if (props.proposalError !== undefined)
    return <ErrorView api={props.api} error={props.proposalError} label="proposal" retry={props.onRetryProposal} />
  if (props.proposal) return <ProposalDetail api={props.api} proposal={props.proposal} focused={props.focused} />
  return <EmptyState api={props.api} title="No skill selected" description="↑/↓ choose · ↵ open details" />
}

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
      backgroundColor={props.selected ? props.api.theme.current.backgroundElement : undefined}
      onMouseUp={() => props.onClick()}
    >
      <text
        attributes={props.selected ? TextAttributes.BOLD : undefined}
        fg={props.selected ? props.api.theme.current.primary : props.api.theme.current.textMuted}
      >
        {`${props.selected ? "▸ " : ""}${props.label}`}
      </text>
    </box>
  )
}

function InstalledSkillBody(props: { api: TuiPluginApi; skill: SkillFile; detailTab: DetailTab }) {
  const syntax = useNeutralSyntax()
  if (props.detailTab === "skill-md") {
    return (
      <ContentPanel api={props.api} title="CONTENT">
        <code syntaxStyle={syntax} content={props.skill.content} filetype="markdown" />
      </ContentPanel>
    )
  }
  if (props.detailTab === "frontmatter") {
    return <FrontmatterView api={props.api} content={props.skill.content} />
  }
  return <SkillMeta api={props.api} skill={props.skill} />
}

function InstalledSkill(props: {
  api: TuiPluginApi
  skill: SkillFile
  detailTab: DetailTab
  onDetailTabChange: (next: DetailTab) => void
  focused?: boolean
}) {
  return (
    <box flexGrow={1} minHeight={0} flexDirection="column">
      <ObjectHeader api={props.api} skill={props.skill} focused={props.focused ?? false} />
      <box
        flexShrink={0}
        flexDirection="row"
        gap={1}
        paddingTop={1}
        paddingBottom={1}
        paddingLeft={1}
        border={["bottom"]}
        borderColor={props.api.theme.current.borderActive ?? props.api.theme.current.primary}
        backgroundColor={props.api.theme.current.backgroundPanel}
      >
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
      <InstalledSkillBody api={props.api} skill={props.skill} detailTab={props.detailTab} />
    </box>
  )
}

function ObjectHeader(props: { api: TuiPluginApi; skill: SkillFile; focused: boolean }) {
  return (
    <box
      flexShrink={0}
      flexDirection="column"
      paddingLeft={1}
      paddingRight={1}
      paddingBottom={1}
      border={["bottom"]}
      borderColor={
        props.focused
          ? props.api.theme.current.primary
          : (props.api.theme.current.borderSubtle ?? props.api.theme.current.textMuted)
      }
    >
      <box flexDirection="row" justifyContent="space-between">
        <box flexDirection="row">
          <ScopeBadge api={props.api} scope={props.skill.scope} compact />
          <text> </text>
          <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>
            {props.skill.name}
          </text>
        </box>
        <box flexDirection="row">
          <ScopeBadge api={props.api} scope={props.skill.scope} />
          <text fg={props.api.theme.current.textMuted}>{` SKILL · ${props.skill.size} B`}</text>
        </box>
      </box>
      <Show
        when={props.skill.description}
        fallback={<text fg={props.api.theme.current.textMuted}>No description.</text>}
      >
        {(description) => <text fg={props.api.theme.current.textMuted}>{description()}</text>}
      </Show>
      <text fg={props.api.theme.current.textMuted}>{`modified ${formatDate(props.skill.mtime)}`}</text>
    </box>
  )
}

function SkillMeta(props: { api: TuiPluginApi; skill: SkillFile }) {
  return (
    <scrollbox flexGrow={1} minHeight={0} paddingTop={1} verticalScrollbarOptions={{ visible: false }}>
      <Card api={props.api} tone="info" title="identity">
        <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>
          {props.skill.name}
        </text>
        <text>{props.skill.scope === "global" ? "Global Skill" : "Local Skill"}</text>
        <text fg={props.api.theme.current.textMuted}>{props.skill.description ?? "No description."}</text>
      </Card>
      <Card api={props.api} tone="muted" title="location">
        <text fg={props.api.theme.current.textMuted}>{props.skill.path}</text>
      </Card>
      <Card api={props.api} tone="muted" title="file">
        <text>{`size     ${props.skill.size} B`}</text>
        <text>{`modified ${formatDate(props.skill.mtime)}`}</text>
        <text fg={props.api.theme.current.textMuted}>{`mtime    ${props.skill.mtime}`}</text>
      </Card>
    </scrollbox>
  )
}

function ProposalDetail(props: {
  api: TuiPluginApi
  proposal: ProposalInspectResponse | undefined
  focused?: boolean
}) {
  const syntax = useNeutralSyntax()
  // `proposal` can briefly be `undefined` while the parent clears the
  // detail (e.g. selection moved to a different item). Render nothing
  // in that window so we never read `.content` on `undefined`.
  const view = (): ProposalInspectResponse | undefined => props.proposal
  const isGlobal = (): boolean => view()?.scope === "global"
  const hint = (): string =>
    isGlobal()
      ? "Approving a Global proposal requires typing the exact phrase."
      : "Local proposal — approving will publish into this project."
  return (
    <Show when={view()}>
      {(proposal) => (
        <box flexGrow={1} minHeight={0} flexDirection="column">
          <box
            flexShrink={0}
            flexDirection="column"
            paddingLeft={1}
            paddingRight={1}
            paddingBottom={1}
            border={["bottom"]}
            borderColor={
              props.focused
                ? props.api.theme.current.primary
                : (props.api.theme.current.borderSubtle ?? props.api.theme.current.textMuted)
            }
          >
            <box flexDirection="row" justifyContent="space-between">
              <box flexDirection="row">
                <OperationBadge api={props.api} operation={proposal().operation} compact />
                <text> </text>
                <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>
                  {proposal().name}
                </text>
              </box>
              <box flexDirection="row">
                <OperationBadge api={props.api} operation={proposal().operation} />
                <text fg={props.api.theme.current.textMuted}> · </text>
                <ScopeBadge api={props.api} scope={proposal().scope === "global" ? "global" : "local"} />
              </box>
            </box>
            <text fg={props.api.theme.current.textMuted}>{`proposed by ${proposal().agentID}`}</text>
            <Show when={proposal().description}>
              {(description) => <text fg={props.api.theme.current.textMuted}>{description()}</text>}
            </Show>
          </box>
          <box flexShrink={0} paddingTop={1}>
            <Card
              api={props.api}
              tone={proposal().operation === "delete" ? "danger" : isGlobal() ? "warn" : "info"}
              title={proposal().operation === "delete" ? "destructive change" : "review required"}
            >
              <text>{hint()}</text>
              <Show when={isGlobal()}>
                <text fg={props.api.theme.current.textMuted}>
                  {`phrase: ${proposal().operation} global skill ${proposal().name}`}
                </text>
              </Show>
            </Card>
          </box>
          <ContentPanel
            api={props.api}
            title="PROPOSED CONTENT"
            tone={proposal().operation === "delete" ? "danger" : "info"}
          >
            <code syntaxStyle={syntax} content={proposal().content} filetype="markdown" />
          </ContentPanel>
          <box flexShrink={0} flexDirection="row" gap={1} paddingTop={1}>
            <KeyChip api={props.api} label="a approve" emphasis="primary" />
            <KeyChip api={props.api} label="x reject" />
            <KeyChip api={props.api} label="esc back" />
          </box>
        </box>
      )}
    </Show>
  )
}

function FrontmatterView(props: { api: TuiPluginApi; content: string }) {
  const syntax = useNeutralSyntax()
  const fm = (): FrontmatterSplit => splitFrontmatter(props.content)
  return (
    <ContentPanel api={props.api} title="YAML FRONTMATTER" tone={fm().kind === "malformed" ? "warn" : "muted"}>
      <Show when={fm().kind === "ok" ? fm() : null}>
        {(split) => (
          <code
            syntaxStyle={syntax}
            content={(split() as Extract<FrontmatterSplit, { kind: "ok" }>).yaml}
            filetype="markdown"
          />
        )}
      </Show>
      <Show when={fm().kind === "malformed" ? fm() : null}>
        {(split) => (
          <>
            <text fg={props.api.theme.current.warning}>
              frontmatter delimiters were found but the closing marker is missing — showing raw content.
            </text>
            <code
              syntaxStyle={syntax}
              content={(split() as Extract<FrontmatterSplit, { kind: "malformed" }>).raw}
              filetype="markdown"
            />
          </>
        )}
      </Show>
      <Show when={fm().kind === "none"}>
        <text fg={props.api.theme.current.textMuted}>No frontmatter detected.</text>
      </Show>
    </ContentPanel>
  )
}

function useNeutralSyntax() {
  const syntax = SyntaxStyle.create(useRenderer().nativeScene)
  onCleanup(() => syntax.destroy())
  return syntax
}

function formatDate(timestamp: number): string {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return String(timestamp)
  return date.toISOString().slice(0, 10)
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
  const opening = content.startsWith("---\r\n") ? 5 : content.startsWith("---\n") ? 4 : 0
  if (!opening) return { kind: "none", body: content }
  const remainder = content.slice(opening)
  // A delimiter has to occupy its entire line. Treating `---note` as a
  // marker would hide valid markdown body text in the FRONTMATTER tab.
  const close = /(?:^|\r?\n)---(?:\r?\n|$)/.exec(remainder)
  if (!close || close.index === undefined) return { kind: "malformed", raw: content }
  const yaml = remainder.slice(0, close.index)
  const body = remainder.slice(close.index + close[0].length).replace(/^\r?\n/, "")
  return { kind: "ok", yaml, body }
}
