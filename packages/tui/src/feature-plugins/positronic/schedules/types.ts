export type Schedule = {
  schemaVersion: 1
  id: string
  name: string
  enabled: boolean
  kind: "cron" | "interval" | "once"
  trigger: "wake_session" | "run_skill" | "notify_only" | "fixed_shell"
  prompt: string
  action?: "shell"
  command?: string
  shell?: string
  location?: string
  directory?: string
  deadlineMs?: number
  directoryIdentity?: string
  cron?: string
  intervalMs?: number
  runAt?: number
  projectKey?: string
  projectPath?: string
  sessionID?: string
  target?: { generation: "v1"; sessionID: string } | { generation: "v2"; sessionID: string; projectKey: string; projectPath: string; placementRevision?: number }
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
export type ScheduleSession = { id: string; title: string; projectKey: string; projectPath: string; directory: string; updatedAt: number }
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
  receipt?: { generation: "v2"; stage: string; sessionID: string; messageID: string; payloadHash: string; admissionSequence?: number }
}
export type Mode = "browse" | "dialog" | "edit" | "help" | "confirm-delete" | "grants-view"
