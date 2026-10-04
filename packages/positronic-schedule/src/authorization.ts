import type { Schedule } from "./schema"

/** Fingerprint of every field that changes the authority or meaning of a schedule. */
export function authorizationFingerprint(schedule: Schedule): string {
  const hash = new Bun.CryptoHasher("sha256")
  hash.update(JSON.stringify({
    id: schedule.id,
    name: schedule.name,
    kind: schedule.kind,
    trigger: schedule.trigger,
    prompt: schedule.prompt,
    cron: schedule.cron,
    intervalMs: schedule.intervalMs,
    runAt: schedule.runAt,
    projectKey: schedule.projectKey,
    projectPath: schedule.projectPath,
    sessionID: schedule.sessionID,
    skill: schedule.skill,
    grants: schedule.grants ?? [],
  }))
  return hash.digest("hex")
}

export function hasCurrentAuthorization(schedule: Schedule): boolean {
  return Boolean(
    schedule.grants?.length &&
    schedule.approvalFingerprint &&
    schedule.approvalFingerprint === authorizationFingerprint(schedule),
  )
}

export * as Authorization from "./authorization"
