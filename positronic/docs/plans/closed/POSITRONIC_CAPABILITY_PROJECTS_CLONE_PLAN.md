# Plan: `projects clone <linkGitHub>` — bring an external repo into a Positronic project

Status: arquivado (2026-10-17) — ~85% implementado; gaps HTTP delegados.
Owner: positronic-projects.
Drives: F3.1.scaffold-project, F3.2 (operator intent per project), future
F3.4 (Skills Registry / project onboarding).
Pendências delegadas: ver [POSITRONIC_CAPABILITY_PROJECTS_RESIDUAL_PLAN.md](./POSITRONIC_CAPABILITY_PROJECTS_RESIDUAL_PLAN.md) itens **R3 (endpoint HTTP `cloneProject`)**, **R4 (endpoint HTTP `cloneProjectAnalyze`)**, **R5 (handler HTTP)** e **R6 (smoke test HTTP)**.

> **Nota de arquivamento (2026-10-17):** auditoria cruzada contra o
> código real confirmou que o `RegistryImpl.clone()`,
> `analyzeClone()`, o CLI `projects clone`/`clone-analyze`, o slash
> `/projects-clone`, os yargs `.check()`, o split `writeGitignore`+
> `commitBootstrap` (F3.2), o `clone.test.ts` e o cap doc estão
> entregues. Os 4 gaps remanescentes — endpoints HTTP
> `cloneProject` e `cloneProjectAnalyze`, handler em
> `httpapi/handlers/positronic.ts`, e smoke test HTTP em
> `httpapi-positronic-projects-clone.test.ts` — foram delegados
> para o plano residual. Este plano permanece em `closed/` como
> referência histórica.

## Motivation

`projects create <name>` builds a fresh capsule inside
`$POSITRONIC_PROJECTS/Projects/<name>/.positronic/` and (since F3.2)
seeds a `git init` in `<name>/`. The operator frequently wants to
adopt an **existing** repository from GitHub (or any Git remote
reachable over HTTPS / SSH) and turn it into a Positronic project
without losing the upstream history.

Today the operator has to:

1. `git clone <url> $HOME/Projects/<name>` (manually — no
   `<positronic>` machinery involved).
2. `projects create <name>` (which now refuses because the directory
   already exists — see `RegistryImpl.create`'s
   `already-exists` branch).
3. Or worse, `projects create <other-name>`, then copy the cloned
   tree inside, then wire the `.positronic/` files by hand.

None of those flows tell the agent what stack the project uses,
what verify commands it should run, or which `.gitignore` rules
already exist upstream. The clone is decoupled from the bootstrap
context.

`projects clone <link>` collapses all of this into one
transactional command: clone, scaffold the capsule on top of the
existing working tree, and then hand off to `project-bootstrap`
(question 1 → 10, same flow as `projects create`).

## Goals

- One command (`projects clone <url>`) produces a fully wired
  Positronic project out of any Git remote reachable by `git clone`.
- The capsule files (`<root>/.positronic/`) are written **on top**
  of the cloned tree without ever replacing upstream-tracked files.
- The git init step from F3.2 is **skipped** by design — the clone
  already created `.git/`. We expose `--git-commit` to optionally
  add a `chore(positronic): bootstrap project <name>` commit on top
  of the upstream HEAD (default: off, same as F3.2).
