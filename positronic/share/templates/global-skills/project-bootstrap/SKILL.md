---
name: project-bootstrap
description: Configure a new or freshly cloned Positronic R&D project through a short, adaptive conversation and persist the confirmed project brief, success criteria, constraints, working practices, and permissions.
---

# Project bootstrap

Turn a new project capsule into a useful, durable R&D brief. The operator
should finish with a project that is understandable, actionable, and safe to
continue—not with a long generic questionnaire.

Use this skill after `/project-create`, `/projects-clone`, or an explicit
request to configure a new Positronic project. Do not use it for a small edit
to an established project or as a substitute for planning the project's first
goal.

## How to invoke the capabilities

Use the local CLI adapters by default. They call project domain services and
atomic writers without an HTTP listener, so they work inside a TUI
or single-shot agent without a parallel `serve` process. Resolve the executable
in this order: the absolute path in `$POSITRONIC_CLI`, then `positronic` from
`PATH`, then `opencode` from `PATH`. Do not rely on a shell alias.

| Identifier | Local CLI adapter | Purpose |
| --- | --- | --- |
| `experimental.positronic.project.info` | `projects info <keyOrName> --format json` | Resolve `<projectRoot>` and current summary. |
| `experimental.positronic.project.create` | `projects create <name> ... --format json` | Create a fresh project capsule. |
| `experimental.positronic.project.clone.analyze` | `projects clone-analyze <keyOrName> --format json` | Read-only introspection of a freshly cloned tree (used only on `/projects-clone`). |
| `runtime_capabilities` | native runtime tool | Read the host's current VCS and image grants and effective session permissions for one registered project. |
| Project metadata | `projects read-metadata <keyOrName>` then `projects update-metadata <keyOrName> --file <path> --expected-mtime <mtime>` | Read JSON content/mtime, then atomically patch confirmed display name, description, or bounded operational metadata. |
| `experimental.positronic.project.instructions.update` | `projects update-instructions <keyOrName> --file <path>` | Rewrite `PROJECT.md` atomically. |
| `experimental.positronic.project.policy.update` | `projects update-policy <keyOrName> --file <path>` | Validate and rewrite `policy.json`. |
| `experimental.positronic.project.git.init` | `projects git-init <keyOrName> ...` | Idempotent `.git/` initialization. |
| `experimental.positronic.skill.workshop.propose` | `skill create <name> --scope local --project-path <projectRoot> --file <path>` | Stage a Local Skill proposal. |

For multiline instructions, policy JSON, `.gitignore`, or `SKILL.md`, create a
mode-0600 input file in a temporary directory, pass it with `--file` (or
`--gitignore-file`), and remove the temporary directory after the command.
Never interpolate operator content into shell syntax. These input files are
not project state; use adapters for all capsule files.

A remote-only agent may bootstrap an existing capsule through the HTTP
project info and file routes under `/experimental/positronic/...`. Creation,
clone, clone analysis, Git init, and Local Skill proposal require a CLI on the
project host in this build; explain the limitation if it is unavailable.
Prefer `$POSITRONIC_URL`; otherwise use
an explicitly configured server URL. Reuse the authorization used for
`GET /api/health`, send JSON bodies, and surface any 4xx error verbatim.
The current HTTP surface writes `PROJECT.md`, `policy.json`, and descriptive
`project.json` fields through
`POST /experimental/positronic/projects/:keyOrName/file`. First read each
file with `GET` on the same route and `?path=<encoded-relative-path>`, then
send `{path, content, expectedMtime: <read-response.mtime>}` in the POST body.
A 409 conflict means the file changed; read it again and merge the confirmed
edits before retrying. If neither a local executable nor a reachable HTTP
runtime is available, stop and explain how to expose one.

