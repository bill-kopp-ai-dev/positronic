# Positronic monorepo

Positronic and the related PBLabs projects belong to Positronic Bean Labs
(PBLabs). Bill Kopp (`bill.kopp.dev@gmail.com`) is the sole owner of the
applications and IaC, the sole human contributor, and the only person who
decides, approves, and signs. Agents provide technical assistance, not
additional approval authority. The company site,
`labs.positronicbean.com`, is under development and is not an operational
service or endpoint.

## Lean Single-Owner Workflow

- Bill's explicit instruction is the approval for its stated scope. Record it
  once and reuse it across affected repositories; do not require another owner,
  reviewer, PR, signature, handoff, or repeated acceptance for the same decision.
  A recorded decision is sufficient for project approval; cryptographic signing
  applies only when an actual distribution or provenance contract requires it.
- Implement, test, and document authorized work autonomously. Ask again only
  for a material change of scope, unaccepted risk, missing essential input, or
  an operation outside the authorization. For required manual intervention,
  stop and inform Bill with the exact action needed.
- Run checks proportional to the changed behavior. Reuse existing results for
  unchanged artifacts and equivalent environments; rerun affected checks when
  code, inputs, dependencies, or environment invalidate them. Do not repeat
  full audits, builds, scans, or cross-repository proofs merely for acceptance.
- Keep one technical record in the active plan and link it from summaries.
  Update ADRs and capability documentation when their contracts change, not
  to create duplicate reports or approval ceremonies for routine changes.
- Configuration should use supported defaults, one authoritative value per
  setting, and explicit overrides only when needed. Do not add confirmation
  layers for ordinary settings; preserve runtime permissions and safeguards
  for credentials, destructive actions, and privilege expansion.
- Tests establish technical results, not separate human approval gates.
  Preserve artifact identity, secrets, backups, ownership checks, and applicable
  build/runtime contracts. Approval of documentation does not authorize an
  unrequested publication, deployment, HOME migration, or production mutation.
- Commit and push to `main` when Bill requests them, without a mandatory PR
  or second approval. Keep existing hooks and never force-push implicitly.

Read `positronic/AGENTS.md` and the active plan before changes. Product main
is `main`. Application, upstream support and Positronic capabilities live in
`packages/`. No submodule or second workspace root is required.
Follow [ADR 0001](positronic/docs/decisions/0001-fork-strategy.md) for selective
OpenCode backports. Evaluate release changes individually and use
`positronic/scripts/positronic-fork.py` for audited patches and isolated
single-commit rehearsals. A full upstream baseline change is a separate
migration. Changes to incorporated sources require catalog regeneration and
an ADR in the appropriate family. Preserve one Effect identity and lock domain.
`opencode serve` remains the authority; never migrate operator HOME implicitly.
Run package tests from package directories.

Keep public documentation in English under [docs/](docs/README.md), with
[reference navigation](docs/reference/inventory.md) and
[release notes](docs/reference/realease/README.md). Keep development evidence
under `positronic/docs/`. Run `bun run docs:capabilities:check` when changing
generated capability references.

- To regenerate the legacy JavaScript SDK, run `./packages/sdk/js/script/build.ts`.
- After changing the public Protocol or Server `HttpApi`, run `bun run generate` from `packages/client`. Do not edit `src/generated` or `src/generated-effect` directly.
- Keep runtime dependencies directed from Schema to Core and Protocol, then from Core and Protocol to Server. Client runtime code may depend on Schema and Protocol but never Core or Server; `sdk-next` composes Client, Core, and Server.
- The product branch in this repo is `main`.
- Upstream sources are pinned by SHA in `positronic/upstream/patches.json`.

## Runtime Direction and Active Plans

[ADR 0057](positronic/docs/decisions/0057-native-agent-runtime.md) sets native
execution as the target for the Positronic agent on local machines and VPSs.
Use the existing native build, installer and systemd service as the starting
point on Linux. Keep `opencode serve` as the authority and run the TUI on the
host against the configured server. Support a native installation without
Docker when the deployment has no Docker MCP dependencies or pending Docker
ownership records.

Managed MCP servers and Percival continue to use Docker. Preserve authorized
host Engine access under ADR 0055 and the typed VCS, policy and maintenance
contracts while the native integration is qualified. Keep OCI deployment
and recovery procedures available for existing installations. Verify the
running deployment before work on it and review agent-specific IaC after the
runtime refactor.

