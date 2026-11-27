/**
 * Activity panel — correlation of the sources.
 *
 * Phase 2 of POSITRONIC_TUI_ACTIVITY_PANEL_PLAN.md. Every source reports its
 * own evidence: the agenda reports an occurrence, the inbox reports an
 * admission, the delegation reports a child, the shell receipt reports a
 * process. Those records describe the same piece of work from different
 * angles, so the panel folds them into one row instead of counting the
 * occurrence, its input and its child as three jobs.
 *
 * The fold is by origin identity. An input and a delegation that name the
 * same `scheduleID` and `runID` belong to the occurrence the agenda reported.
 * What cannot be folded stays on its own row, because the panel then shows
 * evidence it has and nothing it does not have.
 *
 * The states of the facets stay separate. A run can be finished while its
 * child is still active, a tool can have returned while work is pending, and
 * a cancel can be requested while the work continues. The panel shows each
 * state on its own line and marks the divergence instead of collapsing it
 * into one verdict.
 */

import type { GoalRecord } from "../goals/types"
import type {
  ActivityAction,
  ActivityDelegation,
  ActivityEntry,
  ActivityInput,
  ActivityOrigin,
  ActivityProcess,
  SessionActivity,
  WorkFacets,
  WorkItem,
  WorkLinks,
  WorkState,
} from "./types"

/** The identity of one occurrence: the schedule that fired and the run it made. */
export function occurrenceKey(scheduleID: string, runID: string): string {
  return `${scheduleID}:${runID}`
}

function occurrenceOf(entry: ActivityEntry): { scheduleID: string; runID: string } | undefined {
  if (!entry.scheduleID || !entry.runID) return undefined
  return { scheduleID: entry.scheduleID, runID: entry.runID }
}

function originKey(origin: ActivityOrigin | undefined): string | undefined {
  if (origin?.type !== "schedule") return undefined
  return occurrenceKey(origin.scheduleID, origin.runID)
}

function inputTitle(input: ActivityInput): string {
  if (input.origin?.type === "goal") return "goal continuation"
  if (input.origin?.type === "delegation") return "delegated input"
  if (input.origin?.type === "schedule") return "scheduled input"
  return "input"
}

function delegationTitle(delegation: ActivityDelegation): string {
  if (delegation.origin.type === "schedule") return "scheduled child"
  return "delegated child"
}

function delegationStatus(delegation: ActivityDelegation): string {
  if (delegation.outcome) return delegation.outcome
  if (delegation.cancelRequested) return `${delegation.phase} · cancel requested`
  return delegation.phase
}

/** The coarse state of a facet, used to tell a divergence from a progression. */
function occurrenceState(facet: NonNullable<WorkFacets["occurrence"]>): WorkState {
  if (facet.state === "complete" || facet.state === "success" || facet.state === "completed") return "done"
  if (
    facet.state === "failed" ||
    facet.state === "error" ||
    facet.state === "blocked" ||
    facet.state === "denied" ||
    facet.state === "skipped"
  )
    return "failed"
  if (facet.state === "running" || facet.state === "started" || facet.state === "pending") return "running"
  return "unknown"
}

function inputState(facet: NonNullable<WorkFacets["input"]>): WorkState {
  if (facet.state === "promoted") return "done"
  if (facet.state === "dispositioned") return facet.disposition === "blocked" ? "failed" : "done"
  return "pending"
}

function delegationState(facet: NonNullable<WorkFacets["delegation"]>): WorkState {
  if (facet.phase === "terminal") {
    if (facet.outcome === "success") return "done"
    if (facet.outcome === "failure" || facet.outcome === "cancelled") return "failed"
    return "unknown"
  }
  if (facet.phase === "progress" || facet.phase === "active" || facet.phase === "cancel_requested") return "running"
  return "pending"
}

function processState(facet: NonNullable<WorkFacets["process"]>): WorkState {
  if (facet.state === "running" || facet.state === "reserved") return "running"
  if (facet.state === "completed") return "done"
  if (facet.state === "error" || facet.state === "cancelled") return "failed"
  return "unknown"
}

