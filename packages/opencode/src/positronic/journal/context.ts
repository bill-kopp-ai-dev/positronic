import { Effect } from "effect"
import { GlobalAgent } from "@positronic/global-agent"
import { Note } from "@positronic/journal"
import { JournalAccess } from "./access"

/** A per-call closure: no operator grant or session identity is cached across turns. */
export function provider(access: JournalAccess.Interface, actor: JournalAccess.Actor): GlobalAgent.JournalProvider {
  return ({ target, budgetBytes }) =>
    Effect.gen(function* () {
      const parts: string[] = []
      let bytes = 0
      let cursor: string | undefined
      do {
        const page = yield* access.noteList(target, { lifecycle: "active", limit: Note.LIMITS.page, cursor }, actor)
        for (const summary of page.items) {
          if (summary.archived || summary.status === "deprecated" || summary.lifecycle !== "active") continue
          const note = yield* access.noteRead(target, summary.noteId, actor)
          // A concurrent archive/update invalidates this snapshot rather than reintroducing retired context.
          if (
            note.summary.documentRevision !== summary.documentRevision ||
            note.summary.archived ||
            note.summary.lifecycle !== "active" ||
            note.summary.status === "deprecated"
          )
            return undefined
          const text =
            JSON.stringify({
              noteId: summary.noteId,
              revision: summary.documentRevision,
              type: summary.type,
              title: summary.title,
              description: summary.description,
              body: note.body,
            }) + "\n"
          for (const char of text) {
            bytes += Buffer.byteLength(char)
            if (bytes > Math.min(budgetBytes, 8 * 1024)) return parts.join("")
            parts.push(char)
          }
        }
        cursor = page.nextCursor
      } while (cursor)
      return parts.length ? parts.join("") : undefined
    }).pipe(Effect.catch(() => Effect.succeed(undefined)))
}

export * as JournalContext from "./context"
