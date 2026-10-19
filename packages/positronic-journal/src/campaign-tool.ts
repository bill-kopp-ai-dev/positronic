import { Schema } from "effect"
import * as Campaign from "./campaign-notes"

/**
 * J-11 — `journal_campaign_append` helper.
 *
 * Combines `evaluateMateriality` + `composeContent` into a single
 * deterministic decision object that a caller (skill or agêntic tool) can
 * wire straight to `journal_request` + `journal_append`. The helper is
 * pure: it never reads the filesystem, never signs a request and never
 * publishes anything.
 *
 * The `tool` layer in `opencode/src/positronic/journal/tools-v2.ts`
 * reuses this function to expose the high-level `journal_campaign_append`
 * to the agent. The skill `journaling-workflow` can also call it
 * directly when orchestrating 3 tools is impractical.
 */

export const CampaignAppendInput = Schema.Struct({
  activity: Campaign.Activity,
  material: Campaign.Material,
  /** When `true`, the helper returns the content even if `decision: "skip"`. */
  forced: Schema.optional(Schema.Boolean),
}).annotate({ parseOptions: { onExcessProperty: "error" } })
export type CampaignAppendInput = Schema.Schema.Type<typeof CampaignAppendInput>

export const CampaignAppendDecision = Schema.Struct({
  decision: Campaign.Decision,
  reason: Schema.String,
  campaignKey: Schema.String,
  dedupKey: Schema.String,
  content: Schema.optional(Schema.Struct({
    title: Schema.String,
    body: Schema.String,
    tags: Schema.Array(Schema.String),
    type: Schema.String,
  })),
  signal: Schema.Struct({
    usefulCallCount: Schema.Number,
    observableArtefacts: Schema.Number,
    hasDecision: Schema.Boolean,
    hasHypothesis: Schema.Boolean,
    hasVerification: Schema.Boolean,
    hasBlocker: Schema.Boolean,
    hasHandoff: Schema.Boolean,
  }),
}).annotate({ parseOptions: { onExcessProperty: "error" } })
export type CampaignAppendDecision = Schema.Schema.Type<typeof CampaignAppendDecision>

export function planCampaign(input: CampaignAppendInput): CampaignAppendDecision {
  const evaluation = Campaign.evaluateMateriality(input.activity, input.material)
  const campaignKey = Campaign.campaignKey({ activity: input.activity, material: input.material })
  // Dedup key is the campaignKey + outcome, which is what the workflow uses
  // to collapse repeated writes (`ifAbsent: true`).
  const dedupKey = `${campaignKey}:${input.material.outcome}`
  const decision: CampaignAppendDecision = {
    decision: evaluation.decision,
    reason: evaluation.reason,
    campaignKey,
    dedupKey,
    signal: {
      usefulCallCount: evaluation.signal.usefulCallCount,
      observableArtefacts: evaluation.signal.observableArtefacts,
      hasDecision: evaluation.signal.hasDecision,
      hasHypothesis: evaluation.signal.hasHypothesis,
      hasVerification: evaluation.signal.hasVerification,
      hasBlocker: evaluation.signal.hasBlocker,
      hasHandoff: evaluation.signal.hasHandoff,
    },
  }
  if (evaluation.decision === "skip" && !input.forced) return decision
  const content = Campaign.composeContent({ activity: input.activity, material: input.material })
  if (!content.title || !content.tags) throw new Error("Campaign composition omitted required note metadata")
  return {
    ...decision,
    content: { title: content.title, body: content.body, tags: content.tags, type: content.type },
  }
}

export * as CampaignTool from "./campaign-tool"
