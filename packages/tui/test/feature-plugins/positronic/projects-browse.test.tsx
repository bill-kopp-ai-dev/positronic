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

test("ProjectsBrowse renders open markers, trust badges, and orphan rows", async () => {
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
    expect(frame).toContain("▼ OPEN (1)")
    expect(frame).toContain("▼ CLOSED (2)")
    // Open project: trust badge + name + projectRoot.
    expect(frame).toContain("Alternative Positronic")
    expect(frame).toContain("[full]")
    // Closed project uses the ○ marker and the muted badge.
    expect(frame).toContain("My Project")
    expect(frame).toContain("[minimal]")
    // Orphan (no summary) renders with `!` and the failure reason.
    expect(frame).toContain("! /home/bill/Projects/orphan")
    expect(frame).toContain("missing PROJECT.md")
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