Use the [plan index](positronic/docs/plans/README.md) to select active work
and identify the scope and limitations of archived plans. Plans 1–4 and 8
were administratively closed; their records preserve incomplete qualification
and do not direct new work by themselves. Plan 5 covers the MCP catalog and
management; Plan 6 covers the workflow skill. Independent work follows its
own active plan.

Verify the changed behavior with focused checks and reuse results for
equivalent artifacts and environments. Extend memory observation when the
measured trend, failure frequency or residual risk calls for it. Record
results and limits once in the active plan and identify whether they apply to
the checkout, a fixture or the installed release. Bill's authorization
covers the stated work without separate acceptance at each step.

For an authorized OCI-to-native cutover, use the applicable recovery and
qualification evidence in the archived Plan 3 and an active authorized plan.
Reconcile running sessions, pending inputs and jobs before stopping the OCI authority. Preserve
one writer per Positronic HOME, a consistent backup and a tested path back
to the prior release. Check the native service, a newly opened TUI and
configured MCP readiness after activation.

## Native Release Build and Installation

Use this procedure only for a deployment confirmed to run the native release.
For an existing OCI deployment, follow the OCI procedure below. Native TUI changes require a new native
release to be built and installed, then its server and TUI processes restarted.
Never assume the checkout is the version currently running.

1. Bun 1.4.2 is the only version for checkout work, CI, the OCI image, the update controller, and the native release. The pin is `packageManager` in the root `package.json` and `BUN_VERSION` in `positronic/scripts/positronic-native-build.py`. Do not use another Bun, including 1.4.4 from `PATH`. Check the executable with `"$BUN" --version`, then choose a unique output directory outside the checkout:

   ```sh
   BUN=/path/to/pinned/bun
   BUILD_DIR="/tmp/positronic-native-$(date -u +%Y%m%dT%H%M%SZ)"
   python3 positronic/scripts/positronic-native-build.py --bun "$BUN" --output "$BUILD_DIR"
   ```

   Review `$BUILD_DIR/release/build.json`, the build record, and the reported version before installation. Do not build with an unpinned system Bun or reuse a prior output directory.

2. Before replacing a release, inspect the active deployment and `positronic-broker-native.service`; confirm the current version, health, MCP connections, and that no session is actively working. Read the deployment settings from `~/.config/positronic/native.json` and the user service configuration. Preserve the configured HOME, projects directory, OpenCode config, and any already-authorized Journal opt-in. Do not print or copy credentials into logs or documentation.

3. Stop the service so its current owner releases the HOME, then install the explicit build using those existing settings:

   ```sh
   systemctl --user stop positronic-broker-native.service
   python3 positronic/scripts/positronic-native-install.py \
     --release "$BUILD_DIR/release" \
     --home "$POSITRONIC_HOME" \
     --projects "$POSITRONIC_PROJECTS" \
     --opencode-config "$OPENCODE_CONFIG"
   systemctl --user start positronic-broker-native.service
   ```

   Set the three path variables from the existing deployment; append `--journal-okf` to the install command only when that opt-in is already configured. `--enable` and `--linger` change service startup policy and are not routine release-install flags. The installer keeps the prior release and creates a backup; do not bypass its HOME ownership check.

4. Confirm `positronic --version` reports the built release, the user service is active, and health and MCP connectivity match the pre-install baseline. Exit any already-open TUI and launch `positronic` again; a running TUI process keeps the old code loaded. Check the changed screen in the newly launched TUI before considering the release deployed. If checks fail, use the installer backup and previous installed release to restore the prior deployment.

## Existing OCI Deployments and Docker MCP Operations

Follow [ADR 0055](positronic/docs/decisions/0055-trusted-host-docker-access.md)
for trusted host Engine access. The
[Docker first plan](positronic/docs/plans/closed/POSITRONIC_DOCKER_FIRST_HOST_ADMIN_PLAN.md)
records the implementation and local qualification; use its final Q1–Q6
conclusions rather than superseded intermediate statuses. Its local closure
does not qualify general distribution, controller/rollback, or the cause of OOM.

### Identify the running deployment

Use the procedure that matches the active deployment. For native releases,
correlate the launcher, effective systemd unit, running executable, served
version, release record and HOME.

- Establish whether the installed launcher targets Docker or native before
  selecting a release procedure. Correlate launcher, service/unit and drop-ins,
  effective Compose, running image ID, served version and build record. HEAD,
  a tag, a Compose label or `deployment.json` alone is not runtime identity.
