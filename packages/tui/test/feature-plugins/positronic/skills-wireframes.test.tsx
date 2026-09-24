/** @jsxImportSource @opentui/solid */
import { describe, expect, test } from "bun:test"
import { testRender, type JSX } from "@opentui/solid"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { SkillBrowse } from "../../../src/feature-plugins/positronic/skills/browse"
import { ConfirmReject, ConfirmTypedPhrase } from "../../../src/feature-plugins/positronic/skills/confirm"
import { SkillDetail } from "../../../src/feature-plugins/positronic/skills/detail"
import { EditInstalledSkill as EditSkill, type EditStatus } from "../../../src/feature-plugins/positronic/skills/edit"
import { SkillFilter } from "../../../src/feature-plugins/positronic/skills/filter"
import { Loading, ErrorView } from "../../../src/feature-plugins/positronic/skills/loading"
import { SkillTabs } from "../../../src/feature-plugins/positronic/skills/tabs"
import type {
  ProposalInspectResponse,
  ProposalSummary,
  SkillFile,
  SkillSummary,
} from "../../../src/feature-plugins/positronic/skills/types"
import type { ConfirmationIntent } from "../../../src/feature-plugins/positronic/skills/actions"

const baseTheme = {
  text: "#ffffff",
  textMuted: "#888888",
  primary: "#00ffff",
  secondary: "#ff00ff",
  accent: "#ffff00",
  error: "#ff0000",
  warning: "#ffaa00",
  success: "#00ff00",
  info: "#0000ff",
  selectedListItemText: "#ffffff",
  background: "#000000",
  backgroundPanel: "#111111",
  backgroundElement: "#222222",
  backgroundMenu: "#333333",
  border: "#444444",
  borderActive: "#aaaaaa",
  borderSubtle: "#333333",
  diffAdded: "#00ff00",
  diffRemoved: "#ff0000",
  diffContext: "#888888",
  diffHunkHeader: "#aaaaaa",
  diffHighlightAdded: "#aaffaa",
  diffHighlightRemoved: "#ffaaaa",
  diffAddedBg: "#003300",
  diffRemovedBg: "#330000",
  diffContextBg: "#111111",
  diffLineNumber: "#666666",
  diffAddedLineNumberBg: "#004400",
  diffRemovedLineNumberBg: "#440000",
  markdownText: "#ffffff",
  markdownHeading: "#00ffff",
  markdownLink: "#0000ff",
  markdownLinkText: "#8888ff",
  markdownCode: "#ff00ff",
  markdownBlockQuote: "#888888",
  markdownEmph: "#ffff00",
  markdownStrong: "#ffffff",
  markdownHorizontalRule: "#888888",
  markdownListItem: "#ffffff",
}

function buildApi(): TuiPluginApi {
  return {
    theme: { current: baseTheme },
    renderer: {} as never,
    request: async () =>
      new Response(JSON.stringify({}), { status: 200, headers: { "content-type": "application/json" } }),
  } as unknown as TuiPluginApi
}

const WIDTH = 80
const HEIGHT = 24

const skillGlobal: SkillSummary = {
  name: "release-notes",
  scope: "global",
  path: "/home/bill/.positronic/global-skills/release-notes/SKILL.md",
  description: "Generates weekly release notes for the alternative-positronic project.",
  size: 1234,
  mtime: 1_700_000_000_000,
}

const skillLocal: SkillSummary = {
  name: "project-guide",
  scope: "local",
  path: "/home/bill/Projects/alternative-positronic/.positronic/skills/project-guide/SKILL.md",
  description: "Project bootstrap guide.",
  size: 987,
  mtime: 1_700_000_000_000,
}

const skillFileGlobal: SkillFile = {
  ...skillGlobal,
  content: "---\nname: release-notes\ndescription: weekly release notes\n---\n\n# release-notes\n",
}

const skillFileLocal: SkillFile = {
  ...skillLocal,
  content: "---\nname: project-guide\ndescription: project bootstrap guide\n---\n\n# project-guide\n",
}

const proposalStaged: ProposalSummary = {
  id: "prop-1",
  agentID: "agent-1",
  name: "release-notes",
  scope: "global",
  scopeLabel: "Global Skill",
  status: "staged",
  operation: "update",
  createdAt: "2026-09-22T03:04:05.000Z",
}

