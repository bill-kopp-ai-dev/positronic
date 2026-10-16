/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import { ScrollBoxRenderable, type Renderable } from "@opentui/core"
import { JournalHarness } from "./journal-harness"
import { JournalFixtures } from "./journal-fixtures"

function descendants(node: Renderable): Renderable[] {
  return [node, ...node.getChildren().flatMap(descendants)]
}

test("publication without F5 preserves the reading scroll and a confirmation's typed reason", async () => {
  let synced = false
  const published = Promise.withResolvers<void>()
  const projection = () => ({
    index: "current",
    memory: synced ? "synced" : "pending",
    memoryDiagnostic: { state: synced ? "synced" : "queued", retryable: !synced },
  })
  const view = await JournalHarness.mount({
    request: async (path) => {
      if (path.includes("?")) return Response.json({ ...JournalFixtures.page(), projectionStatus: projection() })
      if (synced) published.resolve()
      return Response.json({
        ...JournalFixtures.managedDetail(),
        body: Array.from({ length: 80 }, (_, i) => `Reading line ${i}`).join("\n\n"),
        syncStatus: synced ? "synced" : "pending",
        projectionStatus: projection(),
      })
    },
  })
  try {
    await view.frame()
    const reading = descendants(view.app.renderer.root).find(
      (node): node is ScrollBoxRenderable => node instanceof ScrollBoxRenderable,
    )
    expect(reading).toBeDefined()
    reading!.scrollTop = 12
    await view.key("p")
    view.app.mockInput.typeText("Keep this reason")
    await view.frame()
    const top = reading!.scrollTop
    synced = true
    await published.promise
    await view.frame()
    expect(await view.frame()).toContain("Keep this reason")
    expect(reading!.scrollTop).toBe(top)
    await view.key("\u001b")
    const frame = await view.frame()
    expect(frame).not.toContain("Sync: pending")
    expect(frame).not.toContain("Memory pending")
    expect(view.calls.every((call) => !call.method || call.method === "GET")).toBeTrue()
  } finally {
    view.app.renderer.destroy()
  }
})
