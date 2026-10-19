import { describe, expect, test } from "bun:test"
import { flattenRows } from "../../../src/feature-plugins/positronic/skills/browse"
import type { ProposalSummary, SkillSummary } from "../../../src/feature-plugins/positronic/skills/types"

const skill = (name: string, scope: "global" | "local"): SkillSummary => ({
  name,
  scope,
  path: `/skills/${name}/SKILL.md`,
  description: `${name} description`,
  size: 100,
  mtime: 1,
})

const proposal = (
  name: string,
  scope: "global" | "project",
  operation: "create" | "update" | "delete" = "update",
): ProposalSummary => ({
  id: name,
  agentID: "agent-1",
  name,
  scope,
  scopeLabel: scope === "global" ? "Global Skill" : "Local Skill",
  status: "staged",
  operation,
  createdAt: "2026-09-24T00:00:00.000Z",
})

describe("flattenRows", () => {
  test("non-grouped: skills are flat rows with sequential indices", () => {
    const items = [skill("a", "global"), skill("b", "local")]
    const rows = flattenRows(items, false)
    expect(rows.length).toBe(2)
    expect(rows[0]?.kind).toBe("item")
    expect(rows[1]?.kind).toBe("item")
    if (rows[0]?.kind !== "item" || rows[1]?.kind !== "item") return
    expect(rows[0].index).toBe(0)
    expect(rows[1].index).toBe(1)
  })

  test("grouped: proposals split into Global Skill + Local Skill sections", () => {
    const items = [
      proposal("a", "global", "update"),
      proposal("b", "global", "delete"),
      proposal("c", "project", "create"),
    ]
    const rows = flattenRows(items, true)
    const headers = rows.filter((r) => r.kind === "header")
    const items2 = rows.filter((r) => r.kind === "item")
    expect(headers.length).toBe(2)
    expect((headers[0] as { label: string }).label).toBe("GLOBAL SKILL")
    expect((headers[1] as { label: string }).label).toBe("LOCAL SKILL")
    expect(items2.length).toBe(3)
    // The cursor is a single global index over items, so headers do not
    // consume index slots; the next item after a header continues the
    // global cursor.
    const indices = items2.map((r) => (r as { index: number }).index)
    expect(indices).toEqual([0, 1, 2])
  })

  test("grouped: empty group is omitted", () => {
    const items = [proposal("a", "global")]
    const rows = flattenRows(items, true)
    const headers = rows.filter((r) => r.kind === "header")
    expect(headers.length).toBe(1)
    expect((headers[0] as { label: string }).label).toBe("GLOBAL SKILL")
  })

  test("grouped on skills is a no-op (returns flat list)", () => {
    const items = [skill("a", "global"), skill("b", "local")]
    const rows = flattenRows(items, true)
    expect(rows.every((r) => r.kind === "item")).toBe(true)
  })
})
