# ADR 0029: Preserve CLI exit codes through global error formatting

- **Status:** Accepted
- **Date:** 2026-10-17
- **Phase:** F0
- **Deciders:** Positronic maintainers
- **Companions:** [ADR 0018](./0018-skill-management.md)

## Context

The top-level catch in `source/opencode/packages/opencode/src/index.ts`
formats command failures through `FormatError` and then provides a fallback
exit status. Before the 2026-09-22 F4 cleanup, that catch always assigned
`process.exitCode = 1`, discarding the status attached to `CliError`. In
particular, refusing an unacknowledged global skill mutation must return 4,
and explicit command validation can return 2. The cleanup corrected the catch,
but the behavior was not recorded as a cross-cutting CLI contract.

The fix landed in submodule commit
`f446e9acd55952ce74e56bc5c7bed50e17b7b206`, whose 2026-09-22 commit message records preservation of the code set by
`FormatError`. The behavior is also recorded in
[`POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md`](../plans/closed/POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md),
§“Bugs latentes que apareceram durante o saneamento”. The relevant historical
change is present in the fork's 2026-09-22 cleanup history; the current catch
preserves a non-zero code from `FormatError` and falls back to 1 only when the
value is absent or zero.

## Decision

Every error surfaced through the global `FormatError` catch must preserve a
non-zero `process.exitCode` already assigned by its formatter. The top-level
catch assigns 1 only when no useful non-zero code was set. It must not replace
command-specific exit codes with a global mapping of error reasons.

The CLI regression contract covers:

- forbidden global skill action: exit 4;
- explicit validation failure: exit 2;
- a formatted `CliError` with no exit code: fallback exit 1.

## Alternatives considered

1. **Always exit 1 for command failures.** Rejected because it discards
   deliberate domain-specific statuses such as 4.
2. **Map every error reason centrally to an exit code.** Rejected because
   `CliError` already carries the command's status and there is no agreed
   global taxonomy for reasons such as `invalid-input` or `not-found`.
3. **Preserve the formatter-assigned code and use 1 as fallback.** Accepted;
   this matches the existing implementation and preserves explicit command
   contracts without introducing a global reason table.

## Consequences

- Command authors that need a distinct process status must set it through
  `CliError`/`fail` and cover the real subprocess path.
- The top-level catch remains responsible for a safe non-zero fallback.
- Regression tests must exercise the launched CLI, not only call
  `FormatError` directly.

## References

- `source/opencode/packages/opencode/src/index.ts`
- `source/opencode/packages/opencode/src/cli/error.ts`
- `source/opencode/packages/opencode/src/cli/effect-cmd.ts`
- Historical F4 cleanup, 2026-09-22.
