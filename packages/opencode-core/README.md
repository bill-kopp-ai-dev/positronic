# @positronic/opencode-core

Local F3.8 boundary pinned to the upstream SHA in `positronic/upstream/patches.json`.
Explicit subpath exports preserve upstream service, Effect and lock identities.
The application composes capabilities; this package never imports `opencode` or
Positronic capabilities. Review and bump this package on each upstream contract change.

Run `bun typecheck` and `bun test` from this directory. `bun pm pack --dry-run`
lists the distributable sources. This phase does not publish the package.
