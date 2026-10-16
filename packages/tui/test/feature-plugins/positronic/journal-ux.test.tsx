/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import { CodeRenderable, type Renderable, TextTableRenderable } from "@opentui/core"
import { JournalHarness } from "./journal-harness"
import { JournalFixtures } from "./journal-fixtures"

const sizes = [
  { width: 80, height: 24 },
  { width: 120, height: 24 },
  { width: 120, height: 40 },
  { width: 160, height: 50 },
]
const title = "Percival Notes MCP · ação 日本語 👩🏽‍💻 · a complete title with enough context to distinguish similar notes"
const body =
  "# Reading first\n\nA **bold statement** and plain text.\n\n[Reference](https://example.com)\n\n> An authorized quotation\n\n| Source | Value |\n| --- | --- |\n| [Table link](https://example.com/table) | Example |\n\n```text\nInert code\n```"
const request = async (path: string) => {
  if (path.endsWith("/storage")) return Response.json(JournalFixtures.stats())
  if (path.endsWith("aging-candidates")) return Response.json({ items: [], protectedSpared: [], policyVersion: "v1" })
  if (path.includes("?")) return Response.json(JournalFixtures.page([{ ...JournalFixtures.summary(), title }]))
  return Response.json({ ...JournalFixtures.managedDetail({ ...JournalFixtures.summary(), title }), body })
}

function descendants(node: Renderable): Renderable[] {
  return [node, ...node.getChildren().flatMap(descendants)]
}

async function readMarkdown(view: Awaited<ReturnType<typeof JournalHarness.mount>>) {
  await view.frame()
  await Promise.all(
    descendants(view.app.renderer.root)
      .filter((node): node is CodeRenderable => node instanceof CodeRenderable)
      .map((node) => node.highlightingDone),
  )
  return view.frame()
}

test.each(sizes)("reading, health and forms at $width x $height", async (size) => {
  const view = await JournalHarness.mount({ ...size, request })
  try {
    await JournalFixtures.until(() => view.calls.length === 2)
    const list = await view.frame()
    expect(list).toContain("Needs review")
    expect(list).toContain("Global · t scope")
    expect(list).toContain("visible · 1 loaded")
    expect(list).toContain("1 results")
    expect(list).toContain("? Help")
    await view.key("\r")
    const content = await readMarkdown(view)
    expect(content).toContain("Percival Notes MCP · ação 日本語 👩🏽‍💻")
    expect(content).toContain("distinguish similar")
    expect(content).toContain("notes")
    expect(content).toContain("Reading first")
    expect(content).not.toContain("# Reading first")
    expect(content).not.toContain("**bold statement**")
    expect(content).not.toContain("noteId:")
    expect(content).toMatchSnapshot("content")
    view.app.renderer.resize(size.width === 80 ? 160 : 80, 24)
    await readMarkdown(view)
    view.app.renderer.resize(size.width, size.height)
    await readMarkdown(view)
    const codes = descendants(view.app.renderer.root).filter(
      (node): node is CodeRenderable => node instanceof CodeRenderable,
    )
    expect(codes.length).toBeGreaterThan(0)
    // The callback must remain installed after repeated native reconciliations.
    for (const code of codes) {
      const chunks = await code.onChunks?.([{ __isChunk: true, text: "link", link: { url: "https://example.com" } }], {
        content: "link",
        filetype: "markdown",
        syntaxStyle: code.syntaxStyle,
        highlights: [],
      })
      expect(
        chunks?.every((chunk) => !chunk.link),
        `inert code ${code.id}`,
      ).toBe(true)
    }
    for (const table of descendants(view.app.renderer.root).filter(
      (node): node is TextTableRenderable => node instanceof TextTableRenderable,
    ))
      expect(
        table.content.flat(2).every((chunk) => !chunk?.link),
        "inert table",
      ).toBe(true)
    expect(await view.key("i")).toContain("noteId: note-0")
    expect(await view.key("o")).toContain("Canonical OKF document")
    await view.key("s")
    await JournalFixtures.until(() => view.calls.some((call) => call.path.endsWith("aging-candidates")))
    const health = await view.frame()
    expect(health).toContain("Notes")
    expect(health).toContain("Storage")
    expect(health).toContain("Synchronization")
    expect(health).toContain("91%")
    expect(health).toMatchSnapshot("health")
    await view.key("s")
    await view.key("m")
    const picker = await view.frame()
    expect(picker).toContain("Already satisfied")
    expect(picker).toMatchSnapshot("move picker")
    await view.key("\u001b[B")
    await view.key("\r")
    const review = await view.frame()
    expect(review).toContain("Review and reason")
    expect(review + (await view.key("\u001b[6~"))).toContain("Destination: Cold")
    expect(view.calls.every((call) => !call.method || call.method === "GET")).toBe(true)
  } finally {
    view.app.renderer.destroy()
  }
})