Host-mediated VCS and image operations are separate from bootstrap. When a
later operator request needs one, use the native runtime tools and query
`runtime_capabilities` for the exact registered project first. In a global
session, name that project explicitly; never infer it from the working
directory, repository name, or OCI recipe root. Treat unconfigured,
unavailable, incompatible, and denied as distinct diagnostics. A listed grant
does not prove remote authentication or Docker Engine health, and bootstrap
must not publish, build, scan, authorize, or remove resources.

The shorthand `<keyOrName>` accepts the project's `name`, `projectKey`, or
absolute `<projectRoot>` path; pick whichever is in scope.

## Start from what already exists

Before asking a question:

1. Call `experimental.positronic.project.info` to resolve `<projectRoot>`.
2. Read the current `PROJECT.md`, `project.json`, and `policy.json` from
   `<projectRoot>/.positronic/`.
3. Reuse facts the operator already supplied in the request or current
   session. Never ask them to repeat known information.
4. If meaningful project-specific content already exists, summarize it and ask
   whether to fill its gaps or update selected fields. Preserve everything the
   operator does not explicitly change. If they decline, stop cleanly.

For a cloned project, also inspect its repository documentation (README,
top-level docs, recent commits). Treat inferred stack and verification commands
as suggestions, not facts. Confirm them before persistence. A repository's
technology does not reveal its research purpose, intended outcome, or
governance requirements.

Inspect `<projectRoot>/AGENTS.md` and the upstream lowercase `agents.md`
directly. The registry seeds the canonical file from the versioned project
template on create or clone only when neither file exists. Preserve an
existing file and offer a small, opt-in addition: for historical decisions or
durable facts, load the global `memory-navigation-workflow` skill when
available, consult this project's authorized memory and journal, and verify
current evidence. Do not duplicate the skill body locally. If neither file
exists because the template was unavailable, create canonical `AGENTS.md`
with Working conventions, Verification and Open questions sections and that
same short memory rule. Never create a competing canonical file alongside
an existing lowercase file.

### When the capsule came from a clone

If the slash command was `/projects-clone <url>` (or `projects clone <url>` on
the CLI) rather than `/project-create <name>`, the capsule already has a tree
and a `.git/`. Use the dedicated capability to pre-fill the answer before
asking the operator:

| Identifier | Local CLI adapter | Purpose |
| --- | --- | --- |
| `experimental.positronic.project.clone.analyze` | `projects clone-analyze <keyOrName> --format json` | Read-only introspection of `<projectRoot>`. |

The endpoint takes `<keyOrName>` (the project's `name`, `projectKey`, or
absolute `<projectRoot>`) and returns `CloneAnalysis` — a read-only record
with:

- `defaultBranch` (the remote default, falling back to the checked-out branch
  on detached-HEAD or `--single-branch` clones);
- `remoteUrl`, `headCommit`, `isClean`;
- `inferredStack[]` (e.g. `["typescript", "node"]`, `["go"]`,
  `["python"]`) — derived from package-manager lockfiles and stack markers;
- `inferredVerify[]` (e.g. `["bun run test", "npm run typecheck"]`, `["make
  test", "go test ./..."]`) — derived from `package.json` scripts and
  `Makefile`/`tox.ini`/`noxfile.py`/`go.mod`/`Cargo.toml`;
- `hasGitignore`, `hasReadme`, `hasLicense` — surface these to keep the
  conversation about substance, not bookkeeping. Inspect instruction files
  directly; `CloneAnalysis` does not report `hasAgents` or `agentsFilename`.

Treat the analysis as suggestions, not facts. Confirm with the operator
before persisting. Suggested pre-fill:

- Surface the inferred `defaultBranch`, `headCommit` short SHA, and
  `hasLicense`/`hasReadme`/`hasGitignore` flags as a single sentence at the
  start of the conversation: "I cloned `…/<name>` (HEAD `<short-sha>` on
  `<defaultBranch>`). It ships a README, a LICENSE, and a `.gitignore`. I
  inferred the stack as `<stack>` and the verify commands as `<verify>`.
  Confirm or correct each before we record anything."
