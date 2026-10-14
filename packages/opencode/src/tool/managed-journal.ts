import { resolve, relative, sep } from "node:path"
import { Paths } from "@positronic/projects"

/** Canonical bundles and private state must only be changed through the journal authority. */
export function assertNotManagedJournalPath(filePath: string): void {
  const home = Paths.resolvePositronicPaths().home
  const managed = ["journals", "journal-state", "journal-backups"].some((directory) => {
    const path = relative(resolve(home, directory), resolve(filePath))
    return path === "" || (!path.startsWith(`..${sep}`) && path !== ".." && !path.startsWith(sep))
  })
  if (!managed) return
  throw new Error(
    "This journal bundle or state is managed by Positronic. Request writing with /journal-add or journal_append/journal_update; use authorized journal_read for reading. Do not edit managed files directly.",
  )
}
