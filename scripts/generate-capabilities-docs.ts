import { join, relative, resolve } from "node:path"

type Capability = {
  readonly name: string
  readonly description: string
  readonly invoker: string
  readonly input: string
  readonly output: string
  readonly example: string
  readonly adr: string
}

const repositoryRoot = resolve(import.meta.dir, "..")
const outputDirectory = join(repositoryRoot, "docs", "reference", "capabilities")
const check = Bun.argv.includes("--check")

const sources = [
  {
    file: "packages/positronic-projects/src/registry.ts",
    slug: "project",
    owner: "@positronic/projects",
    title: "Project registry capabilities",
    appendix:
      "\n\n### Session selection and operator presentation\n\nThe operator selection (`project.open`/`project.close`) is distinct from a session's effective binding. The TUI uses `GET /experimental/positronic/sessions/:sessionID/project` to read authoritative state and `POST` to select a capsule or explicitly close to `global`, always with a stable `requestID` and `expectedRevision`. Switching preserves the same `sessionID` and history, atomically updates `location`, `projectID`, subpath and revision, and confirms Journal only after commit.\n\n`/project-open <name|key|path>` retains input when selection fails; it reports `session-busy`, revision conflict, `project-not-found`, `project-unavailable`, `registry-unavailable` or persistence failure without inventing success. In the Navigator opened from Chat, Enter first confirms session placement and only then opens the same project in the operator's global selection; a later failure is a partial result. On the Navigator Home, confirmed global opening precedes the local next-session target. `/project-close` makes the conversation's global location explicit and clears only the local target on Home, without deleting the global selection. On Home, the target is only the next session's selection until creation; in Chat, the indicator reads the current session binding. Lost placement responses are reconciled through the receipt; a lost global-open response is reconciled against the effective selection before resending, and delayed responses from another chat are discarded.\n\nLocation resolution uses the registered capsule and `ProjectV2`, including valid worktrees; a removed capsule, symlink, path outside the registry or mismatched identity results in explicit unavailability without falling back to another project. Selecting a session does not expand grants, transfer sockets to MCPs or change another session's selection.\n",
  },
  {
    file: "packages/positronic-journal/src/service.ts",
    slug: "journal",
    owner: "@positronic/journal",
    title: "Project journal capabilities",
    // Preserve the existing Navigator guidance through generation.
    appendix:
      "\n\n### Navigator presentation (UX, 2026-10-16)\n\n`/journal-navigator` presents read-only Markdown content before metadata, with Content (`[`), Activity (`]`), Technical (`i`) and OKF (`o`) tabs. The `Needs review` filter corresponds to `Pending Review`; the MOVE phrase retains the canonical target. `Ctrl+U` clears search; Enter/Esc when leaving editing preserve it. Forms use Tab/Shift+Tab for focus and arrows for values. Adaptive layout, query counts and structured health preserve authorization, pagination, CAS, typed confirmation and rereading between Restore and any later effect. The navigator applies authorization and concurrency checks to actions.\n\n### Limited quality assessment and errors (0026/0027)\n\nAppend/update return optional `contentAssessment` (compatible with old records): `no-signal|review-required`, rule `journal-quality-v1`, fields `body|description` and `factualVerification=not-assessed`. Suspicions atomically create an `unsupported/pending` review and block projection. An update does not automatically resolve reviews. Tool errors show the known reason/code and guidance without payload or token. Handles are copied literally; retries preserve the payload.\n",
    namespace: "experimental.positronic.project.journal",
    runtimeStatus:
      "Private OKF foundation (POSITRONIC_JOURNAL_OKF=1), ADRs 0023–0027. JournalAccess owns authenticated actor/session/target/policy resolution; transport inputs never supply principals or runtime delegations. Content append/update and factual synthesis require agent authority. Dream append and maintenance actions use bounded server-created delegations. The durable Memory bridge and publication/retraction barrier preserve source identity and current authorization. J-15 provides reversible lifecycle/archive/restore and compaction; semantic synthesis still requires review. J-16 coordinates due tasks on the existing Heartbeat, validates budgets and measures administrator-only disk coverage; Journal quota remains 16 MiB/bundle and 64 MiB total, while Memory/shared SQLite are observed separately. Physical purge/generation collection is disabled pending operational retention policy. G2 and production activation remain gated; no real HOME is converted automatically.",
  },
  {
    file: "packages/positronic-goal/src/service.ts",
    slug: "goal",
    owner: "@positronic/goal",
    title: "Session goal capabilities",
  },
  {
    file: "packages/positronic-schedule/src/service.ts",
    slug: "schedule",
    owner: "@positronic/schedule",
    title: "Durable schedule capabilities",
  },
  {
    file: "packages/positronic-heartbeat/src/service.ts",
    companions: [
      "packages/opencode/src/positronic/journal/dream-journal.ts",
      "packages/opencode/src/positronic/journal/maintenance-runtime.ts",
    ],
    slug: "heartbeat",
    owner: "@positronic/heartbeat",
    title: "Global heartbeat capabilities",
    namespace: "experimental.positronic.heartbeat",
    runtimeStatus:
      "One global Heartbeat definition/session per HOME. The opt-in journalize-dream task runs within that dispatcher, with explicit source-session delegation, durable completion reservations/claims/checkpoints and idempotent Journal append. Local operator CLI configures the task; public HTTP Heartbeat set/pause/resume semantics are unchanged. Dream remains independently opt-in. J-16 adds disabled-by-default daily maintenance and weekly compaction review on the same admitted Heartbeat, per-source durable dry-runs/reports, action-scoped operator delegations and effective-cadence status. Compaction proposals remain pending-agent; retention preserves originals and Memory usage is observed separately from enforced Journal quota (ADR 0027).",
  },
  {
    file: "packages/positronic-policy-hierarchy/src/service.ts",
    slug: "policy",
    owner: "@positronic/policy-hierarchy",
    title: "Scoped permission capabilities",
  },
  {
    file: "packages/positronic-mcp-docker/src/service.ts",
    companions: ["packages/opencode/src/positronic/runtime/access.ts"],
    slug: "mcp-docker",
    owner: "@positronic/mcp-docker",
    title: "Positronic MCP capabilities",
    runtimeStatus:
      "The server composes MCP discovery and execution through the Session V2 registry. Managed MCP servers run in containers and do not receive the Engine socket. Readiness depends on the configured Engine, server, permissions and release; a successful fixture does not qualify an installed image. Skill source, packaged assets and installed copies are distinct; review changes and preserve a backup before upgrading installed skills.",
    appendix:
      "\n\n### Managed image maintenance (0028)\n\nThe `positronic mcp maintenance` CLI exposes capabilities, submit, status, cancel, authorize and remove through the private bridge. Host recipes pin project, paths, Dockerfile, platform, arguments and limits. Jobs capture snapshot, image ID and scan/SBOM hashes; retries use the same identity and never repeat a mutation after an uncertain restart. The manager preserves CAS and ownership for images, profiles, activation and rollback. Images derived from completed receipts may run only with the approved server host template. Grants are opt-in; the bridge does not offer generic shell/argv. General agent access to the Engine is governed by ADR 0055; native integration and bridge continuity require qualification under ADR 0057.\n\n### VCS publishing (0031)\n\nThe `positronic mcp vcs` CLI uses host policy independent of Docker recipes, with exact existing refs, fast-forward commits, CAS, isolated hooks without secrets and immutable durable receipts. Status observes the remote; retries and reconciliation do not repeat uncertain effects. SSH stays on the host. The implementation is opt-in and requires fast-forward publication. The API's presence does not establish deployment.\n\n`vcs_preflight` and `positronic mcp vcs preflight` inspect target commit and host requirements without running checks or probing the remote. `ready` does not guarantee publication. Reading requires a grant and permission per project/repository/ref; an older executor may not offer the operation. `runtime_policy_get` exposes `checksSummary` and selectable alternatives without changing policy. Durable failures preserve optional diagnostics and are recovered through the original request. Availability depends on the configured executor and grants.\n\n### Executor diagnostics and policy (0032)\n\nThe `runtime_policy_get`, `runtime_policy_update` and `runtime_policy_operation` tools and `positronic mcp policy` CLI share the host backend. Ed25519 authorization binds the server decision to scope and payload; the bridge token does not grant write access. Revision, backup, receipt and reload protect concurrency and recovery. The `runtime-policy-management` skill guides usage and preserves customizations. Stderr diagnostics publish only constant classifications; jobs display a safe recipe snapshot and VCS retains queryable dry-runs after restart.\n\n### Local build references (0033)\n\nA new build automatically names its output and publishes `imageName`, `imageId`, `configDigest`, `manifestDigest`, `manifestMediaType`, `localReference` and `imageResolution`. `imageId` is the Engine identity; in current containerd it may be the manifest. Only a `localReference` with `verified` resolution should feed another build. Raw metadata, labels and environment do not cross the bridge. Discovery advertises `imageReferences` for the new support; advertisement does not probe the Engine. Absence in an older executor means capability is unknown. Old receipts use `legacy`, existing scans use `not-applicable`.\n\nDeclare producer IDs in the registered project's `operations.image.localBases` (or static host recipe), use their literal `localReference` values in FROM/COPY, and query `runtime_capabilities(refresh: true)` before submission. The consumer receipt freezes bases and scan/SBOM/gate; bases belong to the same project and the producer gate must have enforced all required severities. The executor validates local references against its supported grammar. A missing or mismatched base yields `base-unavailable`, without inferring this from registry stderr. Do not copy imageId to manifestDigest or manually tag on the host.\n\n`image_remove`/CLI removes only its own eligible reference and returns `referenceRemoved` and `contentRemoved`, which may differ for content with other tags. The result is in `image_job.removal`. Uncertain state is observed through the same request without repeating the effect. Admitted/active dependencies and existing protections block removal; history does not create an eternal lease.\n\nStatic recipes manage `localBases` through the same signed policy tool/CLI at project scope, with revision and reset; global defaults reject job IDs. Project-owned fields do not accept duplicate overrides.\n",
  },
  {
    file: "packages/positronic-skill-workshop/src/service.ts",
    slug: "workshop",
    owner: "@positronic/skill-workshop",
    title: "Skills Workshop capabilities",
  },
  {
    file: "packages/opencode/src/positronic/memory/access.ts",
    companions: [
      "packages/positronic-memory-graphify/src/service.ts",
      "packages/opencode/src/positronic/memory/graph-operations.ts",
      "packages/opencode/src/positronic/memory/runtime.ts",
      "packages/opencode/src/positronic/memory/recall.ts",
    ],
    slug: "memory",
    owner: "opencode MemoryAccess",
    title: "Global Memory capabilities",
    runtimeStatus:
      "MG6: global Memory is the runtime contract. Graphify is the default and SQLite is explicit; storage belongs to server HOME. Legacy project graphs/checkpoints are not discovered or imported. Application reads/writes use server-authorized global MemoryAccess; durable graph updates are exposed through Dream and global operation surfaces.",
    appendix:
      "\n\n### Provenance and quality (0026)\n\n`origin.resolution=verified` identifies resolved provenance; `validity=valid` identifies active evidence. Neither represents factual verification or linguistic confidence. Persisted identity remains compatible. Journal notes ineligible due to review are durably suppressed in the outbox, with subsequent retraction of the previous projection and recovery after backend failure.\n",
  },
  {
    file: "packages/opencode/src/dream.ts",
    companions: ["packages/opencode/src/positronic/memory/dream-review.ts"],
    slug: "dream",
    owner: "opencode Dream System",
    title: "Dream System capabilities",
    runtimeStatus:
      "MG6: Dream and its coordinator are global per server HOME. Source collection is authorized and bounded; legacy project checkpoints are not imported.",
  },
  {
    file: "packages/positronic-global-agent/src/service.ts",
    slug: "agent",
    namespace: "experimental.positronic.agent",
    owner: "@positronic/global-agent",
    title: "Global Agent capabilities",
    runtimeStatus:
      "Agent Harness TUI reads/edits AGENTS, SOUL and USER through the server. Writes require the trusted local host channel (including host plugins); HTTP attach is read only. SHA-256 CAS, exact snapshots and a cross-process HOME lock protect cooperative writers. Context reloads each turn with unchanged budgets.",
  },
] as const

