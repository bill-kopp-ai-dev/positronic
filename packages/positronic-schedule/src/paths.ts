import { isAbsolute, resolve } from "node:path"

export function schedulesRootForHome(home: string): string {
  return resolve(home, "schedules")
}

export function scheduleDbPathForHome(home: string): string {
  return resolve(schedulesRootForHome(home), "schedules.sqlite")
}

export function scheduleFilePathFor(home: string, name: string): string {
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(name)) {
    throw new Error("schedule name must be a lowercase slug up to 63 characters")
  }
  return resolve(schedulesRootForHome(home), `${name}.md`)
}

export function assertScheduleHome(home: string): string {
  if (!isAbsolute(home)) throw new Error("POSITRONIC_HOME must be absolute")
  return resolve(home)
}

// D10 (F3.0.2): JSONL do sistema é compartilhado com positronic-policy-hierarchy.
// Aqui só compomos o path; a escrita da linha `schedule.retry-acknowledged`
// é feita por `ScheduleStore` em acoplamento fraco, sem validar contra o
// schema `AuditEvent` daquele pacote (ver Issue 0018).
export function systemAuditLogPathForHome(home: string): string {
  return resolve(home, "logs", "audit.jsonl")
}

export * as Paths from "./paths"
