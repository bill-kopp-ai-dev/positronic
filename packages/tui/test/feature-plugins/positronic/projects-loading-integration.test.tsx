/** @jsxImportSource @opentui/solid */
import { describe, expect, test } from "bun:test"
import { testRender } from "@opentui/solid"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { ProjectsBrowse } from "../../../src/feature-plugins/positronic/projects/browse"
import { ProjectTree } from "../../../src/feature-plugins/positronic/projects/tree"
import { ProjectTabs } from "../../../src/feature-plugins/positronic/projects/tabs"
import type { ProjectSummary, TreeNode, JournalResponse } from "../../../src/feature-plugins/positronic/projects/types"

const api = {
  theme: {
    current: {
      text: "#ffffff",
      textMuted: "#888888",
      primary: "#00ffff",
      error: "#ff0000",
      warning: "#ffaa00",
      backgroundElement: "#222222",
    },
  },
} as unknown as TuiPluginApi

const summary: ProjectSummary = {
  name: "demo",
  displayName: "Demo",
  projectKey: "demo",
  projectRoot: "/tmp/demo",
  createdAt: 0,
  trust: "default",
  open: true,
  git: false,
}

const journal: JournalResponse = {
  header: { displayName: "Demo" },
  entries: [{ timestamp: 0, author: "agent", preview: "first entry" }],
}

describe("ProjectsBrowse loading/error reuse", () => {
  test("renders Loading while pending", async () => {
    const app = await testRender(
      () => (
        <box width={80} height={20}>
          <ProjectsBrowse api={api} items={[]} selectedIndex={0} pending={true} />
        </box>
      ),
      { width: 80, height: 20 },
    )

    try {
      await app.renderOnce()
      const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
      expect(frame).toContain("loading projects...")
    } finally {
      app.renderer.destroy()
    }
  })

  test("renders ErrorView when an error is provided", async () => {
    const retryCalls = 0
    let observedRetries = 0
    const app = await testRender(
      () => (
        <box width={80} height={20}>
          <ProjectsBrowse
            api={api}
            items={[]}
            selectedIndex={0}
            error={new Error("connection refused")}
            onRetry={() => (observedRetries += 1)}
          />
        </box>
      ),
      { width: 80, height: 20 },
    )

    try {
      await app.renderOnce()
      const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
      expect(frame).toContain("unable to load projects: connection refused")
      expect(frame).toContain("[r retry]")
      expect(observedRetries).toBe(retryCalls)
    } finally {
      app.renderer.destroy()
    }
  })
})

describe("ProjectTree loading/error reuse", () => {
  test("renders Loading while pending", async () => {
    const app = await testRender(
      () => (
        <box width={80} height={20}>
          <ProjectTree
            api={api}
            nodes={[] as TreeNode[]}
            expanded={new Map()}
            selectedPath="."
            truncated={false}
            showHidden={false}
            showIgnored={false}
            depth={3}
            trust="default"
            pending={true}
            onSelect={() => {}}
            onToggle={() => {}}
            onToggleHidden={() => {}}
            onToggleIgnored={() => {}}
            onRefresh={() => {}}
            onBack={() => {}}
          />
        </box>
      ),
      { width: 80, height: 20 },
    )

    try {
      await app.renderOnce()
      const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
      expect(frame).toContain("loading tree...")
    } finally {
      app.renderer.destroy()
    }
  })

  test("renders ErrorView when errorMessage is provided", async () => {
    const app = await testRender(
      () => (
        <box width={80} height={20}>
          <ProjectTree
            api={api}
            nodes={[] as TreeNode[]}
            expanded={new Map()}
            selectedPath="."
            truncated={false}
            showHidden={false}
            showIgnored={false}
            depth={3}
            trust="default"
            errorMessage="ENOENT: projectRoot not found"
            onSelect={() => {}}
            onToggle={() => {}}
            onToggleHidden={() => {}}
            onToggleIgnored={() => {}}
            onRefresh={() => {}}
            onBack={() => {}}
            onRetry={() => {}}
          />
        </box>
      ),
      { width: 80, height: 20 },
    )

    try {
      await app.renderOnce()
      const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
      expect(frame).toContain("unable to load tree: ENOENT: projectRoot not found")
      expect(frame).toContain("[r retry]")
    } finally {
      app.renderer.destroy()
    }
  })
})

describe("ProjectTabs JournalView loading/error reuse", () => {
  test("renders Loading for the journal tab while pending", async () => {
    const app = await testRender(
      () => (
        <box width={80} height={20}>
          <ProjectTabs
            api={api}
            summary={summary}
            active="journal"
            onSelect={() => {}}
            journalPending={true}
          />
        </box>
      ),
      { width: 80, height: 20 },
    )

    try {
      await app.renderOnce()
      const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
      expect(frame).toContain("loading journal...")
    } finally {
      app.renderer.destroy()
    }
  })

  test("renders ErrorView for the journal tab on error", async () => {
    const app = await testRender(
      () => (
        <box width={80} height={20}>
          <ProjectTabs
            api={api}
            summary={summary}
            active="journal"
            onSelect={() => {}}
            journalError="backend unreachable"
          />
        </box>
      ),
      { width: 80, height: 20 },
    )

    try {
      await app.renderOnce()
      const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
      expect(frame).toContain("unable to load journal: backend unreachable")
    } finally {
      app.renderer.destroy()
    }
  })

  test("renders journal entries when journal is present", async () => {
    const app = await testRender(
      () => (
        <box width={80} height={20}>
          <ProjectTabs api={api} summary={summary} active="journal" onSelect={() => {}} journal={journal} />
        </box>
      ),
      { width: 80, height: 20 },
    )

    try {
      await app.renderOnce()
      const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
      expect(frame).toContain("Demo · 1 entries")
      expect(frame).toContain("first entry")
    } finally {
      app.renderer.destroy()
    }
  })
})