const documents = await Promise.all(
  sources.map(async (source) => {
    const path = join(import.meta.dir, "..", source.file)
    const capabilities = [
      ...parseCapabilities(await Bun.file(path).text(), source.file),
      ...("companions" in source
        ? (
            await Promise.all(
              source.companions.map(async (file) =>
                parseCapabilities(await Bun.file(join(import.meta.dir, "..", file)).text(), file),
              ),
            )
          ).flat()
        : []),
    ]
    return {
      path: join(outputDirectory, `${source.slug}.md`),
      content: renderCapabilityDocument(source, capabilities),
      capabilities,
    }
  }),
)

const outputs = [
  ...documents,
  {
    path: join(outputDirectory, "README.md"),
    content: renderIndex(documents),
  },
]

const stale = await Promise.all(
  outputs.map(async (output) => {
    const current = await Bun.file(output.path)
      .text()
      .catch(() => undefined)
    return current === output.content ? undefined : output.path
  }),
)
const changed = stale.filter((path): path is string => path !== undefined)

if (check) {
  if (changed.length === 0) process.exit(0)
  console.error(
    `Capability documentation is stale:\n${changed.map((path) => `- ${relative(repositoryRoot, path)}`).join("\n")}`,
  )
  process.exit(1)
}

await Promise.all(outputs.map((output) => Bun.write(output.path, output.content)))

