import { describe, expect, test } from "bun:test"
import {
  actionForInstalled,
  confirmationForProposal,
  phraseFor,
} from "../../../src/feature-plugins/positronic/skills/actions"
import type { ProposalSummary } from "../../../src/feature-plugins/positronic/skills/types"

function makeProposal(overrides: Partial<ProposalSummary> = {}): ProposalSummary {
  return {
    id: "p-1",
    agentID: "agent-1",
    name: "release-mvp",
    scope: "global",
    scopeLabel: "Global Skill",
    status: "staged",
    operation: "update",
    createdAt: "2026-09-24T00:00:00.000Z",
    ...overrides,
  }
}

describe("actionForInstalled", () => {
  test("view is always direct for both scopes", () => {
    expect(actionForInstalled("local", "view", "x").kind).toBe("direct")
    expect(actionForInstalled("global", "view", "x").kind).toBe("direct")
  })

  test("local edit is direct (no gate)", () => {
    const r = actionForInstalled("local", "edit", "guide")
    expect(r.kind).toBe("direct")
  })

  test("local delete asks for the name (rm-I style)", () => {
    const r = actionForInstalled("local", "delete", "guide")
    expect(r.kind).toBe("confirm")
    if (r.kind !== "confirm") return
    expect(r.intent.kind).toBe("delete-local")
    expect(r.intent.name).toBe("guide")
    expect(r.phrase).toBe("guide")
  })

  test("global edit gates on 'update global skill <name>'", () => {
    const r = actionForInstalled("global", "edit", "release-mvp")
    expect(r.kind).toBe("confirm")
    if (r.kind !== "confirm") return
    expect(r.intent.kind).toBe("global")
    if (r.intent.kind !== "global") return
    expect(r.intent.operation).toBe("update")
    expect(r.intent.name).toBe("release-mvp")
    expect(r.intent.source).toBe("installed")
    expect(r.phrase).toBe("update global skill release-mvp")
  })

  test("global delete gates on 'delete global skill <name>'", () => {
    const r = actionForInstalled("global", "delete", "release-mvp")
    expect(r.kind).toBe("confirm")
    if (r.kind !== "confirm") return
    expect(r.phrase).toBe("delete global skill release-mvp")
  })
})

describe("confirmationForProposal", () => {
  test("local proposal approval is direct (no phrase)", () => {
    const r = confirmationForProposal(
      makeProposal({ scope: "project", name: "project-guide", scopeLabel: "Local Skill" }),
    )
    expect(r.kind).toBe("direct")
  })

  test.each([
    ["create", "create global skill release-mvp"],
    ["update", "update global skill release-mvp"],
    ["delete", "delete global skill release-mvp"],
  ])("global proposal '%s' gates on '%s'", (operation, expected) => {
    const r = confirmationForProposal(
      makeProposal({ operation: operation as "create" | "update" | "delete" }),
    )
    expect(r.kind).toBe("confirm")
    if (r.kind !== "confirm") return
    expect(r.phrase).toBe(expected)
    if (r.intent.kind !== "global") throw new Error("wrong intent kind")
    expect(r.intent.operation).toBe(operation as "create" | "update" | "delete")
    expect(r.intent.source).toBe("proposal")
    expect(r.intent.proposal).toEqual({ agentID: "agent-1", id: "p-1" })
  })
})

describe("phraseFor", () => {
  test("rm-I phrase is just the skill name", () => {
    expect(
      phraseFor({ kind: "delete-local", name: "project-guide" }),
    ).toBe("project-guide")
  })
  test("global phrase is '<op> global skill <name>'", () => {
    expect(
      phraseFor({
        kind: "global",
        operation: "create",
        name: "agent-of-the-week",
        source: "installed",
      }),
    ).toBe("create global skill agent-of-the-week")
  })
})
