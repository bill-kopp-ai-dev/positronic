# @positronic/opencode-core

Local F3.8 boundary pinned to the upstream SHA in `positronic/upstream/patches.json`.
Explicit subpath exports preserve upstream service, Effect and lock identities.
The application composes capabilities; this package never imports `opencode` or
Positronic capabilities. For changes adopted under [ADR 0001](../../positronic/docs/decisions/0001-fork-strategy.md),
review this package's exports. Update its version and changelog when its
exported contract changes.

Run `bun typecheck` and `bun test` from this directory. `bun pm pack --dry-run`
lists the distributable sources. This phase does not publish the package.