- Resolve endpoint and builder from the deployment. Keep inspection, build,
  scan, Compose, server, reconciler and recovery on the intended Engine and
  verify its ID. Reject conflicts without changing the operator's global
  Docker context or silently falling back to another daemon/backend.
- Docker CLI presence does not prove connectivity. Check socket bind, its
  supplementary GID, endpoint and backend for server/reconciler. Preserve
  operator UID/GID, HOME, projects, TLS, secrets and overrides. Use shared
  absolute paths visible to the host daemon for bind sources; the agent's
  private `/tmp` is not such a source. Keep TUI temporary storage compatible
  with its UID, read-only rootfs and native library loading.

### Build, install and verify an existing OCI deployment

- Separate implementation/checks in the checkout from image build,
  installation and operational qualification. Missing host/provider access
  blocks only dependent work; continue independent implementation and prepare
  a concrete procedure before requesting indispensable host intervention.
- Build OCI acceptance candidates with
  `python3 positronic/scripts/positronic-docker-build.py --output <unique-directory>`
  from committed, clean sources into an empty directory outside the checkout.
  Follow the OCI script and Dockerfile, which pin the same Bun 1.4.2. Review
  `release.json`, `build-record.json`, commit/source tree, image ID and version;
  `--allow-dirty` produces a development build, not an acceptance candidate.
- A checkout correction does not update the image or installed host helpers.
  Identify affected launcher, renderer, CLI dispatcher, executor and controller
  components; update and validate them through their supported procedures when
  the delta requires it. Use the CLI belonging to the selected Docker release,
  not a stale native wrapper. Validate the effective Compose service inventory
  with its profiles, including the interactive TUI.
- Before an authorized cutover/restart, check legacy and V2 sessions/drains,
  pending inbox inputs, jobs, leases, controller requests and barriers. Closing
  a TUI or seeing an empty status from only one runner does not prove drain.
  Reconcile uncertainty before proceeding. Use the existing host-owned update
  path and [P6 recovery runbook](docs/legacy/docker-p6-recovery.md)
  when applicable; do not create a competing controller or bypass its checks.
- Preserve a viable release, its configuration and affected host artifacts.
  A Compose backup or retained defective image is not tested rollback. Reuse
  an explicit owner decision about recovery limits within its stated scope;
  do not generalize the historical rollback waiver to future deployments.
- After installation/restart, confirm the intended image and Engine, service
  result, health, MCP readiness and ownership against the baseline. Reopen the
  TUI and exercise the changed flow. Observe logs, events and resources for a
  bounded interval; healthy samples do not establish the cause of an OOM.

### Manage images, requests and MCP lifecycle on either runtime

- Use Docker CLI/Buildx/Compose through the shell for ordinary authorized
  Engine work; it does not require a project recipe. Keep the host bridge for
  VCS, policy and typed maintenance consumers. MCP containers do not inherit
  the Engine socket. Technical access does not authorize unrelated publication
  or deletion.
- Use `/mcp` or `positronic mcp server` for managed MCP changes; follow the
  [MCP workflow](positronic/share/templates/global-skills/mcp-docker-workflow/SKILL.md).
  Identify the full image ID/pinned digest, reread authorization and
  server/configuration revisions, and use supported authorization, image
  update/CAS, configuration, discovery and activation operations. Preserve
  applicable prior image/configuration and mounted data; never repair private
  registry/configuration files or operate independent Percival stacks.
- Keep direct build, exact-image scan, managed build, derived-image
  authorization and server promotion distinct. Direct shell work does not
  create managed receipts; scan-only cannot authorize a derived image; image
  authorization does not activate a server or rewrite legacy acquire policy.
  Bind scan/SBOM and provenance evidence to the exact image and effective gate.
- Diagnose `policy-denied` against the original payload and effective state
  before changing grants. For managed builds, make `--directory`/cwd match the
  authorized project's `agentRoot` and check project/recipe association.
  Persisted policy is not proof of loaded policy; compare revisions through
  supported interfaces. Distinguish support, offered interface, permission,
  authority/configuration and observed health.
- Persist intended session/message/request IDs before submission, capture
  returned call/job IDs and use the identifier expected by each interface.
  Session request history is not a global job inventory; `request-not-found`
  through another interface does not prove no effect occurred. After a lost
  reply, inspect the original operation
  before resubmission. Exact retries preserve identity/payload; changed payloads
  use a new linked intention. Do not replay terminal requests or admitted
  prompts merely to diagnose them.
