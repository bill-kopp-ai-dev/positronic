/**
 * Activity panel — server reads.
 *
 * Phase 2 of POSITRONIC_TUI_ACTIVITY_PANEL_PLAN.md. The panel reuses the
 * reads that already have a consumer — the run history by schedule name that
 * the Schedule Workshop uses, the goal read of the Goal Workshop — and the
 * bounded read of the evidence the session owns.
 *
 * Three rules shape every call here:
 *
 * - The panel asks for one session scope, never for the history of every
 *   schedule. The schedule list is filtered by the session target before a
 *   single run is read, and each run read carries an explicit limit.
 * - The location is explicit. The goal read names the session in the path,
 *   so the server resolves its workspace, the run read carries the session
 *   directory as the `directory` query the routing middleware reads, and the
 *   activity read names the session in the path as well.
 * - Every answer is bounded. The activity read caps each of its lists and
 *   says how many entries the cap left out.
 */

import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { schedulesApi } from "../schedules/api"
import type { ScheduleRun, ScheduleSummary } from "../schedules/types"
import type { GoalReadResponse, GoalRecord } from "../goals/types"
import type {
  ActivityCancelAnswer,
  ActivityEntry,
  ActivityScope,
  ScheduleCancelAnswer,
  SessionActivity,
} from "./types"

/** How many schedules of one session get their history read. */
export const MAX_SCHEDULES = 5

/** How many runs of one schedule are read. */
export const RUN_LIMIT = 10

/** How many entries of each activity list one session read returns. */
export const ACTIVITY_LIMIT = 20

async function request<T>(api: TuiPluginApi, path: string, init?: RequestInit): Promise<T> {
  const response = await api.request(path, init)
  if (!response.ok)
    throw new Error(`${response.status} ${response.statusText}: ${await response.text().catch(() => "")}`)
  return (await response.json()) as T
}

/**
 * The session activity answer must carry every list. An answer without them
 * is a failed read, not an empty session, so the panel says so instead of
 * drawing a partial view.
 */
function activityAnswer(value: SessionActivity): SessionActivity {
  const inbox = value?.inbox
  if (
    !inbox ||
    !Array.isArray(inbox.pending) ||
    !Array.isArray(inbox.settled) ||
    !Array.isArray(value.delegations) ||
    !Array.isArray(value.processes)
  )
    throw new Error("the session activity answer does not have the expected shape")
  return value
}

/**
 * The schedules that belong to a session: a V2 target names the parent
 * session and the dispatcher opens one child per occurrence; a legacy
 * `sessionID` names the session directly.
 */
export function schedulesForSession(schedules: readonly ScheduleSummary[], sessionID: string): ScheduleSummary[] {
  return schedules.filter((item) => {
    const target = item.schedule.target
    if (target?.generation === "v2") return target.sessionID === sessionID
    return item.schedule.sessionID === sessionID
  })
}

export function runEntry(schedule: ScheduleSummary, run: ScheduleRun): ActivityEntry {
  return {
    id: `${schedule.schedule.id}:${run.id}`,
    source: "work",
    title: schedule.schedule.name,
    status: run.status,
    at: run.startedAt,
    ...(run.detail ? { detail: run.detail } : {}),
    ...(run.finishedAt !== undefined ? { finishedAt: run.finishedAt } : {}),
    ...(run.reasonCode ? { reasonCode: run.reasonCode } : {}),
    attempts: run.attempts,
    scheduleName: schedule.schedule.name,
    scheduleID: schedule.schedule.id,
    runID: run.id,
    ...(schedule.schedule.action === "shell" ? { fixedShell: true } : {}),
    ...(run.receipt?.sessionID ? { sessionID: run.receipt.sessionID } : {}),
    ...(run.receipt?.messageID ? { messageID: run.receipt.messageID } : {}),
    ...(run.events ? { events: run.events } : {}),
  }
}

export function goalEntry(goal: GoalRecord): ActivityEntry {
  return {
    id: goal.id,
    source: "goal",
    title: goal.objective,
    status: goal.status,
    at: goal.updatedAt,
    ...(goal.reason ? { detail: goal.reason } : {}),
    sessionID: goal.sessionID,
  }
}

export const activityApi = {
  goal: (api: TuiPluginApi, scope: ActivityScope) =>
    request<GoalReadResponse>(api, `/experimental/positronic/goal/${encodeURIComponent(scope.sessionID)}`),

  schedules: (api: TuiPluginApi) => schedulesApi.list(api),

  runs: (api: TuiPluginApi, name: string, scope: ActivityScope, limit = RUN_LIMIT) =>
    schedulesApi.history(api, name, { limit, directory: scope.directory }),

  /**
   * The evidence of one session: the inputs it owes, the inputs it settled,
   * the delegations it owns and the shell jobs it owns. The read is bounded
   * and scoped to the session, so the panel never has to page the history of
   * the whole instance to rebuild the queue.
   */
  activity: async (api: TuiPluginApi, scope: ActivityScope, limit = ACTIVITY_LIMIT) =>
    activityAnswer(
      await request<SessionActivity>(
        api,
        `/experimental/positronic/session/${encodeURIComponent(scope.sessionID)}/activity?limit=${limit}`,
      ),
    ),

  /**
   * Cancel a run of the agenda. The agenda owns the run and the child it
   * opened, so this is the operation that cancels both.
   */
  cancelAgendaRun: (api: TuiPluginApi, input: { scheduleName: string; runID: string }, scope: ActivityScope) =>
    request<ScheduleCancelAnswer>(
      api,
      `/experimental/positronic/schedule/${encodeURIComponent(input.scheduleName)}/runs/${encodeURIComponent(input.runID)}/cancel${
        scope.directory ? `?directory=${encodeURIComponent(scope.directory)}` : ""
      }`,
      { method: "POST" },
    ),

  /** Cancel one delegation the session owns. */
  cancelDelegation: (api: TuiPluginApi, delegationID: string, scope: ActivityScope) =>
    request<ActivityCancelAnswer>(
      api,
      `/experimental/positronic/session/${encodeURIComponent(scope.sessionID)}/delegation/${encodeURIComponent(delegationID)}/cancel`,
      { method: "POST" },
    ),

  /** Stop one shell job the session owns. */
  cancelProcess: (api: TuiPluginApi, jobID: string, scope: ActivityScope) =>
    request<ActivityCancelAnswer>(
      api,
      `/experimental/positronic/session/${encodeURIComponent(scope.sessionID)}/process/${encodeURIComponent(jobID)}/cancel`,
      { method: "POST" },
    ),
}
