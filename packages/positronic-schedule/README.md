# @positronic/schedule

Human-readable schedule definitions stored at
`$POSITRONIC_HOME/schedules/*.md`, with SQLite metadata and run history in
`$POSITRONIC_HOME/schedules/schedules.sqlite`.

The package manages definitions, due-run claims, and history. Execution is
deliberately delegated to the OpenCode server/policy layer, so every trigger
uses the normal permission path. See [ADR 0010](../../../../docs/decisions/0010-schedules.md).
