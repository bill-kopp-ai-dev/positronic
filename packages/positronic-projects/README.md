# @positronic/projects

Registry of project capsules under `$POSITRONIC_PROJECTS/Projects/<name>/`.
Each capsule carries its own `policy.json`, durable instructions in
`PROJECT.md`, and a stable `projectKey` derived from the canonical project
path. See [ADR 0007](../../../../positronic/docs/decisions/0007-projects-registry.md).

## Diretorio padrao

Sem override, `POSITRONIC_PROJECTS` usa `$HOME` como diretorio pai:
o registry fica em `$HOME/Projects` e `create({ name: "demo" })` cria
`$HOME/Projects/demo/.positronic/`. Dev e prod usam o mesmo resolver.
`POSITRONIC_HOME`, XDG e o diretorio de execucao nao alteram esse padrao.

Overrides explicitos mantem a semantica de pai de `Projects/`. Para manter
um registry antigo em `$HOME/Projects/Projects`, configure
`POSITRONIC_PROJECTS=$HOME/Projects`. Nao ha movimentacao automatica de
projetos nem sobrescrita de diretorios existentes.

## Public API

```ts
import { Projects } from "@positronic/projects"

const projects = yield* Projects.Service

const items = yield* projects.list()
const info = yield* projects.info("alternative-positronic")
const opened = yield* projects.open("alternative-positronic")
yield* projects.close("alternative-positronic")
```

The process-local registry remembers at most one active project at a time.
The active project is persisted under `$POSITRONIC_HOME/state.json` and
reloaded by `restore()` for operator-facing CLI/HTTP reads.

## Session selection

`withSession(placement, effect)` applies a transient selection to `opened()`,
`restore()`, `info()`, `isOpen()` and the `open` flags in `list()` during that
Effect execution. The precedence is: registered session capsule, valid
`OPENCODE_PROJECT` (name/key/path), valid persisted state, then none.
An invalid env value logs a warning and falls back to persisted state.
The global HOME directory or an explicit `{ scope: "global" }` selects none.

The host resolves placement with upstream `ProjectV2.Service.resolve()` and
passes `directory` plus `vcs.store` as `commonDirectory`. Subdirectories map
to the validated direct child of `Projects/`; external worktrees map only
when the common Git directory identifies that child's `.git`. A shared
upstream ID alone is insufficient, since independent clones may share it.
Nested capsules and external worktrees are never registered implicitly.

```ts
const placement = yield* upstream.resolve(directory)
const opened = yield* projects.withSession(
  { directory, commonDirectory: placement.vcs?.store },
  projects.opened(),
)
```

Concurrent sessions have independent selections. Context reads do not write
session or env choices to `state.json`; explicit `open()`/`close()` still
update the operator's selection. Existing Journal authorization remains
required for the selected target.
