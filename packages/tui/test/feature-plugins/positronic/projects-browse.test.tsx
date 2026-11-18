/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import { testRender } from "@opentui/solid"
import { ProjectsBrowse } from "../../../src/feature-plugins/positronic/projects/browse"
import type { ProjectListItem } from "../../../src/feature-plugins/positronic/projects/types"
import { api, makeItems } from "./__fixtures__"

const items: ProjectListItem[] = makeItems([
  {
    displayName: "Alternative Positronic",
    name: "alternative-positronic",
    projectKey: "alt-pos",
    projectRoot: "/home/bill/Projects/alternative-positronic",
    trust: "full",
    open: true,
    git: true,
    stats: { lastActivityAt: 0, entryCount: 2, fileCount: 12, dirCount: 3, sensitiveCount: 0, treeTruncated: false },
  },
  {
    displayName: "My Project",
    name: "myproject",
    projectKey: "myproj",
    projectRoot: "/home/bill/Projects/myproject",
    trust: "minimal",
    open: false,
    git: false,
    stats: { lastActivityAt: 0, entryCount: 0, fileCount: 4, dirCount: 1, sensitiveCount: 1, treeTruncated: false },
  },
  // Orphan entry: no summary, only projectRoot + issue.
  { displayName: "(orphan)", projectRoot: "/home/bill/Projects/orphan", issue: "missing PROJECT.md" },
])

test("ProjectsBrowse renders open markers and orphan rows", async () => {
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <ProjectsBrowse api={api} items={items} selectedIndex={0} />
      </box>
    ),
    { width: 80, height: 24 },
  )

  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    expect(frame).toMatchSnapshot()
    // OPEN/CLOSED section headers — visual separation lazygit-style.
    expect(frame).toContain("▼ OPERATOR SELECTION · PERSISTED (1)")
    expect(frame).toContain("▼ OTHER PROJECTS (2)")
    // Open project: name plus the compact Git/activity metadata.
    expect(frame).toContain("Alternative Positronic")
    expect(frame).toContain("⎇ git")
    // Closed project uses the ○ marker.
    expect(frame).toContain("My Project")
    // Orphan (no summary) renders with `!` and the failure reason.
    // The row packs all three tokens (marker / projectRoot / issue) into
    // a single truncated one-liner so the failure reason stays attached
    // to the row even on narrow panes.
    expect(frame).toContain("/home/bill/Projects/orphan")
    expect(frame).toContain("missing PROJECT.md")
    expect(frame).toContain("!")
  } finally {
    app.renderer.destroy()
  }
})

test("ProjectsBrowse applies the filter text and hides non-matching projects", async () => {
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <ProjectsBrowse api={api} items={items} selectedIndex={0} filterText="positronic" />
      </box>
    ),
    { width: 80, height: 24 },
  )

  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("Alternative Positronic")
    expect(frame).not.toContain("My Project")
    expect(frame).not.toContain("orphan")
  } finally {
    app.renderer.destroy()
  }
})

test("ProjectsBrowse marks the cursor, not merely an open project", async () => {
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <ProjectsBrowse api={api} items={items} selectedIndex={1} />
      </box>
    ),
    { width: 80, height: 24 },
  )
  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    // The open project keeps its state dot, but the cursor moves to the
    // closed row. This prevents a misleading "always first open" focus.
    expect(frame).toContain("  ● Alternative Positronic")
    expect(frame).toContain("┃ ○ My Project")
  } finally {
    app.renderer.destroy()
  }
})

test("ProjectsBrowse keeps invalid capsules visible but never selected", async () => {
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <ProjectsBrowse
          api={api}
          items={items}
          selectedIndex={1}
          selectedProjectRoot="/home/bill/Projects/myproject"
        />
      </box>
    ),
    { width: 80, height: 24 },
  )
  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    expect(frame).toContain("┃ ○ My Project")
    expect(frame).toContain("!  /home/bill/Projects/orphan")
    expect(frame).not.toContain("┃ !")
  } finally {
    app.renderer.destroy()
  }
})

test("ProjectsBrowse falls back to a no-matches message when nothing matches", async () => {
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <ProjectsBrowse api={api} items={items} selectedIndex={0} filterText="nothing-here" />
      </box>
    ),
    { width: 80, height: 24 },
  )

  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    expect(frame).toContain("no matches")
  } finally {
    app.renderer.destroy()
  }
})

test("ProjectsBrowse does not crash when the wire payload is missing the `stats` block", async () => {
  // Regression guard for the F3.x → F4.x schema bump: an older server
  // returns `summary` without `stats`, and the previous build crashed
  // with `undefined is not an object (evaluating 's().stats.sensitiveCount')`.
  // The fix was a `safeStats` defensive read on every wire-rendered
  // surface; this test pins the contract by passing a row that lacks
  // `stats` entirely.
  const itemsWithoutStats: ProjectListItem[] = [
    {
      projectRoot: "/home/bill/Projects/legacy",
      summary: {
        name: "legacy",
        displayName: "Legacy Capsule",
        projectKey: "legacy",
        projectRoot: "/home/bill/Projects/legacy",
        createdAt: 0,
        trust: "default",
        open: false,
        git: false,
      } as unknown as ProjectListItem["summary"],
    },
  ]
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <ProjectsBrowse api={api} items={itemsWithoutStats} selectedIndex={0} />
      </box>
    ),
    { width: 80, height: 24 },
  )
  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    // The legacy row still renders the bits that don't depend on
    // `stats`: project name and safe fallback activity metadata. The
    // path is intentionally kept in the detail pane.
    expect(frame).toContain("Legacy Capsule")
    expect(frame).toContain("no recent activity")
  } finally {
    app.renderer.destroy()
  }
})