function parseCapabilities(source: string, filename: string): readonly Capability[] {
  const comments = [...source.matchAll(/\/\*\*([\s\S]*?)\*\/\s*readonly\s+\w+/g)]
  const capabilities = comments.flatMap((match) => {
    const lines = match[1].split("\n").map((line) => line.replace(/^\s*\*\s?/, "").trim())
    const tags = new Map(
      lines.flatMap((line) => {
        const tag = line.match(/^@(capability|invoker|input|output|example|adr)\s+(.+)$/)
        return tag ? [[tag[1], tag[2]]] : []
      }),
    )
    if (!tags.has("capability")) return []
    const required = ["capability", "invoker", "input", "output", "example", "adr"] as const
    const missing = required.filter((tag) => !tags.has(tag))
    if (missing.length > 0) {
      throw new Error(`${filename}: ${tags.get("capability")} is missing @${missing.join(", @")}`)
    }
    return [
      {
        name: tags.get("capability")!,
        description: lines.filter((line) => line !== "" && !line.startsWith("@")).join(" "),
        invoker: tags.get("invoker")!,
        input: tags.get("input")!,
        output: tags.get("output")!,
        example: tags.get("example")!,
        adr: tags.get("adr")!,
      },
    ]
  })
  const duplicates = capabilities.filter(
    (capability, index) => capabilities.findIndex((item) => item.name === capability.name) !== index,
  )
  if (duplicates.length > 0) throw new Error(`${filename}: duplicate capability ${duplicates[0].name}`)
  return capabilities
}

