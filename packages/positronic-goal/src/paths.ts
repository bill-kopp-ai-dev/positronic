import { resolve } from "node:path"
import { GoalError } from "./schema"

const SESSION_ID = /^[A-Za-z0-9_-]+$/

export function goalsRoot(home: string): string {
  return resolve(home, "goals")
}

export function goalShardPath(home: string, sessionID: string): string {
  if (!SESSION_ID.test(sessionID)) {
    throw new GoalError({
      reason: "invalid-input",
      message: "sessionID must contain only letters, numbers, underscores, or hyphens",
    })
  }
  return resolve(goalsRoot(home), `${sessionID}.json`)
}

export * as Paths from "./paths"
