import { describe, expect, test } from "bun:test"
import * as Transitions from "../src/transitions"
import type { Note } from "../src/note"

const base = {
  summary: {
    noteId: "note-a", conceptId: "concept-a", type: "Decision", title: "A", description: "", tags: [],
    generatedAt: "2026-10-16T12:00:00Z", status: "stable" as const, lifecycle: "active" as const,
    protected: false, archived: false, pendingReview: false, documentRevision: "a".repeat(64),
  },
  document: "", body: "", effectiveRights: { read: true, update: true, archive: true },
  syncStatus: "synced" as const, projectionStatus: { index: "current" as const, memory: "synced" as const },
  management: { rights: { setProtected: true, setLifecycle: true, flagForReview: true, resolveReview: true, restore: true },
    operationalRevision: 4, importance: 50, useCount: 0, reinforcementCount: 0, policyVersion: "v1", agingReasons: [], reviews: [] },
} as unknown as Transitions.Detail

const flag = { kind: "incomplete" as Note.FlagReview["kind"], confidence: 0.5 }

describe("journal category transitions", () => {
  test("plans lifecycle changes without changing overlapping protection or reviews", () => {
    const cold = { ...base, summary: { ...base.summary, lifecycle: "cold" as const } }
    expect(Transitions.planTransition(cold, "Active")).toEqual({ state: "ready", steps: [{ kind: "SetLifecycle", lifecycle: "active" }] })
    expect(Transitions.planTransition(cold, "Cold")).toEqual({ state: "no-change" })
    expect(Transitions.planTransition({ ...cold, summary: { ...cold.summary, protected: true } }, "Cold")).toEqual({ state: "no-change" })
    expect(Transitions.planTransition({ ...cold, summary: { ...cold.summary, protected: true } }, "Active")).toEqual({ state: "blocked", reason: "protected" })
    expect(Transitions.planTransition(base, "Protected")).toEqual({ state: "ready", steps: [{ kind: "SetProtected", protected: true }] })
    expect(Transitions.planTransition({ ...base, summary: { ...base.summary, protected: true } }, "Active")).toEqual({ state: "no-change" })
    expect(Transitions.planTransition({ ...base, summary: { ...base.summary, pendingReview: true } }, "Archived")).toEqual({ state: "ready", steps: [{ kind: "Archive" }] })
  })

  test("keeps reviews explicit and uses management reviews rather than the summary bit", () => {
    expect(Transitions.planTransition(base, "Pending Review")).toEqual({ state: "blocked", reason: "flag-input-required" })
    expect(Transitions.planTransition(base, "Pending Review", flag)).toEqual({ state: "ready", steps: [{ kind: "FlagReview", flagKind: "incomplete", confidence: 0.5 }] })
    const pending = { ...base, summary: { ...base.summary, pendingReview: false }, management: { ...base.management!, reviews: [{ status: "pending" }] } } as unknown as Transitions.Detail
    expect(Transitions.planTransition(pending, "Pending Review", flag)).toEqual({ state: "no-change" })
    for (const status of ["acknowledged", "resolved"] as const) {
      const closedReview = { ...base, management: { ...base.management!, reviews: [{ status }] } } as unknown as Transitions.Detail
      expect(Transitions.planTransition(closedReview, "Pending Review", flag).state).toBe("ready")
    }
  })

  test("validates flag values, archive rights, restore-first, and missing metadata", () => {
    expect(Transitions.planTransition(base, "Pending Review", { ...flag, confidence: Number.NaN })).toEqual({ state: "blocked", reason: "invalid-flag-input" })
    for (const confidence of [-0.01, 1.01, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])
      expect(Transitions.planTransition(base, "Pending Review", { ...flag, confidence })).toEqual({ state: "blocked", reason: "invalid-flag-input" })
    expect(Transitions.planTransition({ ...base, summary: { ...base.summary, archived: true } }, "Cold")).toEqual({ state: "restore-first", step: { kind: "Restore" }, destination: "Cold" })
    expect(Transitions.grantsFor({ kind: "Archive" }, { ...base, effectiveRights: { ...base.effectiveRights, archive: false } })).toEqual(["effectiveRights.archive"])
    expect(Transitions.grantsFor({ kind: "SetLifecycle", lifecycle: "cold" }, { ...base, management: undefined })).toEqual(["management.rights.setLifecycle"])
    expect(Transitions.grantsFor({ kind: "Restore" }, { ...base, summary: { ...base.summary, archived: true }, management: { ...base.management!, rights: { ...base.management!.rights, restore: false } } })).toEqual(["management.rights.restore"])
  })
})
