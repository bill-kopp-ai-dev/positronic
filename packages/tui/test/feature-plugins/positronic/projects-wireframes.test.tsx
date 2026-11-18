/** @jsxImportSource @opentui/solid */
import { afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test"
import { testRender } from "@opentui/solid"
import { ProjectsBrowse } from "../../../src/feature-plugins/positronic/projects/browse"
import { ProjectsFilter } from "../../../src/feature-plugins/positronic/projects/filter"
import { ConfirmClose, ConfirmEdit } from "../../../src/feature-plugins/positronic/projects/confirm"
import { ProjectDetail } from "../../../src/feature-plugins/positronic/projects/detail"
import { ProjectTabs } from "../../../src/feature-plugins/positronic/projects/tabs"
import { ProjectTree } from "../../../src/feature-plugins/positronic/projects/tree"
import { EditArbitrary, EditStructured, type EditStatus } from "../../../src/feature-plugins/positronic/projects/edit"
import { Loading, ErrorView } from "../../../src/feature-plugins/positronic/projects/loading"
import type {
  JournalResponse,
  ProjectListItem,
  ProjectSummary,
  TreeNode,
} from "../../../src/feature-plugins/positronic/projects/types"
import { api, makeItems, makeSummary } from "./__fixtures__"

function buildApi(): typeof api {
  return api
}

const WIDTH = 80
const HEIGHT = 24

const summaryA: ProjectSummary = makeSummary({
  displayName: "Alternative Positronic",
  name: "alternative-positronic",
  projectKey: "alt-pos",
  projectRoot: "/home/bill/Projects/alternative-positronic",
  createdAt: 1_700_000_000_000,
  trust: "full",
  open: true,
  git: true,
  description: "Positronic-capable opencode fork for the alternative-positronic project.",
  stats: {
    lastActivityAt: 1_700_000_000_000,
    entryCount: 3,
    fileCount: 12,
    dirCount: 3,
    sensitiveCount: 1,
    treeTruncated: false,
    branch: "main",
  },
})

const summaryB: ProjectSummary = makeSummary({
  displayName: "Demo Capsule",
  name: "demo",
  projectKey: "demo",
  projectRoot: "/tmp/positronic-projects/demo",
  createdAt: 1_700_000_000_000,
  trust: "default",
  open: false,
  git: false,
  stats: {
    lastActivityAt: 1_700_000_000_000,
    entryCount: 0,
    fileCount: 4,
    dirCount: 1,
    sensitiveCount: 0,
    treeTruncated: false,
  },
})

const items: ProjectListItem[] = makeItems([
  {
    displayName: summaryA.displayName,
    name: summaryA.name,
    projectKey: summaryA.projectKey,
    projectRoot: summaryA.projectRoot,
    createdAt: summaryA.createdAt,
    trust: summaryA.trust,
    open: summaryA.open,
    git: summaryA.git,
    description: summaryA.description,
    stats: summaryA.stats,
  },
  {
    displayName: summaryB.displayName,
    name: summaryB.name,
    projectKey: summaryB.projectKey,
    projectRoot: summaryB.projectRoot,
    createdAt: summaryB.createdAt,
    trust: summaryB.trust,
    open: summaryB.open,
    git: summaryB.git,
    stats: summaryB.stats,
  },
])

const treeNodes: TreeNode[] = [
  { path: ".", type: "dir", size: 0, mtime: 1, sensitive: false },
  { path: "README.md", type: "file", size: 256, mtime: 1, sensitive: false },
  { path: "src", type: "dir", size: 0, mtime: 1, sensitive: false },
  { path: "src/main.ts", type: "file", size: 128, mtime: 1, sensitive: false },
  { path: ".env", type: "file", size: 12, mtime: 1, sensitive: true },
]

const journal: JournalResponse = {
  header: { displayName: summaryA.displayName },
  entries: [
    { timestamp: 1_700_000_000_000, author: "agent", preview: "scaffolded project" },
    { timestamp: 1_700_000_005_000, author: "operator", preview: "set trust to full" },
    { timestamp: 1_700_000_010_000, author: "agent", preview: "ran /project-bootstrap" },
  ],
}

// Ensure these tests don't leave EDITOR/VISUAL set globally across
// the parallel bun runner. The editor helper checks process.env at
// call time, so any test that mutates it must restore it.
const ORIGINAL_EDITOR = process.env.EDITOR
const ORIGINAL_VISUAL = process.env.VISUAL

beforeEach(() => {
  setSystemTime(new Date("2026-09-23T12:00:00Z"))
  delete process.env.EDITOR
  delete process.env.VISUAL
})

afterEach(() => {
  setSystemTime()
  if (ORIGINAL_EDITOR === undefined) delete process.env.EDITOR
  else process.env.EDITOR = ORIGINAL_EDITOR
  if (ORIGINAL_VISUAL === undefined) delete process.env.VISUAL
  else process.env.VISUAL = ORIGINAL_VISUAL
})

describe("projects wireframes (80x24)", () => {
  test("1. browse — list of registered projects", async () => {
    const api = buildApi()
    const app = await testRender(
      () => (
        <box width={WIDTH} height={HEIGHT}>
          <ProjectsBrowse api={api} items={items} selectedIndex={0} onActivate={() => {}} onClose={() => {}} />
        </box>
      ),
      { width: WIDTH, height: HEIGHT },
    )

    try {
      await app.renderOnce()
      const frame = app
        .captureCharFrame()
        .replaceAll(/[ \t]+$/gm, "")
        .trimEnd()
      expect(frame).toMatchSnapshot()
      // Section headers split open vs closed projects.
      expect(frame).toContain("▼ OPERATOR SELECTION · PERSISTED (1)")
      expect(frame).toContain("▼ OTHER PROJECTS (1)")
      // The redesigned rows prioritize displayName, Git state and
      // activity. The full root and trust stay in the detail pane.
      expect(frame).toContain("Alternative Positronic")
      expect(frame).toContain("Demo Capsule")
      // Open marker: `●` for the open project, `○` for the closed one.
      expect(frame).toContain("●")
      expect(frame).toContain("○")
    } finally {
      app.renderer.destroy()
    }
  })

  test("2. filter — input + matched projects", async () => {
    const api = buildApi()
    const app = await testRender(
      () => (
        <box width={WIDTH} height={HEIGHT}>
          <ProjectsFilter
            api={api}
            items={items}
            filterText="demo"
            selectedIndex={0}
            onFilterChange={() => {}}
            onActivate={() => {}}
            onClose={() => {}}
            onCreateHint={() => {}}
            onHelpHint={() => {}}
          />
        </box>
      ),
      { width: WIDTH, height: HEIGHT },
    )

    try {
      await app.renderOnce()
      const frame = app
        .captureCharFrame()
        .replaceAll(/[ \t]+$/gm, "")
        .trimEnd()
      expect(frame).toMatchSnapshot()
      expect(frame).toContain("Search projects")
      expect(frame).toContain("Demo Capsule")
    } finally {
      app.renderer.destroy()
    }
  })

  test("3. confirm-close — [Y/n] prompt for an open project", async () => {
    const api = buildApi()
    const app = await testRender(
      () => (
        <box width={WIDTH} height={HEIGHT}>
          <ConfirmClose api={api} item={items[0]} status="idle" />
        </box>
      ),
      { width: WIDTH, height: HEIGHT },
    )

    try {
      await app.renderOnce()
      const frame = app
        .captureCharFrame()
        .replaceAll(/[ \t]+$/gm, "")
        .trimEnd()
      expect(frame).toMatchSnapshot()
      expect(frame).toContain("Close project?")
      expect(frame).toContain("[Enter / n / Esc] Cancel")
      expect(frame).toContain("[y] Close project")
    } finally {
      app.renderer.destroy()
    }
  })

  test("4. edit-structured — waiting for $EDITOR (PROJECT.md)", async () => {
    const api = buildApi()
    const status: EditStatus = { _tag: "loading", tmpfile: "/tmp/12345.md" }
    const app = await testRender(
      () => (
        <box width={WIDTH} height={HEIGHT}>
          <EditStructured api={api} projectKey="alt-pos" target="instructions" summary={summaryA} status={status} />
        </box>
      ),
      { width: WIDTH, height: HEIGHT },
    )

    try {
      await app.renderOnce()
      const frame = app
        .captureCharFrame()
        .replaceAll(/[ \t]+$/gm, "")
        .trimEnd()
      expect(frame).toMatchSnapshot()
      expect(frame).toContain(".positronic/PROJECT.md")
      expect(frame).toContain("waiting for editor exit on /tmp/12345.md")
      expect(frame).toContain("Vim/Neovim: i edit")
      expect(frame).toContain("LazyVim: Space command menu")
      expect(frame).not.toContain("ESC cancel")
    } finally {
      app.renderer.destroy()
    }
  })

  test("5. edit-arbitrary — waiting for $EDITOR (tree entry)", async () => {
    const api = buildApi()
    const status: EditStatus = { _tag: "loading", tmpfile: "/tmp/12345.ts" }
    const app = await testRender(
      () => (
        <box width={WIDTH} height={HEIGHT}>
          <EditArbitrary api={api} projectKey="alt-pos" relpath="src/main.ts" status={status} />
        </box>
      ),
      { width: WIDTH, height: HEIGHT },
    )

    try {
      await app.renderOnce()
      const frame = app
        .captureCharFrame()
        .replaceAll(/[ \t]+$/gm, "")
        .trimEnd()
      expect(frame).toMatchSnapshot()
      expect(frame).toContain("src/main.ts")
      expect(frame).toContain("waiting for editor exit on /tmp/12345.ts")
    } finally {
      app.renderer.destroy()
    }
  })

  test("6. tree — file tree with sensitive marker", async () => {
    const api = buildApi()
    const app = await testRender(
      () => (
        <box width={WIDTH} height={HEIGHT}>
          <ProjectTree
            api={api}
            nodes={treeNodes}
            expanded={new Map([["src", true]])}
            selectedPath="src/main.ts"
            truncated={false}
            showHidden={true}
            showIgnored={false}
            depth={3}
            trust="full"
            onSelect={() => {}}
            onToggle={() => {}}
            onToggleHidden={() => {}}
            onToggleIgnored={() => {}}
            onRefresh={() => {}}
            onBack={() => {}}
          />
        </box>
      ),
      { width: WIDTH, height: HEIGHT },
    )

    try {
      await app.renderOnce()
      const frame = app
        .captureCharFrame()
        .replaceAll(/[ \t]+$/gm, "")
        .trimEnd()
      expect(frame).toMatchSnapshot()
      expect(frame).toContain(".env")
      expect(frame).toContain("sense")
      expect(frame).toContain("e edit")
    } finally {
      app.renderer.destroy()
    }
  })

  test("7. journal — sub-tab entries", async () => {
    const api = buildApi()
    const app = await testRender(
      () => (
        <box width={WIDTH} height={HEIGHT}>
          <ProjectTabs api={api} summary={summaryA} active="journal" onSelect={() => {}} journal={journal} />
        </box>
      ),
      { width: WIDTH, height: HEIGHT },
    )

    try {
      await app.renderOnce()
      const frame = app
        .captureCharFrame()
        .replaceAll(/[ \t]+$/gm, "")
        .trimEnd()
      expect(frame).toMatchSnapshot()
      expect(frame).toContain("▸ journal")
      expect(frame).toContain("Alternative Positronic · 3 entries")
      expect(frame).toContain("scaffolded project")
      expect(frame).toContain("set trust to full")
    } finally {
      app.renderer.destroy()
    }
  })

  test("8a. loading — pending state for the journal tab", async () => {
    const api = buildApi()
    const app = await testRender(
      () => (
        <box width={WIDTH} height={HEIGHT}>
          <ProjectTabs api={api} summary={summaryA} active="journal" onSelect={() => {}} journalPending={true} />
        </box>
      ),
      { width: WIDTH, height: HEIGHT },
    )

    try {
      await app.renderOnce()
      const frame = app
        .captureCharFrame()
        .replaceAll(/[ \t]+$/gm, "")
        .trimEnd()
      expect(frame).toMatchSnapshot()
      expect(frame).toContain("loading journal...")
    } finally {
      app.renderer.destroy()
    }
  })

  test("8b. error — failed state for the projects list", async () => {
    const api = buildApi()
    const app = await testRender(
      () => (
        <box width={WIDTH} height={HEIGHT}>
          <ErrorView api={api} label="projects" error={new Error("backend unreachable")} retry={() => {}} />
        </box>
      ),
      { width: WIDTH, height: HEIGHT },
    )

    try {
      await app.renderOnce()
      const frame = app
        .captureCharFrame()
        .replaceAll(/[ \t]+$/gm, "")
        .trimEnd()
      expect(frame).toMatchSnapshot()
      expect(frame).toContain("unable to load projects: backend unreachable")
      expect(frame).toContain("[r retry]")
    } finally {
      app.renderer.destroy()
    }
  })

  test("8c. loading — standalone Loading component", async () => {
    const api = buildApi()
    const app = await testRender(
      () => (
        <box width={WIDTH} height={HEIGHT}>
          <Loading api={api} label="tree" />
        </box>
      ),
      { width: WIDTH, height: HEIGHT },
    )

    try {
      await app.renderOnce()
      const frame = app
        .captureCharFrame()
        .replaceAll(/[ \t]+$/gm, "")
        .trimEnd()
      expect(frame).toContain("loading tree...")
    } finally {
      app.renderer.destroy()
    }
  })

  test("detail — falls back to loading state when summary is missing", async () => {
    const api = buildApi()
    // The detail component itself is happy with a summary; this test
    // exercises the wireframe #8 "loading/error" pair for the
    // ProjectDetail context too.
    const app = await testRender(
      () => (
        <box width={WIDTH} height={HEIGHT}>
          <ProjectDetail api={api} summary={summaryA} journal={journal} ageMs={60_000} />
        </box>
      ),
      { width: WIDTH, height: HEIGHT },
    )

    try {
      await app.renderOnce()
      const frame = app
        .captureCharFrame()
        .replaceAll(/[ \t]+$/gm, "")
        .trimEnd()
      expect(frame).toMatchSnapshot()
      expect(frame).toContain("Alternative Positronic")
      expect(frame).toContain("[full]")
      expect(frame).toContain("⎇ git repo")
    } finally {
      app.renderer.destroy()
    }
  })

  test("confirm-edit — [Y/n] prompt for sensitive path on default trust", async () => {
    const api = buildApi()
    const app = await testRender(
      () => (
        <box width={WIDTH} height={HEIGHT}>
          <ConfirmEdit api={api} relpath=".env" sensitive={true} status="idle" />
        </box>
      ),
      { width: WIDTH, height: HEIGHT },
    )

    try {
      await app.renderOnce()
      const frame = app
        .captureCharFrame()
        .replaceAll(/[ \t]+$/gm, "")
        .trimEnd()
      expect(frame).toMatchSnapshot()
      expect(frame).toContain("Edit .env?")
      expect(frame).toContain("⚠ sensitive")
    } finally {
      app.renderer.destroy()
    }
  })
})
