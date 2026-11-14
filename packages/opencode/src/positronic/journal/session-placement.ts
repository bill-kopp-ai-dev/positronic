import { Effect } from "effect"
import { Journal, Note } from "@positronic/journal"
import { Policy } from "@positronic/policy-hierarchy"

export type Result =
  | { readonly status: "recorded"; readonly noteID: string }
  | { readonly status: "not-configured" }
  | { readonly status: "journal-failure-after-open" }

interface Input {
  readonly sessionID: string
  readonly requestID: string
  readonly revision: number
  readonly selection: "global" | "project"
  readonly projectKey?: string
  readonly journal: Pick<Journal.Interface, "request" | "noteAppend">
  readonly policy: Policy.Interface
}

/** Emits only the server-derived receipt of an already-committed placement. */
export const record = Effect.fn("SessionPlacementJournal.record")(function* (input: Input) {
  const target: Note.Target = input.selection === "project"
    ? { key: input.projectKey!, projectKey: input.projectKey!, displayName: input.projectKey! }
    : { key: "global", displayName: "Global" }
  const permissions = yield* Effect.all(
    ["journal_read", "journal_provenance", "journal_append"].map((permission) =>
      input.policy.authorize({
        permission,
        pattern: input.selection === "project" ? `project:${input.projectKey}` : "global",
        sessionID: input.sessionID,
      }).pipe(Effect.map((decision) => decision.action === "allow")),
    ),
  ).pipe(Effect.catch(() => Effect.succeed([false, false, false])))
  if (permissions.some((allowed) => !allowed)) return { status: "not-configured" } as const
  const principal: Note.Principal = {
    id: `process:positronic-session-placement:${input.sessionID}`,
    invoker: "runtime",
    sessionID: input.sessionID,
    read: true,
    provenance: true,
    append: true,
    update: false,
    archive: false,
    authorizationRevision: Journal.fingerprint(JSON.stringify([input.sessionID, input.requestID, input.revision, target.key])),
    delegation: {
      task: "session-placement",
      key: `session-placement:${target.key}:${input.sessionID}:${input.requestID}`,
      sessionID: input.sessionID,
      requestID: input.requestID,
      revision: input.revision,
    },
    revalidate: () => Effect.runPromise(
      Effect.all(
        ["journal_read", "journal_provenance", "journal_append"].map((permission) =>
          input.policy.authorize({
            permission,
            pattern: input.selection === "project" ? `project:${input.projectKey}` : "global",
            sessionID: input.sessionID,
          }).pipe(Effect.map((decision) => decision.action === "allow")),
        ),
      ).pipe(Effect.map((permissions) => permissions.every(Boolean)), Effect.catch(() => Effect.succeed(false))),
    ),
  }
  return yield* input.journal.request(target, principal).pipe(
    Effect.flatMap((handle) =>
      input.journal.noteAppend(target, {
        requestId: handle.requestId,
        ifAbsent: true,
        input: {
          type: "JournalEntry:SessionPlacement",
          title: "Session project selection confirmed",
          description: `Session placement revision ${input.revision} confirmed.`,
          tags: ["session-placement"],
          body: JSON.stringify({ sessionID: input.sessionID, requestID: input.requestID, revision: input.revision, selection: input.selection, projectKey: input.projectKey }),
        },
      }, principal),
    ),
    Effect.map((result) => ({ status: "recorded" as const, noteID: result.noteId })),
    Effect.catch(() => Effect.succeed({ status: "journal-failure-after-open" as const })),
  )
})

export * as SessionPlacementJournal from "./session-placement"