- Scope ownership and cleanup by Engine, CID, owner/instance and Location.
  Global and project Locations may legitimately have separate MCP containers.
  Preserve live or ambiguous owners; never infer host process death from the
  agent container's `/proc`. Status reads/events must not trigger acquisition;
  preserve bounded reconnect behavior and test persistent failure in isolated
  fixtures rather than disrupting operational MCPs.
- Use uniquely named/labeled fixture resources and verify ownership and Engine
  before cleanup. Remove only resources created for that run; no global prune.
  An image unused by current containers may still be a retained recovery asset.
- Treat a skill's versioned source, packaged asset and installed HOME copy as
  separate artifacts. Image replacement preserves existing seeded files. Use
  supported preview/diff, expected hash and backup to upgrade installed skills
  while preserving customizations.
- Match evidence to the claim: test the actual runner/provider request and
  effective tool filters, then exercise the installed release when required.
  Diagnose provider/model errors before attributing a failed turn to MCP.
  Configuration eligibility is not runtime readiness; verify MCP handshake and
  a safe tool call, reusing valid conformance for the unchanged image. Reuse
  unaffected tests/scans and avoid paid calls solely to repeat acceptance.

## Branch Names

Use a short branch name of at most three words, separated by hyphens. Do not use slashes or type prefixes such as `feat/` or `fix/`.

Examples: `session-recovery`, `fix-scroll-state`, `regenerate-sdk`.

## Commits and PR Titles

Use conventional commit-style messages and PR titles: `type(scope): summary`.

Valid types are `feat`, `fix`, `docs`, `chore`, `refactor`, and `test`. Scopes are optional; use the affected package or area when helpful, e.g. `core`, `opencode`, `tui`, `app`, `desktop`, `sdk`, or `plugin`.

Examples: `fix(tui): simplify thinking toggle styling`, `docs: update contributing guide`, `chore(sdk): regenerate types`.

## Style Guide

### General Principles

- Keep things in one function unless composable or reusable
- Do not extract single-use helpers preemptively. Inline the logic at the call site unless the helper is reused, hides a genuinely complex boundary, or has a clear independent name that improves the caller.
- Avoid `try`/`catch` where possible
- Avoid using the `any` type
- Use Bun APIs when possible, like `Bun.file()`
- Rely on type inference when possible; avoid explicit type annotations or interfaces unless necessary for exports or clarity
- Prefer functional array methods (flatMap, filter, map) over for loops; use type guards on filter to maintain type inference downstream
- In `src/config`, follow the existing self-export pattern at the top of the file (for example `export * as ConfigAgent from "./agent"`) when adding a new config module.
- In Effect generators, bind services to named variables before calling methods. Do not use nested service yields such as `yield* (yield* Foo.Service).bar()`.

Reduce total variable count by inlining when a value is only used once.

```ts
// Good
const journal = await Bun.file(path.join(dir, "journal.json")).json()

// Bad
const journalPath = path.join(dir, "journal.json")
const journal = await Bun.file(journalPath).json()
```

### Destructuring

Avoid unnecessary destructuring. Use dot notation to preserve context.

```ts
// Good
obj.a
obj.b

// Bad
const { a, b } = obj
```

### Imports

- Never alias imports. Do not use `import { foo as bar } from "..."` or renamed imports like `resolve as pathResolve`.
- Never use star imports. Do not use `import * as Foo from "..."` or `import type * as Foo from "..."`.
- If a namespace-style value is needed, import the module's own exported namespace by name, for example `import { Project } from "@opencode-ai/core/project"`, then reference `Project.ID`.
- Prefer dynamic imports for heavy modules that are only needed in selected code paths, especially in startup-sensitive entrypoints. Destructure dynamic import bindings near the top of the narrowest scope that needs them so they read like normal imports. Avoid inline chains such as `await import("./module").then((mod) => mod.value())` or `(await import("./module")).value()`. Keep branch-specific imports inside the branch that needs them to preserve lazy loading.

### Variables

Prefer `const` over `let`. Use ternaries or early returns instead of reassignment.

```ts
// Good
const foo = condition ? 1 : 2

// Bad
let foo
if (condition) foo = 1
else foo = 2
```

### Control Flow

Avoid `else` statements. Prefer early returns.

```ts
// Good
function foo() {
  if (condition) return 1
  return 2
}

// Bad
function foo() {
  if (condition) return 1
  else return 2
}
```

