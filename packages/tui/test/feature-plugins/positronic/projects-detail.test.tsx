/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import { testRender } from "@opentui/solid"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { ProjectDetail } from "../../../src/feature-plugins/positronic/projects/detail"
import type { JournalResponse, ProjectSummary } from "../../../src/feature-plugins/positronic/projects/types"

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

const summary: ProjectSummary = {
  name: "alternative-positronic",
  displayName: "Alternative Positronic",
  projectKey: "alt-pos",
  projectRoot: "/home/bill/Projects/alternative-positronic",
  createdAt: Date.now() - 5 * 60_000,
  trust: "full",
  open: true,
  git: true,
  description: "Fork of opencode focused on Positronic agent workflows.",
  stats: {
    lastActivityAt: Date.now() - 5 * 60_000,
    entryCount: 0,
    fileCount: 12,
    dirCount: 3,
    sensitiveCount: 1,
    treeTruncated: false,
    branch: "main",
  },
}

const journal: JournalResponse = {
  header: { displayName: "Alternative Positronic" },
  entries: [
    { timestamp: Date.now() - 60_000, author: "agent", preview: "started planning" },
    { timestamp: Date.now() - 30_000, author: "operator", preview: "approved plan" },
  ],
}

test("ProjectDetail renders the header + metadata lines", async () => {
  // The unified F4 layout places cards in a 2-column grid (identity +
  // meta in the top row, files + journal in the bottom row). Tests use
  // a wide canvas so each card has room for its full content.
  const app = await testRender(
    () => (
      <box width={140} height={32}>
        <ProjectDetail api={api} summary={summary} ageMs={5 * 60_000} />
      </box>
    ),
    { width: 140, height: 32 },
  )

  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    expect(frame).toMatchSnapshot()
    // Collapse whitespace so wrapped paths still match: the projectRoot
    // may wrap across two visual rows on narrow panes.
    const normalized = frame.replaceAll(/\s+/g, " ")
    expect(normalized).toContain("Alternative Positronic")
    expect(normalized).toContain(summary.projectRoot)
    // Trust badge now lives on the meta card; trust value is still printed.
    expect(normalized).toContain("trust")
    expect(normalized).toContain("[full]")
    expect(normalized).toContain("Fork of opencode focused on Positronic agent workflows.")
    // Opened marker now uses bullets instead of "yes/no" prose.
    expect(normalized).toContain("opened")
    expect(normalized).toContain("since 5m ago")
    // Journal fallback text moved to the dedicated journal card.
    expect(normalized).toContain("journal: unavailable")
  } finally {
    app.renderer.destroy()
  }
})

test("ProjectDetail renders the journal summary when the journal is loaded", async () => {
  const app = await testRender(
    () => (
      <box width={140} height={32}>
        <ProjectDetail api={api} summary={summary} journal={journal} ageMs={5 * 60_000} />
      </box>
    ),
    { width: 140, height: 32 },
  )

  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    expect(frame).toContain("journal: 2 entries, last 1m ago")
  } finally {
    app.renderer.destroy()
  }
})

test("ProjectDetail renders the journal error message when loading failed", async () => {
  const app = await testRender(
    () => (
      <box width={140} height={32}>
        <ProjectDetail api={api} summary={summary} journalError="404 Not Found" ageMs={5 * 60_000} />
      </box>
    ),
    { width: 140, height: 32 },
  )

  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    const normalized = frame.replaceAll(/\s+/g, " ")
    // The error line may wrap if the right pane is narrow — normalize
    // whitespace before substring matching.
    expect(normalized).toContain("journal-failure-after-open: project opened, but Journal is unavailable: 404 Not")
    expect(normalized).toContain("Found")
  } finally {
    app.renderer.destroy()
  }
})

test("ProjectDetail splits into five cards (identity / meta / journal / files / activity)", async () => {
  // The 5-card layout was the core deliverable of the dossier-density
  // pass: each card presents a coherent group of fields so the operator
  // can scan the right pane like a structured report instead of a flat
  // dump. We assert each card's title is present in the rendered frame.
  const app = await testRender(
    () => (
      <box width={140} height={32}>
        <ProjectDetail
          api={api}
          summary={summary}
          journal={journal}
          ageMs={5 * 60_000}
          sensitivePaths={[".env", ".env.*", "**/.env", "**/.env.*"]}
        />
      </box>
    ),
    { width: 140, height: 32 },
  )

  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    // All five card titles render when the right pane is fully populated.
    expect(frame).toContain("IDENTITY")
    expect(frame).toContain("META")
    expect(frame).toContain("JOURNAL")
    expect(frame).toContain("FILES")
    expect(frame).toContain("ACTIVITY")
    // The journal card surfaces the 3 most-recent entries inline.
    // Normalize whitespace so wrapped entries (e.g. "started
    // planning" → "started\nplanning") still match.
    const normalized = frame.replaceAll(/\s+/g, " ")
    expect(normalized).toContain("started planning")
    expect(normalized).toContain("approved plan")
    // The files card surfaces stats derived from `summary.stats`.
    expect(frame).toContain("12")
    expect(frame).toContain("sensitive")
    // The files card also surfaces the policy paths passed in via props.
    expect(frame).toContain(".env")
  } finally {
    app.renderer.destroy()
  }
})
