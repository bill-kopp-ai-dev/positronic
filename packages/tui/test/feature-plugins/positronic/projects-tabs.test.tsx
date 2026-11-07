/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import { testRender } from "@opentui/solid"
import { ProjectTabs } from "../../../src/feature-plugins/positronic/projects/tabs"
import type { JournalResponse, ProjectSummary } from "../../../src/feature-plugins/positronic/projects/types"
import { api, makeSummary } from "./__fixtures__"

const summary: ProjectSummary = makeSummary({
  displayName: "Alternative Positronic",
  name: "alternative-positronic",
  projectKey: "alt-pos",
  projectRoot: "/home/bill/Projects/alternative-positronic",
  trust: "minimal",
  open: true,
  git: true,
  description: "Fork focused on Positronic agent workflows.",
  stats: { lastActivityAt: 0, entryCount: 0, fileCount: 0, dirCount: 0, sensitiveCount: 0, treeTruncated: false },
})

const journal: JournalResponse = {
  header: { displayName: "Alternative Positronic" },
  entries: [{ timestamp: 1_700_000_000_000, author: "agent", preview: "first entry" }],
}

test("ProjectTabs renders the active PROJECT.md tab with a markdown preview", async () => {
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <ProjectTabs api={api} summary={summary} active="PROJECT.md" onSelect={() => {}} />
      </box>
    ),
    { width: 80, height: 24 },
  )

  try {
    await app.renderOnce()
    const frame = app
      .captureCharFrame()
      .replaceAll(/[ \t]+$/gm, "")
      .trimEnd()
    expect(frame).toMatchSnapshot()
    // Active tab marker is now `▸ PROJECT.md` (instead of `[ PROJECT.md ]`).
    expect(frame).toContain("▸ PROJECT.md")
    // Note: captureCharFrame() does not always rasterize <markdown> blocks
    // in the headless TTY; the snapshot asserts the tab bar + footer are
    // correct, and the markdown render is covered by manual TUI smoke.
  } finally {
    app.renderer.destroy()
  }
})

test("metadata tab renders captured content and explains editable fields", async () => {
  const app = await testRender(
    () => (
      <box width={100} height={24}>
        <ProjectTabs
          api={api}
          summary={summary}
          active="project.json"
          onSelect={() => {}}
          metadataContent={'{ "displayName": "Confirmed title", "createdAt": 42 }'}
        />
      </box>
    ),
    { width: 100, height: 24 },
  )
  try {
    await app.renderOnce()
    const frame = app.captureCharFrame()
    expect(frame).toContain("▸ project.json")
    expect(frame).toContain("Edit display metadata and bounded image/server hints")
    expect(frame).toContain("Confirmed title")
    expect(frame).toContain("createdAt")
  } finally {
    app.renderer.destroy()
  }
})

test("ProjectTabs renders the policy.json tab with a JSON code block", async () => {
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <ProjectTabs api={api} summary={summary} active="policy.json" onSelect={() => {}} />
      </box>
    ),
    { width: 80, height: 24 },
  )

  try {
    await app.renderOnce()
    const frame = app
      .captureCharFrame()
      .replaceAll(/[ \t]+$/gm, "")
      .trimEnd()
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("▸ policy.json")
    expect(frame).toContain('"trust"')
    expect(frame).toContain('"minimal"')
  } finally {
    app.renderer.destroy()
  }
})

test("ProjectTabs uses endpoint-backed capsule content instead of summary-derived placeholders", async () => {
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <ProjectTabs
          api={api}
          summary={summary}
          active="policy.json"
          onSelect={() => {}}
          policyContent={'{\n  "trust": "full",\n  "custom": true\n}'}
        />
      </box>
    ),
    { width: 80, height: 24 },
  )

  try {
    await app.renderOnce()
    const frame = app
      .captureCharFrame()
      .replaceAll(/[ \t]+$/gm, "")
      .trimEnd()
    expect(frame).toContain('"full"')
    expect(frame).toContain('"custom"')
    expect(frame).not.toContain('"minimal"')
  } finally {
    app.renderer.destroy()
  }
})

test("ProjectTabs renders the journal tab reusing the journal payload", async () => {
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <ProjectTabs api={api} summary={summary} active="journal" onSelect={() => {}} journal={journal} />
      </box>
    ),
    { width: 80, height: 24 },
  )

  try {
    await app.renderOnce()
    const frame = app
      .captureCharFrame()
      .replaceAll(/[ \t]+$/gm, "")
      .trimEnd()
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("▸ journal")
    expect(frame).toContain("first entry")
  } finally {
    app.renderer.destroy()
  }
})

test("ProjectTabs surfaces the journal error message when loading fails", async () => {
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <ProjectTabs
          api={api}
          summary={summary}
          active="journal"
          onSelect={() => {}}
          journalError="500 Internal Server Error"
          onJournalRetry={() => {}}
        />
      </box>
    ),
    { width: 80, height: 24 },
  )

  try {
    await app.renderOnce()
    const frame = app
      .captureCharFrame()
      .replaceAll(/[ \t]+$/gm, "")
      .trimEnd()
    expect(frame).toContain("unable to load journal: 500 Internal Server Error")
    expect(frame).toContain("[r retry]")
  } finally {
    app.renderer.destroy()
  }
})