### Complex Logic

When a function has several validation branches or supporting details, make the main function read as the happy path and move supporting details into small helpers below it.

```ts
// Good
export function loadThing(input: unknown) {
  const config = requireConfig(input)
  const metadata = readMetadata(input)
  return createThing({ config, metadata })
}

function requireConfig(input: unknown) {
  ...
}
```

- Keep helpers close to the code they support, below the main export when that improves readability.
- Do not over-abstract simple expressions into many single-use helpers; extract only when it names a real concept like `requireConfig` or `readMetadata`.
- Do not return `Effect` from helpers unless they actually perform effectful work. Synchronous parsing, validation, and option building should stay synchronous.
- Prefer Effect schema helpers such as `Schema.UnknownFromJsonString` and `Schema.decodeUnknownOption` over manual `JSON.parse` wrapped in `Effect.try` when parsing untrusted JSON strings.
- Add comments for non-obvious constraints and surprising behavior, not for obvious assignments or control flow.

### Schema Definitions (Drizzle)

Use snake_case for field names so column names don't need to be redefined as strings.

```ts
// Good
const table = sqliteTable("session", {
  id: text().primaryKey(),
  project_id: text().notNull(),
  created_at: integer().notNull(),
})

// Bad
const table = sqliteTable("session", {
  id: text("id").primaryKey(),
  projectID: text("project_id").notNull(),
  createdAt: integer("created_at").notNull(),
})
```

## Testing

- Avoid mocks as much as possible, you shouldn't be using globalThis.\* at all unless it's the only option.
- Test actual implementation, do not duplicate logic into tests
- Tests cannot run from repo root (guard: `do-not-run-tests-from-root`); run from package dirs like `packages/opencode`.

## Type Checking

- Always run `bun typecheck` from package directories (e.g., `packages/opencode`), never `tsc` directly.

## V2 Session Core

- Keep model inventory separate from eligibility: deprecated or disabled models
  must not be selected automatically or returned as usable defaults. Explicit
  unavailable selections fail locally before provider calls, without silently
  switching model/provider; preserve supported-API filtering and ordering among
  eligible candidates.
- Keep durable prompt admission separate from model execution. `SessionV2.prompt(...)` admits one durable `session_input` row before scheduling advisory `SessionExecution.wake(sessionID)` unless `resume: false` requests admit-only behavior. The serialized runner promotes admitted inputs into visible user messages at safe boundaries.
- Reusing a Session ID adopts the existing Session. Reusing a prompt message ID reconciles an exact retry only when Session, prompt, and delivery mode match; conflicting reuse fails. Historical projected prompts lazily synthesize promoted inbox records during exact retry.
- Keep `SessionExecution` process-global and Session-ID based. Its local implementation owns the process-local Session coordinator and discovers placement through `SessionStore` plus `LocationServiceMap.get(session.location)` only when a drain starts; no layer should take a Session ID. V2 interruption targets the active process-local ownership chain for that Session; idle or missing interruption is a no-op.
- Keep `SessionRunner`, model resolution, tool registry, permissions, and filesystem Location-scoped. Omitted `Location.workspaceID` means implicit-local placement; explicit workspace identity remains reserved for future placement semantics.
- Preserve one explicit `llm.stream(request)` call per provider turn and reload projected history before durable continuation. Do not bridge through legacy `SessionPrompt.loop(...)` or delegate orchestration to an in-memory tool loop.
- Keep local Session drains process-local until clustering is implemented. `SessionRunCoordinator` joins explicit same-Session resumes, coalesces prompt wakeups, and allows different Sessions to run concurrently. Advisory wakes drain eligible durable inbox rows only; post-crash continuation recovery requires a separate explicit design before it may retry provider work. A drain has no durable identity or transcript boundary.
- Keep delivery vocabulary explicit. Prompts steer by default and promote at the next safe provider-turn boundary while the current drain requires continuation. An explicit `queue` input remains pending until the Session would otherwise become idle; promote one queued input at that boundary, then reevaluate continuation before promoting another. Promoting any new user input resets the selected agent's provider-turn allowance; a batch of steers resets it once.
- Keep EventV2 replay owner claims separate from clustered Session execution ownership.
- Keep the System Context algebra, registry, and built-ins in `src/system-context`; keep Context Source producers with their observed domains, and keep Session History selection plus Context Epoch persistence Session-owned.
