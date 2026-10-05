export type Schedule = {
  schemaVersion: 1
  id: string
  name: string
  enabled: boolean
  kind: "cron" | "interval" | "once"
  trigger: "wake_session" | "run_skill" | "notify_only"
  prompt: string
  cron?: string
  intervalMs?: number
  runAt?: number
  projectKey?: string
  projectPath?: string
  sessionID?: string
  skill?: string
  grants?: { permission: string; pattern: string }[]
  approvalFingerprint?: string
  createdAt: number
  updatedAt: number
}

export type ScheduleSummary = {
  schedule: Omit<Schedule, "schemaVersion" | "createdAt" | "updatedAt">
  nextRunAt?: number
}

export type ScheduleRead = {
  schedule: Schedule
  nextRunAt?: number
  authorization?: "current" | "approval-stale" | "grants-absent"
  authorizationInvalidated?: boolean
}
export type ScheduleRun = {
  id: string
  scheduleID: string
  startedAt: number
  finishedAt?: number
  status: string
  detail?: string
  reasonCode?: "grants-absent" | "approval-stale" | "policy-ask" | "policy-deny"
  attempts: number
  events?: { at: number; status: string; attempt: number; detail?: string; reasonCode?: string }[]
}
export type Mode = "browse" | "dialog" | "edit" | "help" | "confirm-delete" | "grants-view"