/** The state of every facet that carries one, each on its own. */
export function facetStates(item: WorkItem): ReadonlyArray<{ readonly label: string; readonly state: WorkState }> {
  const facets = item.facets
  const states: { label: string; state: WorkState }[] = []
  if (facets.occurrence) states.push({ label: "occurrence", state: occurrenceState(facets.occurrence) })
  if (facets.input) states.push({ label: "input", state: inputState(facets.input) })
  if (facets.delegation) states.push({ label: "delegation", state: delegationState(facets.delegation) })
  if (facets.process) states.push({ label: "process", state: processState(facets.process) })
  return states
}

/**
 * True when two facets disagree. A finished run with a live child, a returned
 * tool with pending work and a requested cancel with running work are all
 * normal states the operator must see apart.
 */
export function isDivergent(item: WorkItem): boolean {
  const states = facetStates(item).map((facet) => facet.state)
  return new Set(states).size > 1
}

function occurrenceItem(entry: ActivityEntry): WorkItem {
  const facets: WorkFacets = {
    occurrence: {
      state: entry.status,
      ...(entry.attempts !== undefined ? { attempts: entry.attempts } : {}),
      ...(entry.reasonCode ? { reasonCode: entry.reasonCode } : {}),
      ...(entry.at !== undefined ? { startedAt: entry.at } : {}),
      ...(entry.finishedAt !== undefined ? { finishedAt: entry.finishedAt } : {}),
      ...(entry.detail ? { detail: entry.detail } : {}),
      ...(entry.fixedShell ? { fixedShell: true } : {}),
      ...(entry.events ? { events: entry.events } : {}),
    },
  }
  const links: WorkLinks = {
    ...(entry.scheduleID ? { scheduleID: entry.scheduleID } : {}),
    ...(entry.scheduleName ? { scheduleName: entry.scheduleName } : {}),
    ...(entry.runID ? { runID: entry.runID } : {}),
    ...(entry.messageID ? { messageID: entry.messageID } : {}),
  }
  return {
    id: entry.id,
    kind: "occurrence",
    title: entry.scheduleName ?? entry.title,
    status: entry.status,
    ...(entry.at !== undefined ? { at: entry.at } : {}),
    facets,
    links,
  }
}

function inputItem(input: ActivityInput): WorkItem {
  const links: WorkLinks = {
    messageID: input.messageID,
    ...(input.origin ? { origin: input.origin } : {}),
  }
  return {
    id: `input:${input.messageID}`,
    kind: "input",
    title: inputTitle(input),
    status: input.state,
    at: input.admittedAt,
    facets: {
      input: {
        state: input.state,
        delivery: input.delivery,
        ...(input.disposition ? { disposition: input.disposition } : {}),
        admittedAt: input.admittedAt,
      },
    },
    links,
  }
}

function delegationItem(delegation: ActivityDelegation): WorkItem {
  const links: WorkLinks = {
    childSessionID: delegation.childSessionID,
    delegationID: delegation.id,
  }
  return {
    id: `delegation:${delegation.id}`,
    kind: "delegation",
    title: delegationTitle(delegation),
    status: delegationStatus(delegation),
    ...(delegation.finishedAt !== undefined ? { at: delegation.finishedAt } : {}),
    facets: {
      delegation: {
        state: delegation.state,
        phase: delegation.phase,
        ...(delegation.outcome ? { outcome: delegation.outcome } : {}),
        cancelRequested: delegation.cancelRequested,
        childSessionID: delegation.childSessionID,
        origin: delegation.origin.type,
        ...(delegation.finishedAt !== undefined ? { finishedAt: delegation.finishedAt } : {}),
      },
    },
    links,
  }
}

