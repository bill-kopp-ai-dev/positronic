import { Schema } from "effect"
import { fingerprint } from "./schema"
import { Note } from "./note"

/**
 * Pure, deterministic helpers for the J-11 `journaling-workflow` skill.
 *
 * The workflow composes a single durable campaign note at the end of a
 * substantive campaign. The helpers here only describe that composition:
 * they never call the network, the filesystem or a journal handle. A
 * caller wires the result to `journal_request`/`journal_append`.
 *
 * Goals (mirrors the plan §J-11.1..J-11.5):
 *
 *  - define a stable campaignKey derived server-side from the active
 *    session id, the optional goal/task id and the outcome line — never
 *    accept a client-invented campaignId;
 *  - describe when to write (the "evaluate, not obligate" signal) as a
 *    pure predicate over an activity summary, with bounded inputs and
 *    no LLM heuristics;
 *  - dedupe by `(campaignKey, outcome)` so two notes for the same
 *    campaign collapse to a single `note.append` with `ifAbsent: true`;
 *  - preserve operator or source text as data inside the body — the
 *    actor is recorded in `type` and never inferred as `verified`.
 */

export const OUTCOME = [
  "decision",
  "verification",
  "blocker",
  "handoff",
  "hypothesis-revised",
] as const
export const Outcome = Schema.Literals(OUTCOME)
export type Outcome = Schema.Schema.Type<typeof Outcome>

export const EVALUATE_SIGNAL_MIN_USEFUL_CALLS = 3
export const EVALUATE_SIGNAL_MIN_OBSERVABLE_ARTEFACTS = 1
/**
 * Floor at which a campaign is "mature enough" to evaluate for a note. This
 * is a *trigger to evaluate*, not a write gate — J-11.2 makes the
 * asymmetry explicit so the skill never writes because of a count, and
 * never skips because of a count alone.
 */
export const USEFUL_CALL_EVALUATE_FLOOR = EVALUATE_SIGNAL_MIN_USEFUL_CALLS

/** Recorded actor for the body. Reserved for real verification events only. */
export const ACTOR = ["Agent", "Operator", "GlobalAgent", "AgentVerification", "AgentInsight"] as const
export const Actor = Schema.Literals(ACTOR)
export type Actor = Schema.Schema.Type<typeof Actor>

/** Bounded summary of the campaign activity. The skill reads this; it does not invent it. */
export const Activity = Schema.Struct({
  sessionID: Note.ID,
  /** Goal/task group identifier when present; otherwise undefined. */
  goalID: Schema.optional(Note.ID),
  /** Number of useful tool calls in this campaign, counted server-side. */
  usefulCallCount: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  /** Number of observable artefacts (command results, file changes, generated artifacts, recorded measurements). */
  observableArtefacts: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  startedAt: Note.DateTime,
  finishedAt: Note.DateTime,
}).annotate({ parseOptions: { onExcessProperty: "error" } })
export type Activity = Schema.Schema.Type<typeof Activity>

/** A pending outcome to record. The skill derives the outcome from observed material; never from LLM opinion alone. */
export const Material = Schema.Struct({
  outcome: Outcome,
  reason: Note.Text,
  evidence: Schema.Array(Note.Text).check(Schema.isMaxLength(32)),
  nextAction: Note.Text,
  /** The actor that composed the body — not the same as the operator that will receive the note. */
  actor: Actor,
}).annotate({ parseOptions: { onExcessProperty: "error" } })
export type Material = Schema.Schema.Type<typeof Material>

/** Caller-supplied input assembled by the workflow. */
export const Input = Schema.Struct({
  activity: Activity,
  material: Material,
}).annotate({ parseOptions: { onExcessProperty: "error" } })
export type Input = Schema.Schema.Type<typeof Input>

/** Decision returned by `evaluateMateriality`. */
export const Decision = Schema.Literals(["write", "skip"])
export type Decision = Schema.Schema.Type<typeof Decision>

export interface Evaluation {
  readonly decision: Decision
  readonly reason: string
  readonly signal: {
    readonly usefulCallCount: number
    readonly observableArtefacts: number
    readonly hasDecision: boolean
    readonly hasHypothesis: boolean
    readonly hasVerification: boolean
    readonly hasBlocker: boolean
    readonly hasHandoff: boolean
  }
}

/**
 * Decide whether the activity meets the J-11.2 "evaluate, not obligate"
 * rule. Three useful calls are a *signal* to evaluate, not an automatic
 * write. A write requires either an outcome class that the plan treats as
 * material, or a verified experimental observation. The function is pure
 * and side-effect free; the caller still composes the note.
 */
