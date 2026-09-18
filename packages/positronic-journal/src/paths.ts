import { dirname, resolve } from "node:path"
import { Paths } from "@positronic/projects"

const JOURNAL_FILE_NAME = "JOURNAL.md"
const PENDING_MARKER_NAME = ".index.pending"

export function journalRootForHome(home: string): string {
  return resolve(home, "journals")
}

export function journalKeyDirFor(home: string, projectKey: string): string {
  return resolve(journalRootForHome(home), projectKey)
}

export function journalPathForProject(home: string, projectRoot: string): string {
  const key = Paths.projectKeyForPath(projectRoot)
  return resolve(journalKeyDirFor(home, key), JOURNAL_FILE_NAME)
}

export function journalIndexPathForProject(projectRoot: string): string {
  return Paths.projectLayout(projectRoot, Paths.resolvePositronicPaths()).stateDbPath
}

export function pendingMarkerPathFor(journalPath: string): string {
  return resolve(dirname(journalPath), PENDING_MARKER_NAME)
}

export const resolvePositronicPaths = Paths.resolvePositronicPaths

export * as Paths from "./paths"