import { resolve, relative, sep } from "node:path"
import { Paths } from "@positronic/projects"

/** Journal files are a serialized store, so direct text edits corrupt its metadata. */
export function assertNotManagedJournalPath(filePath: string): void {
  const journalsRoot = resolve(Paths.resolvePositronicPaths().home, "journals")
  const parts = relative(journalsRoot, resolve(filePath)).split(sep)
  if (parts.length !== 2 || !parts[0] || parts[0] === ".." || parts[1] !== "JOURNAL.md") return
  throw new Error(
    "This JOURNAL.md is managed by Positronic. Append project entries with `positronic journal append <name> --body <text>` or `experimental.positronic.project.journal.append`; do not edit the file directly.",
  )
}
