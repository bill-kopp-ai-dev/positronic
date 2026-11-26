# @positronic/schedule

Human-readable schedule definitions stored at
`$POSITRONIC_HOME/schedules/*.md`, with SQLite metadata and run history in
`$POSITRONIC_HOME/schedules/schedules.sqlite`.

The package manages definitions, due-run claims, and history. Trigger dispatch
is owned by `opencode serve` and revalidates the saved definition and policy at
each occurrence. Legacy `session_id` definitions retain the v1 contract. The
explicit V2 target records a stable Session ID and registered project identity;
the HTTP API resolves and validates it at creation and target changes. V2
occurrences persist identity-linked admission receipts and can be followed
through the CLI, HTTP history, and Schedule Workshop. Changing a target
invalidates existing approval and uses an expected-definition snapshot.

The Schedule Workshop accepts a V2 Session ID, project key, and canonical
project path, then relies on the server resolver to reject unavailable,
out-of-project, archived, or unsupported-placement targets. V2 receipts expose
stage and session/message identity, never prompt payload. Session-child
destinations remain deferred to Phase 6 and Plan 19. See
[ADR 0010](../../positronic/docs/decisions/0010-schedules.md).
