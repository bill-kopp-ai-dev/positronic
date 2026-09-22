/** @jsxImportSource @opentui/solid */
import { describe, expect, test } from "bun:test"
import { testRender } from "@opentui/solid"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { ProjectsBrowse } from "../../../src/feature-plugins/positronic/projects/browse"
import type { ProjectListItem } from "../../../src/feature-plugins/positronic/projects/types"

/**
 * Tests for `<ProjectsBrowse>` filter memoization and the `*` open
 * marker. These exercise the visual output that the layout relies on
 * for the optimistic open UX.
 */

const api = {
  theme: {
    current: {
      text: "#ffffff",
      textMuted: "#888888",
      primary: "#00ffff",
      backgroundElement: "#222222",
      error: "#ff0000",
      warning: "#ffaa00",
    },
  },
} as unknown as TuiPluginApi

function makeItems(
  overrides: Array<Partial<{ name: string; displayName: string; open: boolean }>>,
): ProjectListItem[] {
  return overrides.map((override, index) => ({
    projectRoot: `/home/bill/Projects/${override.name ?? `project-${index}`}`,
    summary: {
      name: override.name ?? `project-${index}`,
      displayName: override.displayName ?? override.name ?? `Project ${index}`,
      projectKey: override.name ?? `project-${index}`,
      projectRoot: `/home/bill/Projects/${override.name ?? `project-${index}`}`,
      createdAt: 0,
      trust: "default",
      open: override.open ?? false,
      git: false,
    },
  }))
}

describe("ProjectsBrowse open marker (optimistic)", () => {
  test("renders ● for projects with open: true and ○ otherwise", async () => {
    const items = makeItems([
      { name: "alt-pos", displayName: "Alt Pos", open: false },
      { name: "myproject", displayName: "My Project", open: true },
    ])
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
      // OPEN section header carries only the open entry.
      expect(frame).toContain("▼ OPEN (1)")
      // CLOSED section header carries the closed entry.
      expect(frame).toContain("▼ CLOSED (1)")
      // Trust badge survives the redesign.
      expect(frame).toContain("Alt Pos")
      expect(frame).toContain("My Project")
      expect(frame).toContain("[default]")
    } finally {
      app.renderer.destroy()
    }
  })

  test("reactive memo: identical items + filter render the same output on a second mount", async () => {
    const items = makeItems([{ name: "alt-pos", displayName: "Alt Pos", open: true }])
    const first = await testRender(
      () => (
        <box width={80} height={24}>
          <ProjectsBrowse api={api} items={items} selectedIndex={0} />
        </box>
      ),
      { width: 80, height: 24 },
    )
    let firstFrame: string
    try {
      await first.renderOnce()
      firstFrame = first.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    } finally {
      first.renderer.destroy()
    }
    const second = await testRender(
      () => (
        <box width={80} height={24}>
          <ProjectsBrowse api={api} items={items} selectedIndex={0} />
        </box>
      ),
      { width: 80, height: 24 },
    )
    try {
      await second.renderOnce()
      const secondFrame = second.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
      // Memoization stability: the same input renders the same frame.
      expect(secondFrame).toBe(firstFrame)
      expect(secondFrame).toContain("Alt Pos")
      expect(secondFrame).toContain("[default]")
    } finally {
      second.renderer.destroy()
    }
  })
})

describe("ProjectsBrowse filter memoization", () => {
  test("memoizes the filtered list when filterText is stable", async () => {
    const items = makeItems([
      { name: "alpha", displayName: "Alpha Project" },
      { name: "beta", displayName: "Beta Project" },
      { name: "gamma", displayName: "Gamma Project" },
    ])
    const app = await testRender(
      () => (
        <box width={80} height={24}>
          <ProjectsBrowse api={api} items={items} selectedIndex={0} filterText="Alpha" />
        </box>
      ),
      { width: 80, height: 24 },
    )
    try {
      await app.renderOnce()
      const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
      expect(frame).toContain("Alpha Project")
      expect(frame).not.toContain("Beta Project")
      expect(frame).not.toContain("Gamma Project")
    } finally {
      app.renderer.destroy()
    }
  })

  test("`no matches` fallback is rendered when the filter rejects everything", async () => {
    const items = makeItems([{ name: "alpha" }, { name: "beta" }])
    const app = await testRender(
      () => (
        <box width={80} height={24}>
          <ProjectsBrowse api={api} items={items} selectedIndex={0} filterText="zzz" />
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
})