- The Fase B handoff to `project-bootstrap` is preserved: the skill
  detects that the capsule exists and (per its "Detecting a project
  that is already configured" section) skips questions 1-3 when the
  inferred values are sensible. It still asks for stack, verify,
  lint, MCPs, local skills, and git state.
- The project is created **atomically**: a failed clone leaves
  nothing behind under `$POSITRONIC_PROJECTS/Projects/<name>/` (no
  half-scaffolded state).

## Non-goals (out of scope for this milestone)

- Mirror / fork creation on GitHub via the API (the operator can
  use the GitHub web UI or `gh repo fork` themselves).
- Submodule management. The clone runs `git clone --recurse-submodules=false`
  and surfaces a one-line warning if the upstream `.gitmodules`
  references submodules that were skipped.
- LFS support detection. If the upstream advertises LFS files in
  `.gitattributes`, we surface a warning and let the operator
  decide whether to install `git-lfs` and re-clone.
- SSH key / HTTPS credential provisioning. We rely on whatever the
  operator already has in `~/.ssh/config` or `~/.git-credentials`;
  the failure mode is the standard `git clone` error.
- Migrating **existing** Positronic projects into new remotes
  (`projects set-remote <url>` is a separate command — not in this
  milestone).

## Design decisions

1. **Where it runs**: a new `clone` method on `Interface`, sitting
   next to `create`. It reuses `Capsule.createCapsule` and
   `summaryFor` from `registry.ts` and the new `cloneRepo` helper
   described below. The CLI command is `projects clone <url>`
   (`PositronicProjectsCloneCommand`), wired into the same yargs
   `PositronicProjectsCommand` parent as `create`.

2. **URL parsing**: accept any URL that `git clone <url>` accepts
   today (HTTPS `https://github.com/owner/repo(.git)`, SSH
   `git@github.com:owner/repo.git`, `ssh://git@host/...`,
   `git://host/...`). We do **not** require GitHub specifically; the
   plan name (`clone`) reflects the broader contract. The motivation
   in the user request explicitly mentioned `linkGitHub` because
   GitHub is the most common source, but the implementation is
   remote-agnostic.

3. **Project name resolution**: the directory name under
   `$POSITRONIC_PROJECTS/Projects/` is derived from the URL's last
   path segment with `.git` stripped (mirrors `basename` of `git
   clone`'s default behaviour). Operator can override with
   `--name <slug>`; this is the same override surface yargs exposes
   for `projects create <name>`.

4. **No git init in Fase A**: `RegistryImpl.clone` does **not** call
   `Git.initGit` — the clone already created `.git/`. We expose
   `--git-commit` to make an optional bootstrap commit (the same
   shape F3.2 uses). When `commitInitial: true`, the commit message
   is `chore(positronic): bootstrap project <name>` and uses
   `--no-verify` for the same reasons documented in
   `POSITRONIC_CAPABILITY_PROJECTS_GIT_INIT_PLAN.md` §6.

5. **`.gitignore` policy**: clone **never** writes `.gitignore`
   when the upstream repo already has one (even if it differs from
   our template). When upstream lacks `.gitignore`, we write the
   same template shipped at
   `positronic/share/templates/project/.gitignore`, restricted to
   Positronic-runtime-only rules. The agent's Fase B (question 10)
   offers to extend it via the generic `write` tool.

6. **Project analysis (Fase A-extra)**: between the clone and the
   capsule scaffold, `RegistryImpl.clone` runs a small "introspect"
   step that produces an `Analysis` record:

   ```ts
   interface CloneAnalysis {
     readonly defaultBranch: string       // `git symbolic-ref refs/remotes/origin/HEAD`
     readonly remoteUrl: string            // `git remote get-url origin`
     readonly headCommit: string           // `git rev-parse HEAD`
     readonly isClean: boolean             // `git status --porcelain` empty?
     readonly inferredStack: readonly string[] // from package.json, go.mod, Cargo.toml,
                                              // pyproject.toml, *.gemspec, etc.
     readonly inferredVerify: readonly string[] // from package.json scripts,
                                                // Makefile targets, tox.ini, etc.
     readonly hasGitignore: boolean
     readonly hasReadme: boolean
     readonly hasLicense: boolean
   }
   ```

   This is exposed as `experimental.positronic.project.clone.analyze`
   (read-only capability) so Fase B (`project-bootstrap`) can pre-fill
   questions 5-7 with the inferred defaults. The operator still
   confirms every value before persistence.

7. **Fail-open vs fail-closed**: clone is **fail-closed**. If
   `git clone` exits non-zero, the directory is removed before the
   command returns (`fs.remove(..., { recursive: true, force: true })`)
   and a `CloneError` is raised. Unlike `create`, the operator
   wanted a real working tree; half-cloning is worse than no-op.

   Caveat: we never `rm -rf` a directory that pre-existed. If
   `$POSITRONIC_PROJECTS/Projects/<name>` already contains a
   capsule (or any other file), we abort with
   `reason: "already-exists"` and **never touch the tree**. The
   operator can remove it manually or pick a different `--name`.

8. **Yargs caveat (re-stated)**: yargs treats `--no-X` as the
   negation of `--X`. We use `--skip-bootstrap`, `--skip-git`,
   `--skip-analyze` (the three opt-outs) and `--bootstrap-only`,
   `--git-commit`, `--overwrite-empty` (the three opt-ins). Same
   naming pattern as F3.2.

9. **Interactive URL prompt**: when the slash command
   `/projects clone` is invoked **without** a `<url>` argument, the
   agent (per its slash template) issues the
   `experimental.positronic.project.clone` capability only after
   the operator supplies a URL. The slash template uses the same
   "ask one question at a time" pattern as question 1 of
   `project-bootstrap`. The CLI has **no** interactive prompt (CLI
   is headless); it aborts with a non-zero exit and a usage hint
   when the positional is missing.

## API contract

### New `Interface` method

```ts
readonly clone: (input: CloneInput) => Effect.Effect<ProjectSummary, RegistryErrorOrFs, Requirements>

export interface CloneInput {
  readonly url: string
  readonly name?: string                  // override the URL-derived slug
  readonly displayName?: string
  readonly instructions?: string
  readonly trust?: "full" | "minimal" | "default"
  readonly git?: {
    readonly enabled?: boolean            // default: true (clone creates .git/)
    readonly commitInitial?: boolean      // default: false
    readonly authorName?: string          // same defaults as F3.2
    readonly authorEmail?: string
    readonly branch?: string              // checks out this branch after clone
                                          // (falls back to defaultBranch)
    readonly recurseSubmodules?: boolean  // default: false
  }
  readonly analyze?: boolean              // default: true; runs CloneAnalysis
  readonly skipBootstrap?: boolean        // alias of `--skip-bootstrap` for parity
}
```

### New error literal

```ts
export class CloneError extends Schema.TaggedErrorClass<CloneError>()(
  "ProjectCloneError",
  {
    reason: Schema.Literals([
      "invalid-url",
      "git-missing",
      "already-exists",
      "clone-failed",
      "checkout-failed",
      "io",
    ]),
    path: Schema.optional(Schema.String),
    message: Schema.optional(Schema.String),
  },
) {}
```

`RegistryError` keeps its current literals. `CloneError` is a
separate tagged error because the failure modes are distinct
(`invalid-url` has no analog in `RegistryError`).

### New read-only capability

```ts
export const analyzeClonedRepo = Effect.fn("Projects.analyzeClonedRepo")(
  function* (input: { projectRoot: string }) {
    // 1) read .git/HEAD, refs/remotes/origin/HEAD, origin URL
    // 2) read package.json, go.mod, Cargo.toml, pyproject.toml, *.gemspec
    //    for stack hints
    // 3) read package.json "scripts" section, Makefile targets,
    //    tox.ini / noxfile.py for verify hints
    // 4) check presence of .gitignore, README*, LICENSE*
    // returns CloneAnalysis
  },
)
```

Exposed as `experimental.positronic.project.clone.analyze` (per-cap
TSDoc) so the slash template and the skill can call it without
going through `clone`.

### `ProjectSummary` keeps its shape. `git` is `true` after a
successful clone (the cloned repo brought `.git/` with it).

### CLI flags

- `--name <slug>` — override the URL-derived directory name.
- `--display-name <text>` — same as `create`.
- `--trust <full|minimal|default>` — default `full` (matches F3.1).
- `--skip-bootstrap` — same as `create`.
- `--bootstrap-only` — **not** supported in clone (see
  "Constraints" below).
- `--skip-git` — skip writing the optional bootstrap commit (the
  clone itself always happens; this only suppresses the
  `chore(positronic): bootstrap project <name>` commit on top of
  upstream HEAD). Default: false.
- `--git-commit` — add the bootstrap commit. Mutually exclusive with
  `--skip-git`.
- `--git-author-name` / `--git-author-email` / `--git-branch` —
  same as F3.2.
- `--recurse-submodules` — pass `--recurse-submodules` to
  `git clone`. Default: false.
- `--skip-analyze` — skip the introspection step (still runs the
  clone). Default: false. Used by tests and by operators who want
  the bare clone.
- `--overwrite-empty` — only meaningful when the target directory
  exists but is empty. Default: false. When true, the command
  proceeds as if the directory did not exist; we never overwrite a
  non-empty directory.

`--bootstrap-only` is intentionally **not** wired: clone has no
separable Fase A (the clone IS Fase A); the only thing that could
be "bootstrap-only" is to skip the clone and ask the agent to
collect the URL first, which is exactly what `/projects clone` (no
arg) does in the slash command. The CLI aborts with
`"--bootstrap-only is not supported by projects clone; the slash command handles the no-URL case interactively"`.

### Yargs `.check()`

Same yargs caveat comments as `projects create`:

1. `--skip-git --git-commit` → mutex error.
2. Empty `--git-author-name` / `--git-author-email` / `--git-branch`
   → reject (same as F3.2).
3. `--bootstrap-only` → reject with the message above.
4. `<url>` required when running from CLI (no interactive prompt).
   The slash template handles the missing-URL case.

## Implementation

### 1. New module `positronic-projects/src/clone.ts`

Exports:

```ts
export const CloneInput = Schema.Struct({ ... })
export interface CloneInput extends Schema.Schema.Type<typeof CloneInput> {}

export class CloneError extends ... // tag schema above

export interface CloneAnalysis {
  readonly defaultBranch: string
  readonly remoteUrl: string
  readonly headCommit: string
  readonly isClean: boolean
  readonly inferredStack: readonly string[]
  readonly inferredVerify: readonly string[]
  readonly hasGitignore: boolean
  readonly hasReadme: boolean
  readonly hasLicense: boolean
}

export const cloneRepo = Effect.fn("Projects.cloneRepo")(function* (input: {
  url: string
  target: string             // absolute target directory
  recurseSubmodules?: boolean
  branch?: string            // checkout this branch after clone
}) { ... })

export const analyzeClonedRepo = Effect.fn("Projects.analyzeClonedRepo")(
  function* (input: { projectRoot: string }) { ... },
)

export const deriveProjectNameFromUrl = (url: string): string => { ... }
```

`cloneRepo` runs `git clone <args> <url> <target>` via the same
`spawnSync` helper used by `git.ts`. If the clone fails, we delete
the partial directory via `fs.remove` (fail-closed) and yield
`CloneError`. We never delete a pre-existing directory.

`deriveProjectNameFromUrl` is a pure helper: strip trailing
`/`, strip `.git`, take the last path segment, replace any
non-`[a-z0-9-]` with `-`, collapse consecutive dashes, lowercase.
Returns a string matching `^[a-z0-9][a-z0-9-]{0,62}$` (same shape
as F3.1 question 1).

### 2. `positronic-projects/src/registry.ts`

Add `clone` to `Interface` and `RegistryImpl`:

```ts
clone(input: CloneInput): Effect.Effect<ProjectSummary, ...> {
  const self = this
  return Effect.gen(function* () {
    const projectsRoot = Paths.projectsRoot(self.paths)
    const derived = deriveProjectNameFromUrl(input.url)
    const name = input.name ?? derived
    const canonical = resolve(projectsRoot, name)
    if (!Paths.isDirectChild(projectsRoot, canonical)) {
      return yield* new RegistryError({ reason: "outside-root", path: canonical, ... })
    }
    const fs = yield* FSUtil.Service
    const exists = yield* fs.existsSafe(canonical)
    if (exists) {
      // fail-closed: never touch an existing directory
      return yield* new RegistryError({ reason: "already-exists", path: canonical, ... })
    }
    // 1) clone (creates <canonical>/.git/ + working tree)
    yield* Clone.cloneRepo({ url: input.url, target: canonical, ... })
    // 2) scaffold the capsule on top of the existing tree
    yield* Capsule.createCapsule({
      projectRoot: canonical,
      options: { ... },
    }).pipe(Effect.mapError((cause) => ioError(canonical, cause)))
    // 3) optional bootstrap commit (NOT initGit — .git/ already exists)
    if (input.git?.commitInitial === true && input.git?.enabled !== false) {
      yield* Git.commitBootstrap({ projectRoot: canonical, options: input.git })
        .pipe(Effect.ignoreLogged)  // fail-open
    }
    return yield* self.summaryFor(canonical)
  })
}
```

We split `Git.initGit` into two helpers so `commitBootstrap` can be
called without re-running `git init`:

- `Git.initRepo` (only the `git init` step) — fail-open.
- `Git.writeGitignore` (only the `.gitignore` step) — fail-open.
- `Git.commitBootstrap` (only the `git add -A && git commit` step)
  — fail-open.

`initGit` becomes a thin orchestrator that calls all three in
sequence. The F3.2 callers keep using `initGit`; the clone path
calls only `commitBootstrap` after `cloneRepo`.

### 3. CLI `packages/opencode/src/cli/cmd/positronic-projects.ts`

Add `PositronicProjectsCloneCommand` and wire it into the parent
`PositronicProjectsCommand`. Handler:

```ts
handler: Effect.fn("Cli.positronic.projects.clone")(function* (args) {
  const summary = yield* withCliError(
    Effect.gen(function* () {
      const svc = yield* Projects.Service
      return yield* svc.clone({
        url: args.url,
        ...(args.name !== undefined ? { name: args.name } : {}),
        ...(args.displayName !== undefined ? { displayName: args.displayName } : {}),
        trust: args.trust,
        git: {
          enabled: !args["skip-git"],
          ...(args["git-commit"] ? { commitInitial: true } : {}),
          ...(typeof args["git-author-name"] === "string" ? { authorName: args["git-author-name"] } : {}),
          ...(typeof args["git-author-email"] === "string" ? { authorEmail: args["git-author-email"] } : {}),
          ...(typeof args["git-branch"] === "string" ? { branch: args["git-branch"] } : {}),
          ...(args["recurse-submodules"] ? { recurseSubmodules: true } : {}),
        },
        analyze: !args["skip-analyze"],
      })
    }),
  )
  UI.println(UI.Style.TEXT_SUCCESS_BOLD + `cloned project ${summary.name}` + UI.Style.TEXT_NORMAL)
  console.log(`  ${summary.projectRoot}`)
  console.log(`  git: ${summary.git ? "initialized" : "not initialized"}`)
  if (!args["skip-bootstrap"]) {
    UI.println("")
    UI.println(
      "Next: in the agent, run `/project " + summary.name + "` to switch into the project — the agent will offer to analyse it via the project-bootstrap skill.",
    )
  }
})
```

### 4. Slash template
`packages/opencode/src/command/template/positronic/project-clone.txt`

New file. Body:

```
/projects clone $ARGUMENTS

The operator invoked `/projects clone`. Parse the arguments:
- positional `<url>` (required): git-cloneable URL (HTTPS / SSH / git://).
  Ask the operator interactively when missing.
- optional `--name <slug>` (override URL-derived directory name)
- optional `--display-name <text>`
- optional `--trust <full|minimal|default>`
- optional `--skip-bootstrap` (suppress Fase B)
- optional `--skip-git` (do not add the bootstrap commit on top of upstream HEAD)
- optional `--git-commit` (add `chore(positronic): bootstrap project <name>`)
- optional `--git-author-name` / `--git-author-email` / `--git-branch`
- optional `--recurse-submodules`
- optional `--skip-analyze` (skip the introspection step)

Operate in two phases:

**Phase A (deterministic).** Validate the URL, call
`experimental.positronic.project.clone` with the parsed input. On
success, echo the returned summary (name, display name, trust,
project key, absolute path, `git: true|false`, inferred default
branch, head commit short SHA). On failure, surface the
`ProjectCloneError` message verbatim and stop — never proceed to
Phase B.

**Phase B (interactive, default).** Unless `--skip-bootstrap` was
set, hand off to `project-bootstrap`. Skip question 1 (name is
already set). Pre-fill question 2 (display name) and 3 (description)
from the cloned repo's README / package.json when the operator
has not answered them yet, but always confirm before persisting.
Pre-fill question 5 (stack) and 6 (verify) from the
`experimental.positronic.project.clone.analyze` capability; the
operator confirms. Run the rest of the skill (questions 4, 7-10)
as usual.

After Phase B completes, suggest the operator run
`/project <name>` to switch into the project.
```

### 5. Skill `project-bootstrap` update

`positronic/share/templates/global-skills/project-bootstrap/SKILL.md`:

- New "When to apply" clause: when the operator invoked
  `/projects clone <url>` and the slash template handed off to
  this skill, treat questions 1-3 as already answered unless the
  operator explicitly says they want to reconfigure. The skill must
  still confirm before persisting.
- New step at the top of "How to detect that you were invoked":
  when the slash command was `/projects clone`, the source is a
  cloned tree (not a freshly-scaffolded capsule). Read
  `experimental.positronic.project.clone.analyze` (if available)
  for the inferred stack / verify commands and pre-fill questions
  5 and 6.
- "Inputs collected from the operator" question 1 wording:
  clarify it is only asked when the slash was `/project-create`
  (not `/projects clone`).

### 6. Capability docs

Regenerate `positronic/docs/capabilities/project.md` via
`bun run docs:capabilities`. The new TSDoc on
`RegistryImpl.clone` and `analyzeClonedRepo` populates the
`experimental.positronic.project.clone` block automatically
(parallel to `experimental.positronic.project.create`).

## Tests

`packages/positronic-projects/test/clone.test.ts` (new file):

1. `clone() into a clean target creates .git/ + .positronic/` —
   spawns `git init` + a `git commit --allow-empty` in a tmpdir to
   stand up a fake remote, calls `RegistryImpl.clone`, asserts
   `<target>/.git/HEAD` exists and `<target>/.positronic/` was
   scaffolded on top.
2. `clone() rejects pre-existing target directory` — the fake
   remote exists; `<target>` is pre-created with a marker file;
   the call returns `RegistryError(reason: "already-exists")` and
   the marker file is still there.
3. `clone() with invalid URL yields CloneError(invalid-url)` —
   passes `not a url`; expect tagged error, no directory created.
4. `clone() with --skip-git does not add a bootstrap commit` —
   asserts `git log` on the resulting repo contains the upstream
   commit but no `chore(positronic): bootstrap project <name>`.
5. `clone() with --git-commit adds the bootstrap commit on top of
   upstream HEAD` — asserts `git log -1 --pretty=%s` matches the
   expected message and `git log -2 --pretty=%H` shows the
   upstream commit below.
6. `clone()'s .gitignore is written only when upstream lacks one` —
   two variants: (a) fake remote without `.gitignore` → ours is
   written; (b) fake remote with `.gitignore` → ours is **not**
   written, upstream's stays untouched.
7. `analyzeClonedRepo infers stack from package.json` —
   fake remote ships `package.json` with `scripts.test = "bun
   test"` and `dependencies.bun = "1.x"`; the analyzer returns
   `inferredStack: ["typescript", "bun"]` and
   `inferredVerify: ["bun test"]`.
8. `analyzeClonedRepo infers Go stack from go.mod` — covers
   `go.mod` and `Makefile` (`test:` target).
9. `analyzeClonedRepo infers Python stack from pyproject.toml` —
   covers `pyproject.toml` and `tox.ini`.
10. `deriveProjectNameFromUrl strips .git, normalises slug, lowercases`
    — table-driven test with the matrix below.
11. `clone() with --recurse-submodules=true passes the flag to git
    clone` — fake remote has a submodule; with the flag the
    submodule directory is present in the working tree.

`packages/opencode/test/cli/positronic-projects-clone.test.ts` (new
file) — covers yargs `.check()`:

- `--skip-git --git-commit` rejected.
- empty `--git-author-name` rejected.
- `--bootstrap-only` rejected.
- `<url>` required (CLI is headless; no interactive prompt).

### `deriveProjectNameFromUrl` matrix

```
https://github.com/anomalyco/opencode              -> "opencode"
https://github.com/anomalyco/opencode.git          -> "opencode"
git@github.com:anomalyco/opencode.git              -> "opencode"
ssh://git@gitlab.example.com/group/sub/MyRepo.git  -> "myrepo"
https://github.com/Foo/Bar.Baz                      -> "bar-baz"
https://github.com/x/y.git/                          -> "y"          # trailing slash
git://host/owner/repo                               -> "repo"
""                                                  -> throws CloneError(invalid-url)
"not a url"                                         -> throws CloneError(invalid-url)
```

## Rollout

- Default: ON. The new command is additive; no existing CLI
  surface changes.
- Opt-outs: `--skip-bootstrap`, `--skip-git`, `--skip-analyze`,
  `--no-recurse-submodules` (default).
- The F3.2 DoD checkbox
  `[ ] Fase A da projects create tambem chama Git.initGit ...`
  stays green (we did not regress `create`).

## Status atual e gaps em aberto (auditoria 2026-10-17)

Auditoria cruzada entre este plano e o estado real do código
confirmou que o capability está ~85% implementado. Mapeamento:

| Componente do plano | Estado real |
|---|---|
| Módulo `clone.ts` (CloneInput, CloneError, CloneAnalysis, `cloneRepo`, `analyzeClonedRepo`, `deriveProjectNameFromUrl`, `validateCloneInput`) | ✅ entregue — `packages/positronic-projects/src/clone.ts` |
| `RegistryImpl.clone()` integrado (fail-closed, `overwriteEmpty`, scaffold sobre clone, sem `initGit`) | ✅ entregue — `registry.ts` linhas 515-626 |
| `RegistryImpl.analyzeClone()` integrado | ✅ entregue — `registry.ts` linhas 628-635 |
| CLI `opencode projects clone <url>` com todos os flags do plano | ✅ entregue — `packages/opencode/src/cli/cmd/positronic-projects.ts` linha 520 |
| CLI `opencode projects clone-analyze` | ✅ entregue — mesma CLI, linha 586 |
| Slash `/projects-clone` + template | ✅ entregue — `command/index.ts` 238-243 + `template/positronic/projects-clone.txt` |
| Yargs `.check()` (`--skip-git --git-commit` mutex, empty strings, `--bootstrap-only` rejeitado, `<url>` required) | ✅ entregue — `positronic-projects.ts` 476-500 |
| `Git.writeGitignore` + `Git.commitBootstrap` separados (split do F3.2) | ✅ entregue — usados por `RegistryImpl.clone` |
| `clone.test.ts` cobrindo clean target, already-exists, overwriteEmpty, invalid-url, trim, skip-git | ✅ entregue — `positronic-projects/test/clone.test.ts` |
| Cap doc atualizado (`experimental.positronic.project.clone` + `clone.analyze`) | ✅ entregue — `positronic/docs/capabilities/project.md` 46-68 |
| **Endpoints HTTP `POST /experimental/positronic/projects/clone` e `POST /clone/analyze`** | ❌ **NÃO EXISTEM** — `httpapi/groups/positronic.ts` só tem `projects`, `openedProjects`, `project`, `openProject`, `deleteProject`, `projectTree`, `projectFile` |

**Gap real:** paridade HTTP. Hoje o CLI chama `RegistryImpl.clone()`
diretamente, mas clients remotos (TUI server-mode, integrações
externas) não têm como invocar `clone` ou `analyzeClone` por HTTP.
Necessário:

- Adicionar `POST /experimental/positronic/projects/clone` (input
  `CloneInput`, output `ProjectSummary`, errors `invalid-url`,
  `git-missing`, `already-exists`, `clone-failed`, `checkout-failed`,
  `io`).
- Adicionar `POST /experimental/positronic/projects/clone/analyze`
  (input `{ projectRoot }`, output `CloneAnalysis`).
- Mirror do handler em
  `packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts`.
- Atualizar `OpenApi.annotations` com `identifier`:
  `experimental.positronic.project.clone` e
  `experimental.positronic.project.clone.analyze`.
- Smoke test HTTP em
  `packages/opencode/test/server/httpapi-positronic-projects-clone.test.ts`
  (paralelo ao `httpapi-positronic-schedule.test.ts`).

## Divergências menores entre plano e implementação

- **Tooling de typecheck:** este plano (e o `POSITRONIC_CAPABILITY_PROJECTS_DELETE_PLAN.md` §6)
  cita `bun turbo typecheck`. A diretriz vigente do repositório
  (`positronic/AGENTS.md` §"Hook pre-push e typecheck") usa
  `./positronic/scripts/positronic-typecheck.sh`, um wrapper focado
  em Positronic que filtra workspaces do upstream não relacionados.
  Smoke tests deste capability devem usar o wrapper, não o turbo
  completo, para evitar SIGSEGV em workspaces
  `@opencode-ai/console-function` (já observado).
- **`deriveProjectNameFromUrl` export:** o plano fala em export
  nomeado direto (`export function deriveProjectNameFromUrl`); a
  implementação o expõe via `export * as Clone from "./clone"`, ou
  seja, o caller faz `Clone.deriveProjectNameFromUrl(...)`. Sem
  impacto funcional.
- **`overwriteEmpty`:** o plano original não cita este flag (foi
  adicionado durante a implementação para destravar clones em
  diretórios vazios pre-existentes). Documentado em `clone.ts`.

## History

- **2026-09-21** — Planning record created. Implementation deferred
  to a separate session after operator sign-off.
- **2026-10-17** — Auditoria dos itens em aberto cruzou este plano
  com o código real. Registry + CLI + slash + yargs + cap doc +
  `clone.test.ts` confirmados como entregues. Endpoints HTTP
  `cloneProject` e `cloneProjectAnalyze` adicionados como gap
  explícito.

## References

- [POSITRONIC_CAPABILITY_PROJECTS_PLAN.md](./closed/POSITRONIC_CAPABILITY_PROJECTS_PLAN.md)
- [POSITRONIC_CAPABILITY_PROJECTS_INTERACTIVE_PLAN.md](./POSITRONIC_CAPABILITY_PROJECTS_INTERACTIVE_PLAN.md)
- [POSITRONIC_CAPABILITY_PROJECTS_GIT_INIT_PLAN.md](./POSITRONIC_CAPABILITY_PROJECTS_GIT_INIT_PLAN.md)
- [POSITRONIC_F3_EXECUTION_PLAN.md](./POSITRONIC_F3_EXECUTION_PLAN.md)
  (F3.1.scaffold-project, F3.2)