- Use `inferredVerify[]` to seed the `## Verification` section of
  `PROJECT.md` and the `policy` negotiation (question 5). Treat `make test`
  / `bun run test` etc. as concrete, evidence-ready commands; if there are
  several, ask which one is the canonical entry point rather than recording
  all of them.
- Use `inferredStack[]` in the language and follow-up questions under
  "Tailor only what is relevant". When the stack is `python`, focus the
  follow-up on data source and tooling; when it is `typescript` or `node`,
  focus on build and test environment.
- Treat `isClean: false` as a normal state during bootstrap — the
  `RegistryImpl.clone` scaffolded `.positronic/` on top of the cloned tree
  without committing. Mention uncommitted `.positronic/` only if the
  operator asks; it is not a project fact worth surfacing as a question.

Only invoke the analyzer after `/projects-clone`; never invoke the
analyzer on a `/project-create` flow, and never depend on it (analysis is a
hint, not a contract; if it returns empty or fails, fall back to asking the
operator the same questions you would in a non-cloned bootstrap).

## Operational readiness

After resolving or creating the project, call `runtime_capabilities` with
`{ project: <project name>, refresh: true }` when the native tool is available.
Do this for both create and clone, even when `--skip-bootstrap` skips the
conversation. Reuse a diagnostic already obtained this turn unless configuration
has changed. Summarize the returned VCS repositories/refs, image recipes, and
effective permission states. This is the authoritative current grant view; do
not infer grants from `PROJECT.md`, the clone URL, GitHub owner, or trust.

Compare those grants with observed project facts from `projects info`,
`clone-analyze` (clone only), and read-only repository inspection. Explain
which operations are ready, not applicable (for example, no remote or no
Dockerfile), or missing an input/profile. A grant announcement does not prove
remote authentication, Docker Engine health, or permission for the current
session. If the runtime tool is denied or unavailable, report readiness as
unknown and give the operator the exact limitation; do not treat that as a
missing grant.

Never change host VCS/image policy, choose a different authentication identity,
push, build, scan, authorize, promote, or remove resources during bootstrap.
Do not turn inferred verification commands into host checks. Persist only
confirmed project content through the existing adapters. If bootstrap is
interrupted, resume against the existing capsule and refresh the diagnostic;
never recreate or reclone to resume it.

## Conversation contract

Tell the operator that setup takes a few short questions and that
"skip", "not known yet", or "use the default" are valid answers. Then:

- Use the language and level of detail established in `USER.md`.
- Ask one short question at a time. If one answer covers several topics,
  consume it once and move on.
- Prefer plain research language over capsule, capability, MCP, or policy
  jargon. Explain a technical choice only when the operator must decide it.
- Offer a concise proposed value when project artifacts support one; label it
  as inferred and make correction easy.
- Persist each confirmed answer before moving on. If persistence fails, show
  the actual error and offer retry, skip, or stop.
- Do not turn every possible field below into a question. The core setup is
  small; conditional details apply only when useful.

## Core setup

### 1. Project name, only when missing

If `/project-create` supplied no positional name, the slash template passes an
empty `$ARGUMENTS`. Ask for a short project name and normalize a proposed slug
only with confirmation. The name must:

- match `^[a-z0-9][a-z0-9-]*$`;
- be 1–63 characters;
- not collide with an existing capsule under `$POSITRONIC_PROJECTS/Projects`.

The registry boundary enforces all three. A local CLI validation error (or HTTP
`400 Bad Request`) means the operator needs to retry with a different slug; an
already-exists error (or HTTP `409 Conflict`) means the slug is taken — show
both as-is. A cloned project already has a name, so never ask for it again.

### 2. Purpose and intended outcome

Ask, in the operator's language:

> In one or two sentences, what problem will this project address, and what
> useful outcome should it produce?

Use the answer to propose:

