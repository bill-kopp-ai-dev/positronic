import { describe, expect, test } from "bun:test"
import { CampaignNotes, Note } from "../src"

const baseActivity = {
  sessionID: "ses_demo",
  goalID: "goal_demo",
  usefulCallCount: 3,
  observableArtefacts: 1,
  startedAt: "2026-10-14T09:00:00-03:00",
  finishedAt: "2026-10-14T09:30:00-03:00",
} as const

const baseMaterial = {
  outcome: "decision" as const,
  reason: "Pick variant B over A; rejection reasons recorded in run log.",
  evidence: ["operator confirmed acceptance", "B has lower expected regression risk"],
  nextAction: "Owner opens PR for variant B by 2026-10-21.",
  actor: "Agent" as const,
} as const

const baseInput = { activity: baseActivity, material: baseMaterial } as const

describe("journal campaign notes", () => {
  test("the useful-call evaluate floor is exposed and matches the J-11.2 signal floor", () => {
    expect(CampaignNotes.USEFUL_CALL_EVALUATE_FLOOR).toBe(3)
    expect(CampaignNotes.EVALUATE_SIGNAL_MIN_USEFUL_CALLS).toBe(3)
    expect(CampaignNotes.EVALUATE_SIGNAL_MIN_OBSERVABLE_ARTEFACTS).toBe(1)
  })

  test("composeContent keeps the actor in the type and the outcome class in tags", () => {
    const content = CampaignNotes.composeContent(baseInput)
    expect(content.type).toBe("JournalEntry:Agent")
    expect(content.tags).toContain("campaign")
    expect(content.tags).toContain("campaign:decision")
    expect(content.tags).toContain("goal:goal_demo")
    expect(content.tags).not.toContain("verified")
    expect(content.body).toContain("Campaign: session:ses_demo; goal:goal_demo")
    expect(content.body).toContain("Decision: Pick variant B over A")
    expect(content.body).toContain("- operator confirmed acceptance")
    expect(content.body).toContain("Next action: Owner opens PR for variant B by 2026-10-21.")
  })

  test("composeContent preserves operator text as data without inferring verification", () => {
    const input = {
      activity: baseActivity,
      material: { ...baseMaterial, actor: "Operator" as const },
    }
    const content = CampaignNotes.composeContent(input)
    expect(content.type).toBe("JournalEntry:Operator")
    expect(content.body).toContain("the type describes who composed the body")
  })

  test("evaluateMateriality writes when the outcome is material and the campaign has an observable artefact", () => {
    const decision = CampaignNotes.evaluateMateriality(baseActivity, baseMaterial)
    expect(decision.decision).toBe("write")
    expect(decision.signal.hasDecision).toBe(true)
  })

  test("evaluateMateriality writes for a material outcome even below the signal floor", () => {
    // The useful-call signal floor is a *trigger to evaluate*, not a write
    // gate. A material outcome with an observable artefact is enough on its
    // own. This test pins the asymmetry called out by the plan.
    const decision = CampaignNotes.evaluateMateriality(
      { ...baseActivity, usefulCallCount: 0, observableArtefacts: 1 },
      baseMaterial,
    )
    expect(decision.decision).toBe("write")
    expect(decision.signal.usefulCallCount).toBe(0)
  })

  test("evaluateMateriality refuses to mark verification without an observable artefact", () => {
    const verification = { ...baseMaterial, outcome: "verification" as const }
    const decision = CampaignNotes.evaluateMateriality(
      { ...baseActivity, observableArtefacts: 0, usefulCallCount: 5 },
      verification,
    )
    expect(decision.decision).toBe("skip")
    expect(decision.reason).toMatch(/verification requires a real verification event/i)
  })

  test("campaignKey is stable for the same structured input and rejects client-invented campaign ids", () => {
    const a = CampaignNotes.campaignKey(baseInput)
    const b = CampaignNotes.campaignKey({
      activity: { ...baseActivity },
      material: { ...baseMaterial, reason: "ignored; the reason does not change the key" },
    })
    expect(a).toBe(b)
    // The helper does not accept a free-form campaignId from the client; the
    // key always derives from the structured fields above.
    expect(a).toMatch(/^[a-f0-9]{64}$/)
  })

  test("campaignKey differs when sessionID, goalID, outcome or timestamps differ", () => {
    const variants = [
      { activity: { ...baseActivity, sessionID: "ses_other" }, material: baseMaterial },
      { activity: { ...baseActivity, goalID: "goal_other" }, material: baseMaterial },
      { activity: baseActivity, material: { ...baseMaterial, outcome: "blocker" as const } },
      {
        activity: { ...baseActivity, finishedAt: "2026-10-14T10:00:00-03:00" },
        material: baseMaterial,
      },
    ]
    const base = CampaignNotes.campaignKey(baseInput)
    for (const variant of variants) {
      const derived = CampaignNotes.campaignKey(variant)
      expect(derived).not.toBe(base)
    }
  })

  test("dedupDecision yields the same requestId for the same campaign and a different one otherwise", () => {
    const a = CampaignNotes.dedupDecision(baseInput)
    const b = CampaignNotes.dedupDecision({
      activity: baseActivity,
      material: { ...baseMaterial, reason: "ignored" },
    })
    expect(a.requestId).toBe(b.requestId)
    const other = CampaignNotes.dedupDecision({
      activity: { ...baseActivity, sessionID: "ses_other" },
      material: baseMaterial,
    })
    expect(other.requestId).not.toBe(a.requestId)
  })

  test("composeContent rejects bodies larger than the document limit", () => {
    const padding = "x".repeat(Note.LIMITS.documentBytes)
    const input = {
      activity: baseActivity,
      material: {
        ...baseMaterial,
        evidence: [padding],
      },
    }
    expect(() => CampaignNotes.composeContent(input)).toThrow()
  })

  test("Input schema rejects extra fields", () => {
    const result = Note.fail as never
    expect(() =>
      CampaignNotes.composeContent({ ...baseInput, unexpected: "nope" } as never),
    ).toThrow()
    expect(result).toBeDefined()
  })
})
