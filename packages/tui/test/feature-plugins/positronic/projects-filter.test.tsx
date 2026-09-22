/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import { testRender } from "@opentui/solid"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { ProjectsFilter } from "../../../src/feature-plugins/positronic/projects/filter"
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
]

test("ProjectsFilter renders the input + filtered list", async () => {
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <ProjectsFilter
          api={api}
          items={items}
          filterText="alt"
          selectedIndex={0}
          onFilterChange={() => {}}
        />
      </box>
    ),
    { width: 80, height: 24 },
  )

  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("filter:")
    expect(frame).toContain("Alternative Positronic")
    expect(frame).not.toContain("My Project")
  } finally {
    app.renderer.destroy()
  }
})

test("ProjectsFilter falls back to a no-matches message when the filter rejects everything", async () => {
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <ProjectsFilter
          api={api}
          items={items}
          filterText="zzz"
          selectedIndex={0}
          onFilterChange={() => {}}
        />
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