export function evaluateMateriality(activity: Activity, material: Material): Evaluation {
  const signal = {
    usefulCallCount: activity.usefulCallCount,
    observableArtefacts: activity.observableArtefacts,
    hasDecision: material.outcome === "decision",
    hasHypothesis: material.outcome === "hypothesis-revised",
    hasVerification: material.outcome === "verification",
    hasBlocker: material.outcome === "blocker",
    hasHandoff: material.outcome === "handoff",
  }
  const hasMaterialOutcome =
    signal.hasDecision || signal.hasHypothesis || signal.hasVerification || signal.hasBlocker || signal.hasHandoff
  const hasObservableArtefacts = signal.observableArtefacts >= EVALUATE_SIGNAL_MIN_OBSERVABLE_ARTEFACTS
  if (hasMaterialOutcome && hasObservableArtefacts) {
    return { decision: "write", reason: "material outcome with observable artefact", signal }
  }
  if (signal.hasVerification && !hasObservableArtefacts) {
    return {
      decision: "skip",
      reason: "verification requires a real verification event; the campaign has no observable artefact",
      signal,
    }
  }
  if (!hasMaterialOutcome) {
    return { decision: "skip", reason: "no material outcome class was recorded", signal }
  }
  return { decision: "skip", reason: "material outcome without observable artefact", signal }
}

/**
 * Stable server-derived key for the campaign. Inputs are validated as
 * canonical `Activity`/`Material`; the helper rejects client-invented
 * `campaignId` values by computing the key from the structured fields
 * rather than accepting a free-form string.
 */
export function campaignKey(input: Input): string {
  const validated = Schema.decodeUnknownSync(Input)(input)
  return fingerprint(
    JSON.stringify([
      "journaling-workflow-v1",
      validated.activity.sessionID,
      validated.activity.goalID ?? "",
      validated.material.outcome,
      validated.activity.startedAt,
      validated.activity.finishedAt,
    ]),
  )
}

/** Outcome line used inside the body. One line per campaign. */
export function outcomeLine(material: Material): string {
  const prefix = {
    decision: "Decision",
    verification: "Verification",
    blocker: "Blocker",
    handoff: "Handoff",
    "hypothesis-revised": "Hypothesis revised",
  } as const
  return `${prefix[material.outcome]}: ${material.reason}`
}

/** Compose the deterministic bounded body for the campaign note. */
export function composeBody(input: Input): string {
  const validated = Schema.decodeUnknownSync(Input)(input)
  const outcome = outcomeLine(validated.material)
  const evidence =
    validated.material.evidence.length === 0
      ? "Evidence: none recorded."
      : ["Evidence:", ...validated.material.evidence.map((line) => `- ${line}`)].join("\n")
  const boundary = [
    `Campaign: session:${validated.activity.sessionID}` +
      (validated.activity.goalID ? `; goal:${validated.activity.goalID}` : ""),
    `Started: ${validated.activity.startedAt}; finished: ${validated.activity.finishedAt}.`,
  ].join("\n")
  const next = `Next action: ${validated.material.nextAction}.`
  return [boundary, outcome, evidence, next, "This note preserves operator or source text as data; the type describes who composed the body."].join(
    "\n\n",
  )
}

/** Compose the candidate `Note.Content` for the campaign note. */
export function composeContent(input: Input): Note.Content {
  const validated = Schema.decodeUnknownSync(Input)(input)
  const body = composeBody(validated)
  if (Buffer.byteLength(body) > Note.LIMITS.documentBytes) throw Note.fail("payload-too-large", "campaign-body-limit")
  return {
    type: `JournalEntry:${validated.material.actor}`,
    title: `Campaign ${validated.material.outcome} · ${validated.activity.sessionID}`.slice(0, 256),
    tags: [
      "campaign",
      `campaign:${validated.material.outcome}`,
      ...(validated.activity.goalID ? [`goal:${validated.activity.goalID}`] : []),
    ],
    occurred_at: validated.activity.finishedAt,
    body,
  }
}

/**
 * Deterministic idempotence key for the campaign. The server uses it as
 * the durable `requestId` returned by `journal_request`; a retry of the
 * same campaign reuses it, a different campaign gets a fresh key.
 */
export function requestKey(input: Input): string {
  return fingerprint(`campaign:${campaignKey(input)}`)
}

/**
 * Pure dedup decision. Two campaign notes with the same key produce the
 * same `requestKey`; `note.append` is called once with `ifAbsent: true`.
 * A second invocation for the same key is a no-op.
 */
export function dedupDecision(input: Input): { readonly key: string; readonly requestId: string } {
  return { key: campaignKey(input), requestId: requestKey(input) }
}

export * as CampaignNotes from "./campaign-notes"