function renderCapabilityDocument(source: (typeof sources)[number], capabilities: readonly Capability[]): string {
  if (capabilities.length === 0) throw new Error(`${source.file}: no @capability TSDoc tags found`)
  const adrs = [...new Set(capabilities.flatMap((capability) => capability.adr.split(/[,\s]+/)))]
  const namespace =
    "namespace" in source
      ? source.namespace
      : adrs.length === 1
        ? capabilities[0].name.split(".").slice(0, -1).join(".")
        : capabilities.every((capability) => capability.name.startsWith("experimental.positronic.mcp."))
          ? "experimental.positronic.mcp"
          : "experimental.positronic"
  return (
    [
      "<!-- Generated by `bun scripts/generate-capabilities-docs.ts`; do not edit directly. -->",
      `# ${source.title}`,
      "",
      `Owner: \`${source.owner}\``,
      `Registry namespace: \`${namespace}.*\``,
      adrs.length === 1
        ? `ADR: ${adrs[0]}`
        : `ADRs: ${adrs.join(", ")}`,
      `Source: \`${source.file}\``,
      `Runtime status: ${"runtimeStatus" in source ? source.runtimeStatus : "Effect service contract. Operator actions are surfaced through the Positronic CLI where implemented."}`,
      "",
      ...capabilities.flatMap((capability) => [
        `## \`${capability.name}\``,
        "",
        capability.description,
        "",
        `- **Invoker:** ${capability.invoker
          .split(", ")
          .map((value) => `\`${value}\``)
          .join(", ")}`,
        `- **Input schema:** \`${capability.input}\``,
        `- **Output schema:** \`${capability.output}\``,
        ...(adrs.length > 1
          ? [
              `- **ADR:** ${capability.adr
                .split(/[,\s]+/)
                .map((adr) => adr)
                .join(", ")}`,
            ]
          : []),
        "",
        "```ts",
        capability.example,
        "```",
        "",
      ]),
    ].join("\n") + ("appendix" in source ? source.appendix : "")
  )
}