- a human-readable display name;
- a one-line description for project listings; and
- a `## Purpose and intended outcome` section.

Confirm the proposal in plain language. Do not infer a scientific claim,
business objective, or application that the operator did not state.

### 3. Deliverables and evidence of success

Ask:

> What should the project deliver, and what evidence will show that it worked?

Capture concrete deliverables, acceptance criteria, relevant research
questions or engineering requirements, and any stated hypothesis. If the
answer is not known, record the missing decision under `## Open questions`
instead of forcing premature precision.

Ask about project stage—exploration, feasibility, prototype, validation,
scale-up, production, or another description—only when it changes the
appropriate evidence or workflow.

### 4. Constraints and material risks

Ask one focused question about the constraints most likely to change the plan,
such as deadline, budget, facilities, samples, data access, compute,
collaborators, confidentiality, safety, ethics, regulation, IP, or
sustainability. Do not recite this list unless examples help.

Capture known controls or required reviewers. "No known constraint" is a
valid answer. Never interpret silence as approval for hazardous, clinical, or
regulated work.

### 5. Working permission

If trust was not supplied at creation, explain the choices briefly:

- `full`: work freely inside the project, subject to explicit denies;
- `default`: use the runtime's standard permission behavior;
- `minimal`: ask when no rule already decides.

Confirm one value. Clarify that trust controls tool permissions; it does not
waive scientific, safety, ethical, regulatory, or external-action approval.

## Tailor only what is relevant

Use the project purpose to select at most the useful follow-up questions:

- **Laboratory, biotechnology, chemistry, or materials:** established methods,
  samples/materials, instruments, controls, units, provenance, facilities,
  safety review, disposal, and required approvals.
- **Medical or pharmaceutical:** research stage, intended use, population or
  data context, endpoints, evidence standard, ethics, privacy, quality, and
  regulatory oversight. Do not request participant-level or clinical secrets
  in the bootstrap conversation.
- **Data science or machine learning:** data source and access, target, metrics,
  baselines, split strategy, leakage risks, compute, model/version tracking,
  and reproducibility.
- **Software or computational engineering:** Primary stack, important
  interfaces, build environment, and Verify commands such as tests,
  type-checks, simulations, or benchmarks.
- **Hardware, energy, or process engineering:** requirements, interfaces,
  operating conditions, models, prototypes, test methods, safety, and
  environmental constraints.
- **Literature, theoretical, or analytical research:** question, source scope,
  inclusion/exclusion criteria, assessment method, and synthesis deliverable.

Ask only what is needed to begin responsibly. Put consequential unknowns in
`## Open questions`; they are valid project state, not bootstrap failure.

## Persist the project brief

Use `experimental.positronic.project.instructions.update` to rewrite
`PROJECT.md` atomically. Retain operator sections and avoid duplicating global
identity rules. Use only the relevant headings:

- `# <display name>`
- `## Purpose and intended outcome`
- `## Scope and success criteria`
- `## Research questions and requirements`
- `## Methods and resources`
- `## Risks and governance`
- `## Working conventions`
- `## Verification`
- `## Open questions`

Do not create empty sections. Put confirmed facts under their natural heading
and unresolved, decision-relevant items under `Open questions`.

Persistence mapping:

- **Display name:** limit it to 256 characters. Update
  `project.json.displayName` using the metadata adapter and the leading
  `PROJECT.md` heading using the instructions adapter to the same confirmed value.
- **Description:** update `project.json.description` and mirror it in
  `## Purpose and intended outcome`. Read metadata first to capture `mtime`,
  then pass a JSON patch containing only `displayName` and/or `description`
  to `update-metadata --expected-mtime`. Use `description: null` only to remove
  a confirmed description. A conflict requires rereading and merging before
  retrying. Other fields, identity, and timestamps remain protected. The HTTP
  file adapter accepts the full preserved document with the same mtime check;
  only display name and description may change.
