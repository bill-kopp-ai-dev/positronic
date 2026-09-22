/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import { testRender } from "@opentui/solid"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { ProjectsBrowse } from "../../../src/feature-plugins/positronic/projects/browse"
import type { ProjectListItem } from "../../../src/feature-plugins/positronic/projects/types"

const api = {
  theme: {
    current: {
      text: "#ffffff",
      textMuted: "#888888",
      primary: "#00ffff",
      backgroundElement: "#222222",
    },
  },
} as unknown as TuiPluginApi

const items: ProjectListItem[] = [
  {
    projectRoot: "/home/bill/Projects/alternative-positronic",
    summary: {
      name: "alternative-positronic",
      displayName: "Alternative Positronic",
      projectKey: "alt-pos",
      projectRoot: "/home/bill/Projects/alternative-positronic",
      createdAt: 0,
      trust: "full",
      open: true,
      git: true,
    },
  },
  {
    projectRoot: "/home/bill/Projects/myproject",
    summary: {
      name: "myproject",
      displayName: "My Project",
      projectKey: "myproj",
      projectRoot: "/home/bill/Projects/myproject",
      createdAt: 0,
      trust: "minimal",
      open: false,
      git: false,
    },
  },
  {
    projectRoot: "/home/bill/Projects/orphan",
    issue: "missing PROJECT.md",
  },
]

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