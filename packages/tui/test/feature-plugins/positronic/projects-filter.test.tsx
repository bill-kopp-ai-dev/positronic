/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import { testRender } from "@opentui/solid"
import { ProjectsFilter } from "../../../src/feature-plugins/positronic/projects/filter"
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
    stats: { lastActivityAt: 0, entryCount: 0, fileCount: 0, dirCount: 0, sensitiveCount: 0, treeTruncated: false },
  },
  {
    displayName: "My Project",
    name: "myproject",
    projectKey: "myproj",
    projectRoot: "/home/bill/Projects/myproject",
    trust: "minimal",
    open: false,
    git: false,
    stats: { lastActivityAt: 0, entryCount: 0, fileCount: 0, dirCount: 0, sensitiveCount: 0, treeTruncated: false },
  },
])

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
    expect(frame).toContain("Search projects")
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
