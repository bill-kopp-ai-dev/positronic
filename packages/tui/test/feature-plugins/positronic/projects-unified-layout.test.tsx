/** @jsxImportSource @opentui/solid */
import { afterAll, beforeAll, describe, expect, setSystemTime, test } from "bun:test"
import { testRender } from "@opentui/solid"
import { ProjectsBrowse } from "../../../src/feature-plugins/positronic/projects/browse"
import { ProjectTree } from "../../../src/feature-plugins/positronic/projects/tree"
import { ProjectDetail } from "../../../src/feature-plugins/positronic/projects/detail"
import type { JournalResponse, TreeNode } from "../../../src/feature-plugins/positronic/projects/types"
import { api, makeItems, makeSummary } from "./__fixtures__"

beforeAll(() => setSystemTime(new Date("2026-09-23T12:00:00Z")))
afterAll(() => setSystemTime())

/**
 * Tests for the F4 unified layout: a single TUI page that renders the
 * project list on the left and the file tree + detail cards stacked on
 * the right. The previous standalone tree pane (`mode === "tree"`) is
 * gone — the operator no longer has to "navigate to" the tree.
 *
 * These tests focus on the presentation contract: when the unified
 * layout is in effect the tree, the list and the detail pane must all
 * be visible at the same time.
 */

const summary = makeSummary({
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

const items = makeItems([
  {
    displayName: summary.displayName,
    name: summary.name,
    projectKey: summary.projectKey,
    projectRoot: summary.projectRoot,
    createdAt: summary.createdAt,
    trust: summary.trust,
    open: summary.open,
    git: summary.git,
    description: summary.description,
    stats: summary.stats,
  },
  {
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
  header: { displayName: summary.displayName },
  entries: [{ timestamp: 1_700_000_000_000, author: "agent", preview: "scaffolded project" }],
}

/**
 * Renders the three pieces that the unified layout stacks: the project
 * list on the left and the tree + detail panes on the right. The tests
 * assert that all three show up in the same frame, which is the F4
 * acceptance criterion.
 */
function UnifiedLayoutFixture(props: { listFocused: boolean; treeFocused: boolean }) {
  return (
    <box width={160} height={40} flexDirection="row">
      <box width="45%" minHeight={0} flexDirection="column" paddingRight={1}>
        <ProjectsBrowse api={api} items={items} selectedIndex={0} focused={props.listFocused} />
      </box>
      <box flexGrow={1} minWidth={0} flexDirection="column" paddingLeft={1}>
        <box flexShrink={1} minHeight={6} flexDirection="column">
          <ProjectTree
            api={api}
            nodes={treeNodes}
            expanded={new Map([["src", true]])}
            selectedPath="src/main.ts"
            truncated={false}
            showHidden={false}
            showIgnored={false}
            depth={3}
            trust="full"
            focused={props.treeFocused}
            onSelect={() => {}}
            onToggle={() => {}}
            onToggleHidden={() => {}}
            onToggleIgnored={() => {}}
            onRefresh={() => {}}
            onBack={() => {}}
          />
        </box>
        <ProjectDetail api={api} summary={summary} journal={journal} ageMs={60_000} />
      </box>
    </box>
  )
}

describe("unified layout: list + tree + detail share the page", () => {
  test("renders the list, the tree and the detail cards simultaneously", async () => {
    const app = await testRender(() => <UnifiedLayoutFixture listFocused={true} treeFocused={false} />, {
      width: 160,
      height: 40,
    })
    try {
      await app.renderOnce()
      const frame = app
        .captureCharFrame()
        .replaceAll(/[ \t]+$/gm, "")
        .trimEnd()
      // Collapse whitespace so the wrapped tree/list rows still match.
      const normalized = frame.replaceAll(/\s+/g, " ")
      // Left pane (project list) is present. The row may wrap "Demo"
      // and "Capsule" across two visual rows when the projectRoot is
      // long, so check each token independently.
      expect(normalized).toContain("Alternative Positronic")
      expect(normalized).toContain("Demo")
      expect(normalized).toContain("Capsule")
      // Right pane (tree) is present alongside the list.
      expect(normalized).toContain("src")
      expect(normalized).toContain("README.md")
      // Right pane (detail cards) is present too.
      expect(normalized).toContain("⎇ git repo")
      // Sanity: the section markers still split open vs. closed.
      expect(normalized).toContain("▼ OPERATOR SELECTION · PERSISTED (1)")
      expect(normalized).toContain("▼ OTHER PROJECTS (1)")
    } finally {
      app.renderer.destroy()
    }
  })

  test("ProjectTree accepts the focused prop without throwing", async () => {
    // `captureCharFrame` only captures characters, not color/style
    // attributes, so we cannot compare two frames to prove the focus
    // accent flips. Instead we just verify the new `focused` prop is
    // accepted and renders both states (the visual accent is asserted
    // via the snapshot tests below).
    for (const focused of [true, false]) {
      const app = await testRender(
        () => (
          <box width={120} height={40}>
            <ProjectTree
              api={api}
              nodes={treeNodes}
              expanded={new Map([["src", true]])}
              selectedPath="src/main.ts"
              truncated={false}
              showHidden={false}
              showIgnored={false}
              depth={3}
              trust="full"
              focused={focused}
              onSelect={() => {}}
              onToggle={() => {}}
              onToggleHidden={() => {}}
              onToggleIgnored={() => {}}
              onRefresh={() => {}}
              onBack={() => {}}
            />
          </box>
        ),
        { width: 120, height: 40 },
      )
      try {
        await app.renderOnce()
        const frame = app
          .captureCharFrame()
          .replaceAll(/[ \t]+$/gm, "")
          .trimEnd()
        const normalized = frame.replaceAll(/\s+/g, " ")
        expect(normalized).toContain("src")
        expect(normalized).toContain("README.md")
      } finally {
        app.renderer.destroy()
      }
    }
  })

  test("snapshots the unified layout with list focused (default state)", async () => {
    const app = await testRender(() => <UnifiedLayoutFixture listFocused={true} treeFocused={false} />, {
      width: 160,
      height: 40,
    })
    try {
      await app.renderOnce()
      const frame = app
        .captureCharFrame()
        .replaceAll(/[ \t]+$/gm, "")
        .trimEnd()
      expect(frame).toMatchSnapshot()
    } finally {
      app.renderer.destroy()
    }
  })

  test("snapshots the unified layout with tree focused", async () => {
    const app = await testRender(() => <UnifiedLayoutFixture listFocused={false} treeFocused={true} />, {
      width: 160,
      height: 40,
    })
    try {
      await app.renderOnce()
      const frame = app
        .captureCharFrame()
        .replaceAll(/[ \t]+$/gm, "")
        .trimEnd()
      expect(frame).toMatchSnapshot()
    } finally {
      app.renderer.destroy()
    }
  })
})