function processItem(process: ActivityProcess): WorkItem {
  return {
    id: `process:${process.id}`,
    kind: "process",
    title: "shell job",
    status: process.cancelRequested ? `${process.state} · cancel requested` : process.state,
    facets: {
      process: {
        id: process.id,
        state: process.state,
        cancelRequested: process.cancelRequested,
        ...(process.reason ? { reason: process.reason } : {}),
      },
    },
    links: {},
  }
}

/**
 * The work of one session, with the evidence of every source folded into it.
 *
 * The occurrences come from the agenda source. The inbox, the delegations and
 * the processes come from the session read. An input or a delegation that
 * names an occurrence joins that occurrence; anything else keeps its own row.
 */
export function workItems(input: {
  readonly occurrences: readonly ActivityEntry[]
  readonly activity?: SessionActivity
}): readonly WorkItem[] {
  const items = new Map<string, WorkItem>()
  const order: string[] = []

  const upsert = (key: string, item: WorkItem) => {
    if (!items.has(key)) order.push(key)
    items.set(key, item)
  }

  input.occurrences.forEach((entry) => {
    const occurrence = occurrenceOf(entry)
    if (!occurrence) {
      upsert(entry.id, occurrenceItem(entry))
      return
    }
    upsert(occurrenceKey(occurrence.scheduleID, occurrence.runID), occurrenceItem(entry))
  })

  const activity = input.activity
  const inputs = [...(activity?.inbox?.pending ?? []), ...(activity?.inbox?.settled ?? [])]
  inputs.forEach((entry) => {
    const key = originKey(entry.origin)
    const existing = key ? items.get(key) : undefined
    if (!existing) {
      upsert(`input:${entry.messageID}`, inputItem(entry))
      return
    }
    items.set(key!, {
      ...existing,
      facets: {
        ...existing.facets,
        input: {
          state: entry.state,
          delivery: entry.delivery,
          ...(entry.disposition ? { disposition: entry.disposition } : {}),
          admittedAt: entry.admittedAt,
        },
      },
      links: { ...existing.links, messageID: entry.messageID, ...(entry.origin ? { origin: entry.origin } : {}) },
    })
  })

  const delegations = activity?.delegations ?? []
  delegations.forEach((delegation) => {
    const key =
      delegation.origin.type === "schedule"
        ? occurrenceKey(delegation.origin.scheduleID, delegation.origin.runID)
        : undefined
    const existing = key ? items.get(key) : undefined
    if (!existing) {
      upsert(`delegation:${delegation.id}`, delegationItem(delegation))
      return
    }
    items.set(key!, {
      ...existing,
      facets: {
        ...existing.facets,
        delegation: {
          state: delegation.state,
          phase: delegation.phase,
          ...(delegation.outcome ? { outcome: delegation.outcome } : {}),
          cancelRequested: delegation.cancelRequested,
          childSessionID: delegation.childSessionID,
          origin: delegation.origin.type,
          ...(delegation.finishedAt !== undefined ? { finishedAt: delegation.finishedAt } : {}),
        },
      },
      links: {
        ...existing.links,
        childSessionID: delegation.childSessionID,
        delegationID: delegation.id,
      },
    })
  })

  const processes = activity?.processes ?? []
  processes.forEach((process) => upsert(`process:${process.id}`, processItem(process)))

  return order
    .map((key) => items.get(key)!)
    .sort((left, right) => (right.at ?? 0) - (left.at ?? 0))
}

/** The goal is a state of the session, not a piece of work, but it is shown as one row. */
export function goalWork(goal: GoalRecord): WorkItem {
  return {
    id: goal.id,
    kind: "goal",
    title: goal.objective,
    status: goal.status,
    at: goal.updatedAt,
    facets: {},
    links: {},
  }
}

/**
 * The action the selected work supports.
 *
 * The action belongs to the source that owns the evidence:
 *
 * - an occurrence of the agenda, and the child it opened, are cancelled by
 *   the agenda, which knows the run and the delegation it owns;
 * - a delegation the session opened itself is cancelled by the session;
 * - a shell job the session owns is stopped by the session.
 *
 * A work with no owner of its own, such as a pending input of a human, has
 * no action at all.
 */