test("search clearing, empty filters and layered back preserve scope and selection", async () => {
  const view = await JournalHarness.mount({
    width: 80,
    height: 24,
    request: async (path) => {
      if (path.includes("protected=true") || path.includes("text=missing"))
        return Response.json(JournalFixtures.page([]))
      return request(path)
    },
  })
  try {
    await JournalFixtures.until(() => view.calls.length === 2)
    expect(await view.key("3")).toContain("No protected notes available")
    expect(await view.frame()).not.toContain("Select a note to read")
    await view.key("1")
    await view.key("/")
    view.app.mockInput.typeText("missing")
    await view.key("\u001b")
    await JournalFixtures.until(() => view.calls.some((call) => call.path.includes("text=missing")))
    expect(await view.frame()).toContain("No results for this search")
    expect(await view.frame()).toContain("Ctrl+U clear")
    await view.key("\u0015")
    expect(await view.frame()).not.toContain("Search: missing")
    await view.key("/")
    view.app.mockInput.typeText("missing")
    await view.key("\u0015")
    expect(await view.frame()).not.toContain("Search: missing")
    await view.key("\r")
    await view.key("\r")
    await readMarkdown(view)
    await view.key("?")
    expect(await view.key("\u001b")).toContain("i Technical")
    expect(view.navigations).toEqual([])
    await view.key("\u001b")
    expect(await view.frame()).toContain("▶ NOTES")
    view.app.renderer.resize(160, 50)
    expect(await view.frame()).toContain("▶ Percival")
    await view.key("\u001b")
    expect(view.navigations).toHaveLength(1)
  } finally {
    view.app.renderer.destroy()
  }
})

test("move review fields capture focus and preserve canonical Pending Review confirmation", async () => {
  const writes: Record<string, unknown>[] = []
  const view = await JournalHarness.mount({
    width: 80,
    height: 24,
    request: async (path, init) => {
      if (path.endsWith("/requests")) return Response.json({ requestId: "ux-handle", expiresAt: Date.now() + 100000 })
      if (init?.method === "POST") {
        writes.push(JSON.parse(String(init.body)))
        return Response.json(JournalFixtures.mutation())
      }
      if (!path.includes("?"))
        return Response.json({
          ...JournalFixtures.managedDetail(),
          management: { ...JournalFixtures.managedDetail().management!, reviews: [] },
        })
      return Response.json(JournalFixtures.page())
    },
  })
  try {
    await JournalFixtures.until(() => view.calls.length === 2)
    await view.key("m")
    for (let index = 0; index < 3; index++) await view.key("\u001b[B")
    await view.key("\r")
    view.app.mockInput.typeText("Check source")
    await view.key("\r")
    expect(await view.frame()).toContain("Focus Review kind")
    await view.key("\t")
    expect(await view.frame()).toContain("▶ Review kind: incomplete")
    await view.key("\u001b[C")
    await view.key("\t")
    expect(await view.frame()).toContain("▶ Confidence: 0.5")
    await view.key("\u001b[C")
    await view.key("\t")
    await view.key("\r")
    const identity = await view.frame()
    expect(identity).toContain("MOVE Pending Review note-0")
    expect(identity).toContain("Typed confirmation")
    view.app.mockInput.typeText("MOVE Needs review note-0")
    await view.key("\r")
    expect(writes).toHaveLength(0)
    for (let index = 0; index < "MOVE Needs review note-0".length; index++) await view.key("\u007f")
    view.app.mockInput.typeText("MOVE Pending Review note-0")
    await view.key("\r")
    await JournalFixtures.until(() => writes.length === 1)
    expect(writes[0]).toMatchObject({ kind: "stale", confidence: 0.75, reason: "Check source" })
  } finally {
    view.app.renderer.destroy()
  }
})

test.each(sizes)("empty filters, empty search and access failure at $width x $height", async (size) => {
  let denied = false
  const view = await JournalHarness.mount({
    ...size,
    request: async (path) => {
      if (denied) return Response.json({ code: "read-denied", message: "private diagnostics" }, { status: 403 })
      if (path.includes("protected=true") || path.includes("text=missing"))
        return Response.json(JournalFixtures.page([]))
      return request(path)
    },
  })
  try {
    await JournalFixtures.until(() => view.calls.length === 2)
    expect(await view.key("3")).toContain("No protected notes available in this scope")
    expect(await view.frame()).not.toContain("Select a note to read")
    await view.key("1")
    await view.key("/")
    view.app.mockInput.typeText("missing")
    await view.key("\r")
    expect(await view.frame()).toContain("No results for this search")
    expect(await view.frame()).toContain("Ctrl+U clear")
    denied = true
    await view.key("\u001b[15~")
    const failure = await view.frame()
    expect(failure).toContain("Access forbidden")
    expect(failure).not.toContain("private diagnostics")
    expect(failure).not.toContain("Percival Notes MCP")
  } finally {
    view.app.renderer.destroy()
  }
})

test("mouse switches visible reading tabs without executing links", async () => {
  const view = await JournalHarness.mount({ width: 80, height: 24, request })
  try {
    await JournalFixtures.until(() => view.calls.length === 2)
    await view.key("\r")
    await readMarkdown(view)
    await view.app.mockMouse.click(28, 4)
    expect(await view.frame()).toContain("noteId: note-0")
    await view.app.mockMouse.click(6, 4)
    expect(await readMarkdown(view)).toContain("Reading first")
    expect(view.calls).toHaveLength(2)
  } finally {
    view.app.renderer.destroy()
  }
})
