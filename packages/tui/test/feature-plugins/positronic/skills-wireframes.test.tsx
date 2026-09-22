/** @jsxImportSource @opentui/solid */
import { describe, expect, test } from "bun:test"
import { testRender, type JSX } from "@opentui/solid"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { SkillBrowse } from "../../../src/feature-plugins/positronic/skills/browse"
import { ConfirmGlobal, ConfirmReject } from "../../../src/feature-plugins/positronic/skills/confirm"
import { SkillDetail } from "../../../src/feature-plugins/positronic/skills/detail"
import { EditSkill, type EditStatus } from "../../../src/feature-plugins/positronic/skills/edit"
import { SkillFilter } from "../../../src/feature-plugins/positronic/skills/filter"
import { Loading, ErrorView } from "../../../src/feature-plugins/positronic/skills/loading"
import { SkillTabs } from "../../../src/feature-plugins/positronic/skills/tabs"
import type { ProposalSummary, SkillFile, SkillSummary } from "../../../src/feature-plugins/positronic/skills/types"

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

async function frameOf(node: () => JSX.Element): Promise<string> {
  const api = buildApi()
  const app = await testRender(() => <box width={WIDTH} height={HEIGHT}>{node()}</box>, {
    width: WIDTH,
    height: HEIGHT,
  })
  try {
    await app.renderOnce()
    return app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
  } finally {
    app.renderer.destroy()
  }
}

describe("Skills TUI wireframes (80x24)", () => {
  test("browse empty", async () => {
    const api = buildApi()
    const frame = await frameOf(() => (
      <SkillBrowse api={api} items={[]} selectedIndex={0} />
    ))
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("No skills found.")
  })

  test("browse global+local skills", async () => {
    const api = buildApi()
    const frame = await frameOf(() => (
      <SkillBrowse api={api} items={[skillGlobal, skillLocal]} selectedIndex={0} />
    ))
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("G release-notes")
    expect(frame).toContain("L project-guide")
  })

  test("browse staging proposals", async () => {
    const api = buildApi()
    const frame = await frameOf(() => (
      <SkillBrowse
        api={api}
        items={[proposalStaged, { ...proposalStaged, id: "prop-2", operation: "delete" }]}
        selectedIndex={0}
      />
    ))
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("staged release-notes")
    expect(frame).toContain("delete")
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
    expect(frame).toContain("filter:")
  })

  test("detail global skill", async () => {
    const api = buildApi()
    const frame = await frameOf(() => <SkillDetail api={api} file={skillFileGlobal} />)
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("Global Skill · release-notes")
  })

  test("detail local skill", async () => {
    const api = buildApi()
    const frame = await frameOf(() => <SkillDetail api={api} file={skillFileLocal} />)
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("Local Skill · project-guide")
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
    expect(frame).toContain("staging (3)")
    expect(frame).toContain("global (1)")
    expect(frame).toContain("local (1)")
    expect(frame).toContain("enter approve")
  })

  test("confirm-global idle (delete global release-notes)", async () => {
    const api = buildApi()
    const frame = await frameOf(() => (
      <ConfirmGlobal
        api={api}
        operation="delete"
        name="release-notes"
        phrase="delete global skill release-notes"
        input=""
        onInputChange={() => {}}
        status="idle"
      />
    ))
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("Confirm global mutation: delete release-notes")
    expect(frame).toContain("delete global skill release-notes")
  })

  test("confirm-global error (phrase mismatch)", async () => {
    const api = buildApi()
    const frame = await frameOf(() => (
      <ConfirmGlobal
        api={api}
        operation="delete"
        name="release-notes"
        phrase="delete global skill release-notes"
        input="delete global skill RELEASE-NOTES"
        onInputChange={() => {}}
        status="error"
        errorMessage="Phrase must match exactly: delete global skill release-notes"
      />
    ))
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("Phrase must match exactly")
  })

  test("confirm-reject idle", async () => {
    const api = buildApi()
    const frame = await frameOf(() => (
      <ConfirmReject
        api={api}
        proposalName="release-notes"
        reason=""
        onReasonChange={() => {}}
        status="idle"
      />
    ))
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("Reject proposal release-notes")
  })

  test("edit-skill idle (local)", async () => {
    const api = buildApi()
    const status: EditStatus = { _tag: "idle" }
    const frame = await frameOf(() => (
      <EditSkill api={api} scope="local" skill={skillFileLocal} status={status} />
    ))
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("Local Skill (edit in place): project-guide")
  })

  test("edit-skill loading (waiting for $EDITOR)", async () => {
    const api = buildApi()
    const status: EditStatus = { _tag: "loading", tmpfile: "/tmp/skill-edit-1234.md" }
    const frame = await frameOf(() => (
      <EditSkill api={api} scope="local" skill={skillFileLocal} status={status} />
    ))
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("waiting for $EDITOR exit on /tmp/skill-edit-1234.md")
  })

  test("edit-skill ok (local)", async () => {
    const api = buildApi()
    const status: EditStatus = { _tag: "ok", operation: "edit-local" }
    const frame = await frameOf(() => (
      <EditSkill api={api} scope="local" skill={skillFileLocal} status={status} />
    ))
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("saved.")
  })

  test("edit-skill no-editor", async () => {
    const api = buildApi()
    const status: EditStatus = {
      _tag: "no-editor",
      message: "$EDITOR is not configured. Set EDITOR to enable in-place editing.",
    }
    const frame = await frameOf(() => (
      <EditSkill api={api} scope="local" skill={skillFileLocal} status={status} />
    ))
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("$EDITOR is not configured")
  })

  test("edit-skill stage-update-global ok", async () => {
    const api = buildApi()
    const status: EditStatus = { _tag: "ok", operation: "stage-update-global" }
    const frame = await frameOf(() => (
      <EditSkill api={api} scope="global" skill={skillFileGlobal} status={status} />
    ))
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("Global Skill (stage update): release-notes")
    expect(frame).toContain("update proposal staged")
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
})