export function actionFor(item: WorkItem | undefined): ActivityAction | undefined {
  if (!item) return undefined
  const delegation = item.facets.delegation
  const occurrence = item.facets.occurrence
  const links = item.links
  if (delegation?.origin === "schedule" || occurrence?.fixedShell) {
    if (!links.scheduleID || !links.scheduleName || !links.runID) return undefined
    return {
      kind: "agenda",
      workID: occurrenceKey(links.scheduleID, links.runID),
      scheduleID: links.scheduleID,
      scheduleName: links.scheduleName,
      runID: links.runID,
      label: occurrence?.fixedShell ? "cancel the fixed shell run" : "cancel the agenda run and its child",
    }
  }
  if (delegation) {
    if (!links.delegationID) return undefined
    return {
      kind: "delegation",
      workID: `delegation:${links.delegationID}`,
      delegationID: links.delegationID,
      label: "cancel the delegation",
    }
  }
  if (item.facets.process) {
    return {
      kind: "process",
      workID: `process:${item.facets.process.id}`,
      jobID: item.facets.process.id,
      label: "stop the shell job",
    }
  }
  return undefined
}

/**
 * How many entries the bound of the read left out.
 *
 * The source says how many entries it has. Without that number the cut of the
 * bound is unknown, and the panel does not claim one.
 */
export function omittedByBound(total: number | undefined, read: number): number {
  if (total === undefined) return 0
  return Math.max(0, total - read)
}

/**
 * The outcome confirmed by the state read back after the action.
 *
 * The answer of the operation is not the outcome: the outcome is what the
 * source reports for the original identity after the action. A work that the
 * re-read no longer knows has no confirmed outcome, and the panel says so.
 */
export function confirmedOutcome(
  items: readonly WorkItem[],
  action: ActivityAction,
): { readonly label: string; readonly status: string } | undefined {
  const item = items.find((entry) => entry.id === action.workID)
  if (!item) return undefined
  const delegation = item.facets.delegation
  const process = item.facets.process
  if (action.kind === "process") return { label: "process", status: process?.state ?? item.status }
  if (delegation) return { label: "delegation", status: delegation.outcome ?? delegation.phase }
  return { label: "run", status: item.facets.occurrence?.state ?? item.status }
}

/**
 * The lifecycle of one work: admission, promotion, execution and outcome.
 *
 * Every phase carries the evidence of the source that reports it, and says
 * so when no source reports it. The panel never fills a gap with a guess.
 */
export function lifecycle(item: WorkItem): ReadonlyArray<{ readonly phase: string; readonly evidence: string }> {
  const facets = item.facets
  const input = facets.input
  const delegation = facets.delegation
  const occurrence = facets.occurrence
  const process = facets.process
  return [
    {
      phase: "admission",
      evidence: input
        ? `admitted as ${input.delivery} · ${input.state}`
        : delegation
          ? `child ${delegation.state}`
          : "no evidence",
    },
    {
      phase: "promotion",
      evidence: input
        ? input.state === "promoted"
          ? "promoted into the session"
          : input.state === "dispositioned"
            ? `dispositioned (${input.disposition ?? "unknown"})`
            : "not promoted yet"
        : "no evidence",
    },
    {
      phase: "execution",
      evidence: occurrence
        ? `run ${occurrence.state}`
        : delegation
          ? `child ${delegation.phase}`
          : process
            ? `process ${process.state}`
            : "no evidence",
    },
    {
      phase: "outcome",
      evidence: occurrence?.finishedAt !== undefined
        ? `run ${occurrence.state}${occurrence.reasonCode ? ` · ${occurrence.reasonCode}` : ""}`
        : delegation?.outcome
          ? `child ${delegation.outcome}`
          : process && process.state !== "running" && process.state !== "reserved"
            ? `process ${process.state}`
            : "no evidence yet",
    },
  ]
}
