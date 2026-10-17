# Plan: integrate `git init` into `projects create`

Status: implemented (2026-09-21).
Owner: positronic-projects.
Drives: F3.1.scaffold-project, F3.2 (operator intent per project).

## Motivation

`projects create` builds the capsule at `<root>/.positronic/`
(`PROJECT.md`, `policy.json`, `project.json`) but leaves the rest of
`<root>` unversioned. The Positronic posture is "autonomous agent
running on the operator's machine", which makes an auditable history
of the capsule itself valuable — even for projects that are not pure
code (research logs, decision records, datasets, drafts).

Today, the operator has to remember to `git init` manually after
running `projects create`, which means:

- the first commit rarely exists, so `.positronic/` shows up in `git
  status` noise forever, and
- the operator has to wire their own `.gitignore` for
  `.positronic/cache/`, `journal.lock`, etc.

Bringing `git init` into the same transaction as the capsule fixes
both: every project starts with a clean tree and a `chore(positronic):
bootstrap <name>` commit ready to receive edits.

## Design decisions

1. **Where it runs**: inside `RegistryImpl.create`, after
   `Capsule.createCapsule` and before `summaryFor`. That keeps
   `.git/` aligned with the rest of the capsule and makes
   `summary.git` a truthful snapshot at construction time.

2. **Idempotence**: `git init` on a directory that already has
   `.git/` exits 0 and is a no-op. We do not pre-check — we capture
   the result and surface it via the `ProjectSummary.git` flag.

3. **Fail-open by default**: if `git` is not in `PATH`, the call
   crashes, or the initial commit is impossible, `projects create`
   still succeeds (the capsule is already on disk). The failure is
   logged on stderr and reflected as `summary.git = false`. Future
   hardening can add `git-init-failed` to `RegistryError.reason`,
   but it is not in this milestone.

4. **Author identity**: we inject `-c user.name=<...>` and
   `-c user.email=<...>` only on the init / commit invocations; we
   do **not** touch `~/.gitconfig`. Default identity is
   `Positronic <positronic@local>`, overridable via
   `CreateInput.git.authorName` / `authorEmail`.

5. **`.gitignore`**: ships as a template at
   `positronic/share/templates/project/.gitignore` with a
   permissive baseline (`.positronic/cache/`,
   `.positronic/journal.lock`, `.positronic/scratch/`,
   `.positronic/*.local.*`). Caller can override via
   `CreateInput.git.gitignore`. The template is loaded by the same
   `loadProjectTemplate` helper that already serves `PROJECT.md`
   and `policy.json`.

6. **Initial commit** is opt-in. Default `commitInitial: false`. We
   do not want to surprise the operator with a `chore(positronic):
   bootstrap <name>` commit that they may want to amend or replace.

7. **Yargs caveat (re-stated)**: yargs treats `--no-X` as the
   negation of `--X`, which silently swallows flags. The CLI uses
   `--skip-git` for the negative path (same reasoning that produced
   `--skip-bootstrap`).

## API contract

### `CreateInput` adds

```ts
readonly git?: {
  readonly enabled?: boolean          // default: true
  readonly commitInitial?: boolean     // default: false
  readonly authorName?: string        // default: "Positronic"
  readonly authorEmail?: string       // default: "positronic@local"
  readonly gitignore?: string         // default: template or hard-coded
  readonly branch?: string            // default: "main"
}
```

### `ProjectSummary` adds

```ts
readonly git: Schema.Boolean
```

The flag is `true` when `<root>/.git/` exists after `create` returns.

### `RegistryError.reason` keeps its current literals

`git-init-failed` is **not** added in this milestone because the
fail-open contract guarantees `create` returns a usable capsule even
when `git` is missing. Surfacing a separate `reason` is left for a
follow-up when operators ask for stricter contracts.

### Capability surface

- `experimental.positronic.project.create` gains a `## Inputs` row
  documenting the new `git?: { ... }` block.
- `experimental.positronic.project.info` already returns the
  enriched summary; no extra capability needed.

### CLI flags

- `--skip-git`: skip the git init step entirely (default: init runs).
- `--git-commit`: alias for `--git --git-commit-initial` (init + initial commit).
- `--git-author-name <text>` / `--git-author-email <text>`: override the local author identity for the init + optional commit.
- `--git-branch <name>`: override the initial branch (default `main`).

The yargs `.check()` rejects `--skip-git --git-commit` and other
obvious mutex combinations.

## Implementation

1. **New module `positronic-projects/src/git.ts`**:
   - `initGit(input: { projectRoot; options? })` returns
     `Effect<{ initialized: boolean; committed: boolean; reason?: string }, never, never>`.
   - Uses `Bun.spawn` to call `git` synchronously per command, so
     `git init` and `git commit` cannot interleave with other
     filesystem operations.
   - On any non-zero exit or missing binary, logs to stderr and
     returns `{ initialized: false, committed: false, reason: <text> }`.

2. **`positronic-projects/src/registry.ts`**:
   - `RegistryImpl.create` calls `Git.initGit(...)` after
     `Capsule.createCapsule`.
   - `summaryFor` checks `fs.existsSafe(join(projectRoot, ".git"))`
     and fills `summary.git`.

3. **Template `positronic/share/templates/project/.gitignore`** (new):
   ```
   # Positronic runtime state — never tracked
   .positronic/cache/
   .positronic/journal.lock
   .positronic/scratch/
   .positronic/*.local.*
   ```

4. **CLI `projects create`** (in
   `packages/opencode/src/cli/cmd/positronic-projects.ts`):
   - Add `--skip-git`, `--git-commit`, `--git-author-name`,
     `--git-author-email`, `--git-branch` options.
   - Validate mutex with `.check()`.
   - Thread the resolved `git` block through `Projects.Service.create`.

5. **Skill `project-bootstrap`** (in
   `positronic/share/templates/global-skills/project-bootstrap/SKILL.md`):
   - Add an optional question 10 about overriding the
     `.gitignore` and the initial commit message.

6. **Slash template
   `packages/opencode/src/command/template/positronic/project-create.txt`**:
   - Document the new CLI flags and the `git` block in `CreateInput`.

## Tests

Add to `packages/positronic-projects/test/registry.test.ts`:

- `create() initializes a git repo when git is available` — covers
  the default path.
- `create() with --skip-git-equivalent does not initialize git` —
  uses `CreateInput.git.enabled = false`.
- `create() with commitInitial makes an initial commit` — uses
  `CreateInput.git.commitInitial = true`.
- `summary.git is true when .git exists, false otherwise`.

The `initGit` module is fail-open by construction; the tests do not
need to assert absence of `git` from `PATH` (CI assumes it), they
just exercise the happy path.

## Rollout

- Default: ON. Every `projects create <name>` now creates `.git/`
  inside `<root>`.
- Opt-out: `--skip-git` on the CLI or `git.enabled: false` on
  `CreateInput`.
- No breaking change for scripts that read `ProjectSummary` —
  `summary.git` is additive.

## History

- **2026-09-21** — Implemented: new `git.ts` module with fail-open
  `initGit`, `RegistryImpl.create` wires it in, `CreateInput.git`
  block + `ProjectSummary.git` field exposed, CLI gains
  `--skip-git` / `--git-commit` / `--git-author-*` / `--git-branch`,
  `.gitignore` template shipped at
  `positronic/share/templates/project/.gitignore`, skill body and
  slash template updated, 4 new tests green.