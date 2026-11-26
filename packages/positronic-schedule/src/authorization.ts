import type { Schedule } from "./schema"

/** Fingerprint of every field that changes the authority or meaning of a schedule. */
export function authorizationFingerprint(schedule: Schedule): string {
  const hash = new Bun.CryptoHasher("sha256")
  const definition = {
    id: schedule.id,
    name: schedule.name,
    kind: schedule.kind,
    trigger: schedule.trigger,
    ...(schedule.action === "shell" ? {} : { prompt: schedule.prompt }),
    cron: schedule.cron,
    intervalMs: schedule.intervalMs,
    runAt: schedule.runAt,
    projectKey: schedule.projectKey,
    projectPath: schedule.projectPath,
    sessionID: schedule.sessionID,
    ...(schedule.target ? { target: schedule.target, authorizationVersion: 2 } : {}),
    ...(schedule.target?.generation === "v2" && schedule.authorizationInvalidatedAt !== undefined
      ? { authorizationInvalidatedAt: schedule.authorizationInvalidatedAt }
      : {}),
    ...(schedule.action === "shell"
      ? {
          action: "shell" as const,
          command: schedule.command,
          shell: schedule.shell,
          location: schedule.location,
          directory: schedule.directory,
          deadlineMs: schedule.deadlineMs,
          authorizationVersion: 3 as const,
        }
      : {}),
    skill: schedule.skill,
    grants: schedule.grants ?? [],
  }
  hash.update(JSON.stringify(definition))
  return hash.digest("hex")
}

export function hasCurrentAuthorization(schedule: Schedule): boolean {
  return authorizationState(schedule) === "current"
}

export type AuthorizationState = "current" | "approval-stale" | "grants-absent"

export function authorizationState(schedule: Schedule): AuthorizationState {
  if (schedule.action === "shell") return shellAuthorization(schedule)
  if (!schedule.grants?.length) return "grants-absent"
  if (schedule.target?.generation === "v2" && schedule.authorizationInvalidatedAt !== undefined) return "approval-stale"
  if (!schedule.approvalFingerprint || schedule.approvalFingerprint !== authorizationFingerprint(schedule))
    return "approval-stale"
  return "current"
}

function shellAuthorization(schedule: Schedule): AuthorizationState {
  if (!schedule.approvalFingerprint) return "grants-absent"
  if (schedule.approvalFingerprint !== authorizationFingerprint(schedule)) return "approval-stale"
  return "current"
}

export * as Authorization from "./authorization"
