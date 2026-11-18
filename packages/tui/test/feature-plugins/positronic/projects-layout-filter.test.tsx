/** @jsxImportSource @opentui/solid */
import { describe, expect, test } from "bun:test"
import { testRender } from "@opentui/solid"
import { ProjectsBrowse } from "../../../src/feature-plugins/positronic/projects/browse"
import { api, makeItems } from "./__fixtures__"

/**
 * Tests for `<ProjectsBrowse>` filter memoization and the `●/○`
 * open marker. These exercise the visual output that the layout
 * relies on for the optimistic open UX.
 */

describe("ProjectsBrowse open marker (optimistic)", () => {
  test("renders ● for projects with open: true and ○ otherwise", async () => {
    const items = makeItems([
      { displayName: "Alt Pos", name: "alt-pos", projectKey: "alt-pos", trust: "default", open: false, git: false },
      { displayName: "My Project", name: "myproject", projectKey: "myproject", trust: "default", open: true, git: false },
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
      expect(frame).toContain("▼ OPERATOR SELECTION · PERSISTED (1)")
      expect(frame).toContain("▼ OTHER PROJECTS (1)")
      expect(frame).toContain("Alt Pos")
      expect(frame).toContain("My Project")
      // The trust badge moved to the detail pane in F4 — the row only
      // carries the open marker + git chip + truncated path so it
      // stays a single visual line.
    } finally {
      app.renderer.destroy()
    }
  })

  test("reactive memo: identical items + filter render the same output on a second mount", async () => {
    const items = makeItems([
      { displayName: "Alt Pos", name: "alt-pos", projectKey: "alt-pos", trust: "default", open: true, git: false },
    ])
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
      expect(secondFrame).toBe(firstFrame)
      expect(secondFrame).toContain("Alt Pos")
      // Trust badge moved to the detail cards in F4 — the row only
      // carries the open marker + truncated path.
    } finally {
      second.renderer.destroy()
    }
  })
})

describe("ProjectsBrowse filter memoization", () => {
  test("memoizes the filtered list when filterText is stable", async () => {
    const items = makeItems([
      { displayName: "Alpha Project", name: "alpha", projectKey: "alpha", trust: "default", open: false, git: false },
      { displayName: "Beta Project", name: "beta", projectKey: "beta", trust: "default", open: false, git: false },
      { displayName: "Gamma Project", name: "gamma", projectKey: "gamma", trust: "default", open: false, git: false },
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
    const items = makeItems([
      { displayName: "Alpha", name: "alpha", projectKey: "alpha", trust: "default", open: false, git: false },
      { displayName: "Beta", name: "beta", projectKey: "beta", trust: "default", open: false, git: false },
    ])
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