- **Trust:** call `experimental.positronic.project.policy.update` with the
  confirmed policy (`{ trust, default?, rules?, sensitivePaths? }`). The
  adapter re-validates `sensitivePaths` patterns and rejects traversal
  sequences before any write to disk.
- **Project brief and working practices:** merge through
  `experimental.positronic.project.instructions.update`; never replace
  unrelated operator content. Empty content is rejected.

## Optional technical setup

Do not ask these by default when they do not help the project:

- Record lint, formatting, naming, data, units, notebook, protocol, or
  repository conventions under `Working conventions`. Use existing project
  practice or an operator-confirmed choice; do not invent a tool.
- Record computational tests or scientific validation under `Verification`.
  Verification is evidence, not limited to shell commands.
- When useful and confirmed, configure only the bounded technical fields in
  `project.json`: project-relative `operations.image.dockerfile`, `context`,
  supported `platform`, and an optional `managedServerId` hint. Read metadata,
  merge the confirmed fields, then update through `projects update-metadata`
  with the current expected mtime. Paths must remain inside the project and
  reject symlinks. The server verifies any managed association against its
  inventory. Never add authentication profiles, endpoints, commands, build
  arguments, network, mounts, secrets, resource limits, or host powers to the
  capsule. Missing or uncertain values keep host defaults.
- If MCP integrations are requested, this bootstrap workflow has no MCP
  installation/write capability. Record confirmed requests under `## MCPs`
  and clearly mark manual setup; never invent an integration. This does not
  replace the separate, host-mediated runtime tools for explicitly requested
  VCS publication or image operations.
- If a repeatable project-specific procedure would benefit from a Local Skill,
  offer it only after the core setup. Submit confirmed drafts through
  `experimental.positronic.skill.workshop.propose` with `scope: "project"`
  and `projectPath: <projectRoot>`; approval remains with the operator.
- If `experimental.positronic.project.info` reports `git: false`, explain
  that initialization was skipped or failed and offer to call
  `experimental.positronic.project.git.init`. The adapter is idempotent:
  a second call on a project that already has `.git/` returns
  `{ initialized: true, committed: false, reason: "already-initialized" }`.
  Use the packaged baseline `.gitignore` only with confirmation. Never
  replace an existing `.gitignore` silently. Create an initial commit only
  when explicitly requested, using per-command author settings rather than
  changing `~/.gitconfig`.

## Boundaries

- **Never** write directly to `<projectRoot>/.positronic/*` with a generic
  write tool. Use the metadata adapter for display name and description.
  Use
  `experimental.positronic.project.instructions.update`,
  `experimental.positronic.project.policy.update`, and
  `experimental.positronic.skill.workshop.propose` to preserve validation
  and audit history.
- **Never** invoke `/goal`, `/schedule`, `/journal`, or `/memory-navigator`.
  Bootstrap prepares the capsule; those workflows remain separate.
- Never push, publish, message external parties, purchase, schedule work, or
  perform hazardous physical actions.
- Never invent project facts, references, commands, dependencies, integrations,
  approvals, or results.
- Do not make optional integrations, skills, Git, linting, or formatting a
  condition for successful bootstrap.

## Verify and hand off

Before finishing:

1. Call `experimental.positronic.project.info` and confirm name, display name,
   description, trust, root, and Git state.
2. Re-read `PROJECT.md` and confirm that the operator-approved purpose,
   success evidence, constraints, and relevant working practices persisted.
3. Confirm that `policy.json` and `project.json` remain valid and preserve
   unrelated values.
4. If Local Skills were proposed, confirm they are visible in
   `/skill-workshop` (read via
   `experimental.positronic.skill.workshop.list`).

Return a short summary: project name and path, what was configured, material
open questions, and the next recommended action. Usually that is
`/project-open <name>`, followed by creating the first goal when the operator
is ready. Optional fields may remain open; a valid, truthful minimum project
brief is enough to complete bootstrap.