function renderIndex(documents: readonly { path: string; capabilities: readonly Capability[] }[]): string {
  return [
    "<!-- Generated by `bun scripts/generate-capabilities-docs.ts`; do not edit directly. -->",
    "# Capability documentation",
    "",
    "Documentation of the capability contracts declared by `alternative-positronic`.",
    "",
    "Namespace files are generated from the `@capability`, `@invoker`, `@input`, `@output`, `@example` and `@adr` TSDoc tags on Effect interfaces. ADR identifiers are included for readers with access to the development records. The tags document service contracts; they do not themselves register tools, V2 permissions or HTTP routes.",
    "",
    "These contracts describe the checkout, not the state of an installed server. Check the running release, configuration and permissions before relying on an interface. See the [architecture overview](../../concepts/architecture.md) and [operator guides](../../README.md#operar-e-recuperar).",
    "",
    "## Capabilities",
    "",
    "| Capability | Invoker | Document |",
    "|---|---|---|",
    ...documents.flatMap((document) => document.capabilities.map((capability) => {
      const slug = document.path.split("/").at(-1)
      return `| \`${capability.name}\` | ${capability.invoker} | [${slug}](./${slug}) |`
    })),
    "",
    "<a id=\"regeneração\"></a>",
    "## Regeneration",
    "",
    "```bash",
    "bun run docs:capabilities",
    "bun run docs:capabilities:check",
    "```",
    "",
    "<a id=\"manutenção\"></a>",
    "## Maintenance",
    "",
    "Files marked with a generated header are derived from source and should not be edited directly. The [heartbeat overview](heartbeat-overview.md) and [skills guide](skills.md) are maintained separately.",
    "",
    "- Generated contracts use TSDoc tags from the source files named in each document. Some pages include additional guidance from the generator.",
    "- `bun run docs:capabilities:check` is the CI guard: it compares generated and versioned content and fails on drift. Never silence it with `// allow-docs-drift`; drift indicates that regeneration or a missing tag needs attention.",
    "- When a capability contract changes, update its source annotations and regenerate the affected documentation.",
    "- The two skill contract pages are generated separately with `bun run docs:capabilities:skills`; the main check does not validate them.",
    "",
    "",
  ].join("\n")
}

function adrSlug(adr: string): string {
  return (
    {
      "0007": "projects-registry",
      "0008": "journal",
      "0009": "goals",
      "0010": "schedules",
      "0011": "policy-hierarchy",
      "0004": "mcp-docker-direct",
      "0004-bis": "mcp-docker-catalog",
      "0004-ter": "mcp-local-broker",
      "0013": "skill-workshop",
      "0014": "memory-graphify",
      "0015": "dream-system",
      "0017": "global-agent-runtime",
      "0019": "heartbeat",
      "0020": "schedule-run-authorization",
      "0021": "memory-dream-runtime",
      "0022": "global-memory-evidence",
      "0023": "journal-okf-foundation",
      "0024": "journal-memory-source",
      "0025": "dream-journal-dispatch",
      "0026": "journal-maintenance-policy",
      "0027": "journal-cadence-disk",
      "0052": "pblabs-mcp-index-as-metadata-source",
      "0053": "trusted-vps-mcp-policy",
      "0054": "oci-mcp-executor",
      "0055": "trusted-host-docker-access",
    }[adr] ??
    (() => {
      throw new Error(`Unknown ADR ${adr}`)
    })()
  )
}
