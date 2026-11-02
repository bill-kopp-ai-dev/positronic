# @positronic/schedule

Human-readable schedule definitions stored at
`$POSITRONIC_HOME/schedules/*.md`, with SQLite metadata and run history in
`$POSITRONIC_HOME/schedules/schedules.sqlite`.

The package manages definitions, due-run claims, and history. Trigger dispatch
is deliberately delegated to the OpenCode server/policy layer and is not yet
implemented; F1.8 must wire it through `PermissionV2`. See
[ADR 0010](../../positronic/docs/decisions/0010-schedules.md).