async function frameOf(node: () => JSX.Element, width = WIDTH, height = HEIGHT): Promise<string> {
  const app = await testRender(
    () => (
      <box width={width} height={height}>
        {node()}
      </box>
    ),
    {
      width,
      height,
    },
  )
  try {
    await app.renderOnce()
    return app
      .captureCharFrame()
      .replaceAll(/[ \t]+$/gm, "")
      .trimEnd()
  } finally {
    app.renderer.destroy()
  }
}

describe("Skills TUI wireframes (80x24)", () => {
  test("browse empty", async () => {
    const api = buildApi()
    const frame = await frameOf(() => <SkillBrowse api={api} items={[]} selectedIndex={0} />)
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("No skills")
    expect(frame).toContain("Nothing to show")
  })

  test("browse global+local skills", async () => {
    const api = buildApi()
    const frame = await frameOf(() => <SkillBrowse api={api} items={[skillGlobal, skillLocal]} selectedIndex={0} />)
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("G release-notes")
    expect(frame).toContain("L project-guide")
  })

  test("browse staging proposals grouped by scope", async () => {
    const api = buildApi()
    const frame = await frameOf(() => (
      <SkillBrowse
        api={api}
        items={[
          proposalStaged,
          { ...proposalStaged, id: "prop-2", operation: "delete" },
          {
            ...proposalStaged,
            id: "prop-3",
            scope: "project",
            name: "project-guide",
            operation: "create",
            scopeLabel: "Local Skill",
          },
        ]}
        selectedIndex={0}
        groupByScope
      />
    ))
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("GLOBAL SKILL")
    expect(frame).toContain("LOCAL SKILL")
  })

  test("filter input rendered", async () => {
    const api = buildApi()
    const frame = await frameOf(() => (
      <SkillFilter
        api={api}
        items={[skillGlobal, skillLocal]}
        filterText="rel"
        selectedIndex={0}
        onFilterChange={() => {}}
      />
    ))
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("/ rel")
  })

  test("detail global skill — SKILL.md sub-tab default", async () => {
    const api = buildApi()
    const frame = await frameOf(() => (
      <SkillDetail api={api} file={skillFileGlobal} detailTab="skill-md" onDetailTabChange={() => {}} />
    ))
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("G release-notes")
    expect(frame).toContain("GLOBAL SKILL")
    expect(frame).toContain("CONTENT")
  })

  test("detail local skill — META sub-tab", async () => {
    const api = buildApi()
    const frame = await frameOf(() => (
      <SkillDetail api={api} file={skillFileLocal} detailTab="meta" onDetailTabChange={() => {}} />
    ))
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("L project-guide")
    expect(frame).toContain("LOCAL SKILL")
    expect(frame).toContain("LOCATION")
  })

  test("tabs bar with three counters", async () => {
    const api = buildApi()
    const frame = await frameOf(() => (
      <SkillTabs
        api={api}
        active="staging"
        onSelect={() => {}}
        proposalCount={3}
        globalSkills={[skillGlobal]}
        localSkills={[skillLocal]}
      />
    ))
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("STAGING 3")
    expect(frame).toContain("GLOBAL 1")
    expect(frame).toContain("LOCAL 1")
  })

  test("confirm-typed-phrase idle (delete global release-notes)", async () => {
    const api = buildApi()
    const intent: ConfirmationIntent = {
      kind: "global",
      operation: "delete",
      name: "release-notes",
      source: "installed",
    }
    const frame = await frameOf(() => (
      <ConfirmTypedPhrase
        api={api}
        intent={intent}
        phrase="delete global skill release-notes"
        input=""
        onInputChange={() => {}}
        status="idle"
      />
    ))
    expect(frame).toMatchSnapshot()
    expect(frame).toContain('delete global skill "release-notes"')
    expect(frame).toContain("delete global skill release-notes")
  })

  test("confirm-typed-phrase delete-local (rm-I)", async () => {
    const api = buildApi()
    const intent: ConfirmationIntent = {
      kind: "delete-local",
      name: "project-guide",
    }
    const frame = await frameOf(() => (
      <ConfirmTypedPhrase
        api={api}
        intent={intent}
        phrase="project-guide"
        input=""
        onInputChange={() => {}}
        status="idle"
      />
    ))
    expect(frame).toMatchSnapshot()
    expect(frame).toContain('Delete local skill "project-guide"')
  })

  test("confirm-reject idle", async () => {
    const api = buildApi()
    const frame = await frameOf(() => (
      <ConfirmReject api={api} proposalName="release-notes" reason="" onReasonChange={() => {}} status="idle" />
    ))
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("Reject proposal release-notes")
  })

  test("edit-skill idle (local)", async () => {
    const api = buildApi()
    const status: EditStatus = { _tag: "idle" }
    const frame = await frameOf(() => <EditSkill api={api} scope="local" skill={skillFileLocal} status={status} />)
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("L project-guide")
    expect(frame).toContain("Local Skill (edit in place)")
  })

  test("edit-skill conflict shows current + draft", async () => {
    const api = buildApi()
    const status: EditStatus = {
      _tag: "conflict",
      current: { ...skillFileLocal, content: "server version", mtime: 2 },
      draft: "draft version",
      strategy: "initial",
    }
    const frame = await frameOf(() => <EditSkill api={api} scope="local" skill={skillFileLocal} status={status} />)
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("The skill file changed on disk")
    expect(frame).toContain("y reload · n keep my draft · esc cancel")
  })

  test("edit-skill no-editor", async () => {
    const api = buildApi()
    const status: EditStatus = {
      _tag: "no-editor",
      message: "$EDITOR is not configured. Set EDITOR to enable in-place editing.",
    }
    const frame = await frameOf(() => <EditSkill api={api} scope="local" skill={skillFileLocal} status={status} />)
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("$EDITOR is not configured")
  })

  test("edit-skill stage-update-global ok", async () => {
    const api = buildApi()
    const status: EditStatus = { _tag: "ok", operation: "stage-update-global" }
    const frame = await frameOf(() => <EditSkill api={api} scope="global" skill={skillFileGlobal} status={status} />)
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("G release-notes")
    expect(frame).toContain("Global Skill (stage update)")
    expect(frame).toContain("Update proposal staged")
  })

  test("loading label", async () => {
    const api = buildApi()
    const frame = await frameOf(() => <Loading api={api} label="skills" />)
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("loading skills...")
  })

  test("error view", async () => {
    const api = buildApi()
    const frame = await frameOf(() => (
      <ErrorView api={api} error={new Error("network unreachable")} label="skills" retry={() => {}} />
    ))
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("unable to load skills: network unreachable")
    expect(frame).toContain("[r retry]")
  })

  test("wide staging layout uses a compact navigation rail and structured proposal detail", async () => {
    const api = buildApi()
    const proposal: ProposalInspectResponse = {
      ...proposalStaged,
      description: "Refresh the release workflow.",
      content: "---\nname: release-notes\ndescription: weekly releases\n---\n\n# Release notes\n",
    }
    const frame = await frameOf(
      () => (
        <box flexGrow={1} minHeight={0} flexDirection="row">
          <box
            width={42}
            minWidth={34}
            maxWidth={48}
            flexDirection="column"
            paddingRight={1}
            border={["right"]}
            borderColor={api.theme.current.primary}
            backgroundColor={api.theme.current.backgroundPanel}
          >
            <SkillTabs
              api={api}
              active="staging"
              onSelect={() => {}}
              proposalCount={1}
              globalSkills={[skillGlobal]}
              localSkills={[skillLocal]}
            />
            <SkillBrowse api={api} items={[proposalStaged]} selectedIndex={0} groupByScope focused />
          </box>
          <box flexGrow={1} minWidth={0} flexDirection="column" paddingLeft={2}>
            <SkillDetail api={api} proposal={proposal} detailTab="skill-md" onDetailTabChange={() => {}} focused />
          </box>
        </box>
      ),
      120,
      36,
    )
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("▸ STAGING 1")
    expect(frame).toContain("┃ ~ release-notes")
    expect(frame).toContain("REVIEW REQUIRED")
    expect(frame).toContain("PROPOSED CONTENT")
    expect(frame).toContain("phrase: update global skill release-notes")
  })
})
