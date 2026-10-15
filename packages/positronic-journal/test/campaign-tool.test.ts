import { describe, expect, test } from "bun:test"
import { CampaignTool } from "../src"
import * as Campaign from "../src/campaign-notes"

const baseActivity: Campaign.Activity = {
  sessionID: "session-fixture" as never,
  goalID: "goal-42" as never,
  usefulCallCount: 3,
  observableArtefacts: 1,
  startedAt: "2026-10-15T10:00:00.000Z",
  finishedAt: "2026-10-15T10:05:00.000Z",
}

describe("planCampaign — J-11 agêntic tool helper", () => {
  test("returns decision: write for material outcome with observable artefact", () => {
    const decision = CampaignTool.planCampaign({
      activity: baseActivity,
      material: {
        outcome: "decision",
        reason: "Adopt option B because of independent evidence",
        evidence: ["smoke test passes", "reviewer feedback accepted"],
        nextAction: "Implement option B in module X.",
        actor: "Agent",
      },
    })
    expect(decision.decision).toBe("write")
    expect(decision.content).toBeDefined()
    expect(decision.content!.title).toMatch(/decision/i)
    expect(decision.content!.body).toContain("Adopt option B")
    expect(decision.campaignKey).toBeTruthy()
    expect(decision.dedupKey).toBe(`${decision.campaignKey}:decision`)
  })

  test("returns decision: skip without content for empty campaigns", () => {
    const decision = CampaignTool.planCampaign({
      activity: { ...baseActivity, usefulCallCount: 0, observableArtefacts: 0 },
      material: {
        outcome: "decision",
        reason: "Adopt option B",
        evidence: [],
        nextAction: "Implement option B.",
        actor: "Agent",
      },
    })
    expect(decision.decision).toBe("skip")
    expect(decision.content).toBeUndefined()
  })

  test("forced=true returns content even when decision is skip", () => {
    const decision = CampaignTool.planCampaign({
      activity: { ...baseActivity, usefulCallCount: 0, observableArtefacts: 0 },
      material: {
        outcome: "decision",
        reason: "Edge case — agent forces the write",
        evidence: [],
        nextAction: "Override.",
        actor: "Operator",
      },
      forced: true,
    })
    expect(decision.decision).toBe("skip")
    expect(decision.content).toBeDefined()
    expect(decision.content!.body).toContain("Edge case")
  })

  test("dedupKey is stable for the same campaign + outcome", () => {
    const material: Campaign.Material = {
      outcome: "verification",
      reason: "Smoke test passed",
      evidence: ["exit code 0", "all assertions green"],
      nextAction: "Tag the release.",
      actor: "AgentVerification",
    }
    const first = CampaignTool.planCampaign({ activity: baseActivity, material })
    const second = CampaignTool.planCampaign({ activity: baseActivity, material })
    expect(first.dedupKey).toBe(second.dedupKey)
    expect(first.campaignKey).toBe(second.campaignKey)
  })

  test("dedupKey differs when the outcome changes", () => {
    const base: Campaign.Material = {
      outcome: "decision",
      reason: "Adopt option B",
      evidence: ["smoke test passes"],
      nextAction: "Implement option B.",
      actor: "Agent",
    }
    const blocker: Campaign.Material = { ...base, outcome: "blocker" }
    expect(CampaignTool.planCampaign({ activity: baseActivity, material: base }).dedupKey).not.toBe(
      CampaignTool.planCampaign({ activity: baseActivity, material: blocker }).dedupKey,
    )
  })
})
