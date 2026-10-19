import { resolve } from "node:path"
import { Paths } from "@positronic/projects"
import { Note } from "./note"

const JOURNAL_FILE_NAME = "JOURNAL.md"

export function journalRootForHome(home: string): string {
  return resolve(home, "journals")
}

export function journalKeyDirFor(home: string, projectKey: string): string {
  return bundlePath(home, projectKey)
}

/** Legacy inventory/backup locator only. Never returns an OKF bundle directory. */
export function journalPathForProject(home: string, projectRoot: string): string {
  const key = Paths.projectKeyForPath(projectRoot)
  return resolve(journalKeyDirFor(home, key), JOURNAL_FILE_NAME)
}

export function journalIndexPathForProject(projectRoot: string): string {
  return Paths.projectLayout(projectRoot, Paths.resolvePositronicPaths()).stateDbPath
}

// These names are explicit: the legacy journalPathForProject still returns a file.
export function bundlePath(home: string, key: string): string {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(key)) throw Note.fail("invalid-input", "journal-key")
  return resolve(home, "journals", key)
}

export function operationalPath(home: string, key: string): string {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(key)) throw Note.fail("invalid-input", "journal-key")
  return resolve(home, "journal-state", key)
}

export function notePath(home: string, key: string, noteId: string): string {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(noteId)) throw Note.fail("invalid-input", "note-id")
  return resolve(bundlePath(home, key), "notes", `${noteId}.md`)
}

export function archivePath(home: string, key: string, noteId: string, month: string): string {
  notePath(home, key, noteId)
  if (!/^\d{4}(?:0[1-9]|1[0-2])$/.test(month)) throw Note.fail("invalid-input", "archive-month")
  return resolve(bundlePath(home, key), "_archive", month, `${noteId}.md`)
}

export function bundleIndexPath(home: string, key: string): string {
  return resolve(bundlePath(home, key), "index.md")
}

export function noteIndexPath(home: string, key: string, projectRoot?: string): string {
  return projectRoot ? journalIndexPathForProject(projectRoot) : resolve(operationalPath(home, key), "state.sqlite")
}

export const resolvePositronicPaths = Paths.resolvePositronicPaths

export * as Paths from "./paths"
