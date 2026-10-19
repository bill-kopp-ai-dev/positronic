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
  test("covers every lifecycle/protection/archive combination for all five destinations", () => {
    const destinations = ["Active", "Cold", "Protected", "Pending Review", "Archived"] as const
    const flag = { kind: "incomplete" as const, confidence: 0.5 }
    let cases = 0

    for (const lifecycle of ["active", "cold"] as const) {
      for (const protectedNote of [false, true]) {
        for (const archived of [false, true]) {
          const detail = {
            ...base,
            summary: { ...base.summary, lifecycle, protected: protectedNote, archived },
          }
          for (const destination of destinations) {
            cases++
            const actual = Transitions.planTransition(detail, destination, flag)
            let expected: ReturnType<typeof Transitions.planTransition>
            if (archived) {
              expected = destination === "Archived"
                ? { state: "no-change" }
                : { state: "restore-first", step: { kind: "Restore" }, destination }
            } else if (destination === "Archived") {
              expected = protectedNote
                ? { state: "blocked", reason: "protected" }
                : { state: "ready", steps: [{ kind: "Archive" }] }
            } else if (destination === "Protected") {
              expected = protectedNote
                ? { state: "no-change" }
                : { state: "ready", steps: [{ kind: "SetProtected", protected: true }] }
            } else if (destination === "Pending Review") {
              expected = { state: "ready", steps: [{ kind: "FlagReview", flagKind: "incomplete", confidence: 0.5 }] }
            } else {
              const nextLifecycle = destination === "Active" ? "active" : "cold"
              expected = lifecycle === nextLifecycle
                ? { state: "no-change" }
                : protectedNote
                  ? { state: "blocked", reason: "protected" }
                  : { state: "ready", steps: [{ kind: "SetLifecycle", lifecycle: nextLifecycle }] }
            }
            expect(actual).toEqual(expected)
          }
        }
      }
    }
    expect(cases).toBe(40)
  })

  test("keeps existing review statuses explicit across all destinations", () => {
    const destinations = ["Active", "Cold", "Protected", "Pending Review", "Archived"] as const
    const statuses = ["pending", "acknowledged", "resolved"] as const
    for (const status of statuses) {
        const review = { ...base.management!.reviews[0], id: `review-${status}`, status, kind: "incomplete" }
      for (const destination of destinations) {
        const detail = {
          ...base,
          summary: { ...base.summary, pendingReview: status === "pending" },
          management: { ...base.management!, reviews: [review] },
        }
        const plan = Transitions.planTransition(detail, destination, flag)
        expect(detail.management?.reviews).toEqual([review])
        if (destination === "Pending Review" && status === "pending") {
          expect(plan).toEqual({ state: "no-change" })
          continue
        }
        expect(plan.state).not.toBe("blocked")
      }
    }
  })

  test("a pending review blocks duplicate Pending Review flags regardless of recall classification", () => {
    for (const kind of ["contradiction", "incomplete"] as const) {
      const detail = {
        ...base,
        summary: { ...base.summary, pendingReview: false },
        management: {
          ...base.management!,
          reviews: [{ ...base.management!.reviews[0], kind, status: "pending" as const }],
        },
      }
      expect(Transitions.planTransition(detail, "Pending Review", flag)).toEqual({ state: "no-change" })
    }
  })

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

  test("reports only the current step's missing rights and tolerates unavailable metadata", () => {
    const partial = {
      ...base,
      effectiveRights: { ...base.effectiveRights, archive: false },
      management: {
        ...base.management!,
        rights: { ...base.management!.rights, setLifecycle: false, setProtected: false, flagForReview: false },
      },
    }
    expect(Transitions.grantsFor({ kind: "Archive" }, partial)).toEqual(["effectiveRights.archive"])
    expect(Transitions.grantsFor({ kind: "SetLifecycle", lifecycle: "cold" }, partial)).toEqual(["management.rights.setLifecycle"])
    expect(Transitions.grantsFor({ kind: "SetProtected", protected: true }, partial)).toEqual(["management.rights.setProtected"])
    expect(Transitions.grantsFor({ kind: "FlagReview", flagKind: "incomplete", confidence: 0.5 }, partial)).toEqual([
      "management.rights.flagForReview",
    ])
    expect(Transitions.grantsFor({ kind: "Archive" }, { ...base, management: undefined })).toEqual([])
    expect(Transitions.planTransition({ ...base, management: undefined }, "Active")).toEqual({
      state: "no-change",
    })
    expect(Transitions.planTransition({ ...base, management: undefined }, "Pending Review", flag)).toEqual({
      state: "blocked",
      reason: "management-unavailable",
    })
  })
})
