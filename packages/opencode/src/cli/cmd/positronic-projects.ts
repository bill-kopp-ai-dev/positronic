import type { Argv } from "yargs"
import { Effect, Schema } from "effect"
import * as prompts from "@clack/prompts"
import { cmd } from "./cmd"
import { effectCmd, CliError } from "../effect-cmd"
import { Projects } from "@positronic/projects"
import { UI } from "../ui"

export const PositronicProjectsCommand = cmd({
  command: "projects",
  describe:
    "manage alternative-positronic projects (alternative to /project-open, /projects-list, /project-close, /project-create, /projects-clone)",
  builder: (yargs: Argv) =>
    yargs
      .command(PositronicProjectsListCommand)
      .command(PositronicProjectsOrphansCommand)
      .command(PositronicProjectsInfoCommand)
      .command(PositronicProjectsOpenCommand)
      .command(PositronicProjectsCloseCommand)
      .command(PositronicProjectsDeleteCommand)
      .command(PositronicProjectsCreateCommand)
      .command(PositronicProjectsCloneCommand)
      .command(PositronicProjectsCloneAnalyzeCommand)
      .command(PositronicProjectsUpdateInstructionsCommand)
      .command(PositronicProjectsUpdatePolicyCommand)
      .command(PositronicProjectsReadMetadataCommand)
      .command(PositronicProjectsUpdateMetadataCommand)
      .command(PositronicProjectsGitInitCommand)
      .demandCommand(),
  async handler() {},
})

const formatTable = (
  rows: ReadonlyArray<{
    name: string
    displayName: string
    trust: string
    open: boolean
    git: boolean
    createdAt: number
  }>,
): string => {
  const nameWidth = Math.max(8, ...rows.map((r) => r.name.length))
  const titleWidth = Math.max(12, ...rows.map((r) => r.displayName.length))
  const lines: string[] = []
  const header = `${"NAME".padEnd(nameWidth)}  ${"DISPLAY".padEnd(titleWidth)}  TRUST   OPEN  GIT  CREATED`
  lines.push(header)
  lines.push("─".repeat(header.length))
  for (const row of rows) {
    const created = new Date(row.createdAt).toISOString().slice(0, 10)
    const open = row.open ? "yes" : "no"
    lines.push(
      `${row.name.padEnd(nameWidth)}  ${row.displayName.padEnd(titleWidth)}  ${row.trust.padEnd(6)}  ${open.padEnd(4)}  ${
        row.git ? "yes" : "no"
      }   ${created}`,
    )
  }
  return lines.join("\n")
}

const asCliError = (cause: unknown): CliError =>
  new CliError({
    message:
      cause instanceof Error
        ? cause.message
        : cause && typeof cause === "object" && "message" in cause && typeof cause.message === "string"
          ? cause.message
          : String(cause),
  })

const withCliError = <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, CliError, R> =>
  effect.pipe(Effect.mapError(asCliError))

export const PositronicProjectsListCommand = effectCmd({
  command: "list",
  describe: "list discovered projects",
  instance: false,
  builder: (yargs) =>
    yargs.option("format", {
      describe: "output format",
      type: "string",
      choices: ["table", "json"],
      default: "table",
    }),
  handler: Effect.fn("Cli.positronic.projects.list")(function* (args) {
    const items = yield* withCliError(
      Effect.gen(function* () {
        const svc = yield* Projects.Service
        yield* svc.restore()
        return yield* svc.list()
      }),
    )
    const summaries = items.flatMap((item) => (item.summary ? [item.summary] : []))

    if (args.format === "json") {
      console.log(JSON.stringify(items, null, 2))
      return
    }

    if (items.length === 0) {
      UI.println("no projects found under $POSITRONIC_PROJECTS/Projects")
      return
    }

    if (summaries.length > 0) {
      console.log(formatTable(summaries))
    } else {
      UI.println("no valid project capsules found under $POSITRONIC_PROJECTS/Projects")
    }

    const broken = items.filter((item) => item.issue)
    if (broken.length > 0) {
      UI.println("")
      UI.println(UI.Style.TEXT_WARNING_BOLD + `${broken.length} project(s) failed to load:` + UI.Style.TEXT_NORMAL)
      for (const item of broken) {
        console.log(`  ${item.projectRoot}: ${item.issue}`)
      }
    }
  }),
})

export const PositronicProjectsOrphansCommand = effectCmd({
  command: "orphans",
  describe: "list project directories with unreadable or missing capsules",
  instance: false,
  handler: Effect.fn("Cli.positronic.projects.orphans")(function* () {
    const items = yield* withCliError(
      Effect.gen(function* () {
        const svc = yield* Projects.Service
        yield* svc.restore()
        return yield* svc.orphans()
      }),
    )
    console.log(JSON.stringify(items, null, 2))
  }),
})

export const PositronicProjectsInfoCommand = effectCmd({
  command: "info <name>",
  describe: "show project details",
  instance: false,
  builder: (yargs) =>
    yargs.positional("name", { type: "string", demandOption: true }).option("format", {
      type: "string",
      choices: ["table", "json"],
      default: "table",
    }),
  handler: Effect.fn("Cli.positronic.projects.info")(function* (args) {
    const summary = yield* withCliError(
      Effect.gen(function* () {
        const svc = yield* Projects.Service
        yield* svc.restore()
        return yield* svc.info(args.name)
      }),
    )
    if (args.format === "json") {
      console.log(JSON.stringify(summary, null, 2))
      return
    }
    console.log(
      [
        `Name:         ${summary.name}`,
        `Display:      ${summary.displayName}`,
        `Trust:        ${summary.trust}`,
        `Open:         ${summary.open ? "yes" : "no"}`,
        `Git:          ${summary.git ? "yes" : "no"}`,
        `Project root: ${summary.projectRoot}`,
        `Project key:  ${summary.projectKey}`,
        `Created:      ${new Date(summary.createdAt).toISOString()}`,
      ].join("\n"),
    )
  }),
})

export const PositronicProjectsOpenCommand = effectCmd({
  command: "open <name>",
  describe: "mark project as active in this session",
  instance: false,
  builder: (yargs) => yargs.positional("name", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.positronic.projects.open")(function* (args) {
    const summary = yield* withCliError(
      Effect.gen(function* () {
        const svc = yield* Projects.Service
        return yield* svc.open(args.name)
      }),
    )
    UI.println(UI.Style.TEXT_SUCCESS_BOLD + `opened ${summary.name}` + UI.Style.TEXT_NORMAL)
  }),
})

export const PositronicProjectsCloseCommand = effectCmd({
  command: "close [name]",
  describe: "deactivate a named project or the current active project",
  instance: false,
  builder: (yargs) => yargs.positional("name", { type: "string" }),
  handler: Effect.fn("Cli.positronic.projects.close")(function* (args) {
    const result = yield* withCliError(
      Effect.gen(function* () {
        const svc = yield* Projects.Service
        yield* svc.restore()
        if (typeof args.name === "string") {
          const project = yield* svc.info(args.name)
          return { name: project.name, removed: yield* svc.close(project.projectRoot) }
        }
        const [project] = yield* svc.opened()
        if (!project) return { removed: false }
        return { name: project.name, removed: yield* svc.close(project.projectRoot) }
      }),
    )
    if (!result.removed) {
      UI.println("project was not open")
      return
    }
    UI.println(UI.Style.TEXT_SUCCESS_BOLD + `closed ${result.name}` + UI.Style.TEXT_NORMAL)
  }),
})

export const PositronicProjectsDeleteCommand = effectCmd({
  command: "delete <name>",
  describe: "permanently delete a project directory and all of its contents (cannot be undone)",
  instance: false,
  builder: (yargs) =>
    yargs.positional("name", { type: "string", demandOption: true }).option("yes", {
      type: "boolean",
      default: false,
      describe: "skip the interactive type-the-name prompt",
    }),
  handler: Effect.fn("Cli.positronic.projects.delete")(function* (args) {
    const summary = yield* withCliError(
      Effect.gen(function* () {
        const svc = yield* Projects.Service
        yield* svc.restore()
        return yield* svc.info(args.name)
      }),
    )
    if (!args.yes) {
      const typed = yield* Effect.promise(() =>
        prompts.text({
          message: `Type the full project name to confirm deletion of "${summary.name}":`,
          placeholder: summary.name,
          validate: (v) => (v === summary.name ? undefined : `must equal "${summary.name}" exactly`),
        }),
      )
      if (prompts.isCancel(typed)) {
        UI.println("Cancelled")
        return
      }
      if (typed !== summary.name) {
        UI.println("Cancelled: typed name does not match")
        return
      }
    }
    const result = yield* withCliError(
      Effect.gen(function* () {
        const svc = yield* Projects.Service
        return yield* svc.delete(summary.projectRoot)
      }),
    )
    UI.println(UI.Style.TEXT_SUCCESS_BOLD + `deleted ${summary.name}` + UI.Style.TEXT_NORMAL)
    console.log(`  ${result.path}`)
  }),
})

export const PositronicProjectsCreateCommand = effectCmd({
  command: "create [name]",
  describe: "create a new project capsule under $POSITRONIC_PROJECTS/Projects",
  instance: false,
  builder: (yargs) =>
    yargs
      .positional("name", {
        type: "string",
        describe:
          "directory name under $POSITRONIC_PROJECTS/Projects (defaults to the project-bootstrap skill's first question)",
      })
      .option("display-name", { type: "string", describe: "human-readable name (defaults to <name>)" })
      .option("dockerfile", { type: "string", describe: "project-relative Dockerfile override" })
      .option("build-context", { type: "string", describe: "project-relative Docker build context override" })
      .option("build-platform", { type: "string", choices: ["linux/amd64", "linux/arm64"] as const })
      .option("managed-server-id", { type: "string", describe: "technical MCP association hint; host ownership is still verified" })
      .option("format", { type: "string", choices: ["table", "json"], default: "table" })
      .option("trust", {
        type: "string",
        choices: ["full", "minimal", "default"],
        default: "full",
        describe: "permission trust level for the new project",
      })
      .option("skip-bootstrap", {
        type: "boolean",
        default: false,
        describe: "skip the interactive Fase B that would otherwise be offered by the agent",
      })
      .option("bootstrap-only", {
        type: "boolean",
        default: false,
        describe: "skip the deterministic Fase A and only instruct the operator to hand off to the agent",
      })
      // Git-init flags. yargs treats `--no-X` as the negation of `--X`,
      // which is why we use `--skip-git` instead of `--no-git`. The git
      // init step is fail-open in `RegistryImpl.create`: if `git` is
      // missing or any step fails, the project is still created and
      // `summary.git` reports `false`.
      .option("skip-git", {
        type: "boolean",
        default: false,
        describe: "skip the git init step (no .git/ is created inside the project)",
      })
      .option("git-commit", {
        type: "boolean",
        default: false,
        describe: "after git init, create an initial commit on the new repo",
      })
      .option("git-author-name", {
        type: "string",
        describe: "override the author name used for git init + initial commit (default: Positronic)",
      })
      .option("git-author-email", {
        type: "string",
        describe: "override the author email used for git init + initial commit (default: positronic@local)",
      })
      .option("git-branch", {
        type: "string",
        default: "main",
        describe: "initial branch for the new git repository (default: main)",
      })
      .check((argv) => {
        // Caveats discovered while wiring this command:
        //   1. yargs treats `--no-X` as the negation of `--X` even when no
        //      `--X` option is registered, which silently swallows flags like
        //      `--no-bootstrap` and breaks the operator-facing CLI. We renamed
        //      the flag to `--skip-bootstrap` to avoid the magic. See
        //      `POSITRONIC_CAPABILITY_PROJECTS_INTERACTIVE_PLAN.md` item 6.
        //   2. yargs `.check()` runs *before* the positional `<name>` is
        //      resolved to `argv.name` inside a nested command — but the
        //      resolution still happens (we observed `argv.name === "smoketest1"`
        //      while `argv._ === ["projects","create"]`), so we can read it
        //      directly. The `argv._` filter below is defensive for builds
        //      where the resolution order differs.
        //   3. We do not use yargs `conflicts`: it fires the mutex error even
        //      when both flags are at their `false` default, which would
        //      make `projects create` (bare command) abort with the wrong
        //      diagnostic.
        const raw = argv._.filter(
          (entry): entry is string => typeof entry === "string" && entry !== "projects" && entry !== "create",
        )
        const positionalFromRaw = raw[0]
        if (positionalFromRaw !== undefined && (typeof argv.name !== "string" || argv.name.length === 0)) {
          argv.name = positionalFromRaw
        }

        if (argv["skip-bootstrap"] && argv["bootstrap-only"]) {
          throw new Error("--skip-bootstrap and --bootstrap-only are mutually exclusive")
        }
        if (argv["bootstrap-only"] && typeof argv.name === "string" && argv.name.length > 0) {
          throw new Error("--bootstrap-only is incompatible with a positional <name> (the agent will ask for it)")
        }
        if (!argv["bootstrap-only"] && (typeof argv.name !== "string" || argv.name.length === 0)) {
          throw new Error(
            "missing <name>: either pass a project name as the positional argument, or use --bootstrap-only to enter the project-bootstrap skill without creating the capsule",
          )
        }
        if (argv["skip-git"] && argv["git-commit"]) {
          throw new Error("--skip-git and --git-commit are mutually exclusive")
        }
        if (typeof argv["git-author-name"] === "string" && argv["git-author-name"].length === 0) {
          throw new Error("--git-author-name cannot be empty")
        }
        if (typeof argv["git-author-email"] === "string" && argv["git-author-email"].length === 0) {
          throw new Error("--git-author-email cannot be empty")
        }
        return true
      }),
  handler: Effect.fn("Cli.positronic.projects.create")(function* (args) {
    if (args["bootstrap-only"]) {
      UI.println(
        "bootstrap-only mode: the agent will offer the project-bootstrap skill on the next turn and ask for the project name first.",
      )
      UI.println(
        "Run `/project-create` (no arguments) in the agent to start the skill, or `/project-create <name>` to skip the name question.",
      )
      return
    }
    // The yargs `.check()` above guarantees `args.name` is a non-empty string here.
    const name = args.name as string
    const operations = args.dockerfile || args.buildContext || args.buildPlatform || args.managedServerId
      ? {
          schemaVersion: 1 as const,
          ...(args.dockerfile || args.buildContext || args.buildPlatform
            ? {
                image: {
                  ...(args.dockerfile ? { dockerfile: args.dockerfile } : {}),
                  ...(args.buildContext ? { context: args.buildContext } : {}),
                  ...(args.buildPlatform ? { platform: args.buildPlatform as "linux/amd64" | "linux/arm64" } : {}),
                },
              }
            : {}),
          ...(args.managedServerId ? { managedServerId: args.managedServerId } : {}),
        }
      : undefined
    const summary = yield* withCliError(
      Effect.gen(function* () {
        const svc = yield* Projects.Service
        return yield* svc.create({
          name,
          ...(args.displayName !== undefined ? { displayName: args.displayName } : {}),
          ...(operations ? { operations } : {}),
          trust: args.trust,
          git: {
            enabled: !args["skip-git"],
            ...(args["git-commit"] ? { commitInitial: true } : {}),
            ...(typeof args["git-author-name"] === "string" ? { authorName: args["git-author-name"] } : {}),
            ...(typeof args["git-author-email"] === "string" ? { authorEmail: args["git-author-email"] } : {}),
            ...(typeof args["git-branch"] === "string" ? { branch: args["git-branch"] } : {}),
          },
        })
      }),
    )
    if (args.format === "json") {
      console.log(JSON.stringify(summary))
      return
    }
    UI.println(UI.Style.TEXT_SUCCESS_BOLD + `created project ${summary.name}` + UI.Style.TEXT_NORMAL)
    console.log(`  ${summary.projectRoot}`)
    console.log(`  git: ${summary.git ? "initialized" : "not initialized"}`)
    if (!args["skip-bootstrap"]) {
      UI.println("")
      UI.println(
        "Next: in the agent, run `/project-open " +
          summary.name +
          "` to switch into the project — the agent will offer to bootstrap it via the project-bootstrap skill.",
      )
    }
  }),
})

export const PositronicProjectsCloneCommand = effectCmd({
  command: "clone <url>",
  describe: "clone a remote git repository into a new Positronic project capsule",
  instance: false,
  builder: (yargs) =>
    yargs
      .positional("url", {
        type: "string",
        demandOption: true,
        describe:
          "git-cloneable URL (HTTPS, SSH, git://, ssh://) — the directory name is derived from the URL's last path segment, or override with --name",
      })
      .option("name", {
        type: "string",
        describe: "override the URL-derived directory name (must match ^[a-z0-9][a-z0-9-]{0,62}$)",
      })
      .option("display-name", {
        type: "string",
        describe: "human-readable name (defaults to the URL-derived slug)",
      })
      .option("dockerfile", { type: "string", describe: "project-relative Dockerfile override" })
      .option("build-context", { type: "string", describe: "project-relative Docker build context override" })
      .option("build-platform", { type: "string", choices: ["linux/amd64", "linux/arm64"] as const })
      .option("managed-server-id", { type: "string", describe: "technical MCP association hint; host ownership is still verified" })
      .option("format", { type: "string", choices: ["table", "json"], default: "table" })
      .option("trust", {
        type: "string",
        choices: ["full", "minimal", "default"],
        default: "full",
        describe: "permission trust level for the new project",
      })
      .option("skip-bootstrap", {
        type: "boolean",
        default: false,
        describe: "skip the interactive Fase B that would otherwise be offered by the agent",
      })
      // Git step on top of the cloned tree: clone always creates
      // .git/ via the `git clone` subprocess. These flags only
      // affect the optional `chore(positronic): bootstrap project
      // <name>` commit and the baseline .gitignore write. The yargs
      // caveat about `--no-X` is the same as in `projects create` —
      // we use `--skip-git` to opt out cleanly.
      .option("skip-git", {
        type: "boolean",
        default: false,
        describe:
          "skip both the bootstrap commit and the baseline .gitignore write — the cloned repo's .git/ is always preserved",
      })
      .option("git-commit", {
        type: "boolean",
        default: false,
        describe:
          "after the clone, create a 'chore(positronic): bootstrap project <name>' commit on top of upstream HEAD",
      })
      .option("git-author-name", {
        type: "string",
        describe: "override the author name used for the bootstrap commit (default: Positronic)",
      })
      .option("git-author-email", {
        type: "string",
        describe: "override the author email used for the bootstrap commit (default: positronic@local)",
      })
      .option("git-branch", {
        type: "string",
        describe: "check out this branch after the clone (must exist upstream; default: the upstream HEAD branch)",
      })
      .option("recurse-submodules", {
        type: "boolean",
        default: false,
        describe: "pass --recurse-submodules to `git clone` (default: false)",
      })
      .option("skip-analyze", {
        type: "boolean",
        default: false,
        describe: "skip the post-clone introspection (CloneAnalysis) — useful for tests",
      })
      .option("overwrite-empty", {
        type: "boolean",
        default: false,
        describe: "allow cloning into an existing empty directory (the directory is removed if cloning fails)",
      })
      .option("bootstrap-only", {
        type: "boolean",
        default: false,
        describe: "not supported for clone; use /projects-clone without a URL for the interactive flow",
      })
      .check((argv) => {
        // Same yargs caveat as `projects create`:
        //   1. `--no-X` is the negation of `--X` — use `--skip-X`.
        //   2. `.check()` runs before positional resolution in some
        //      builds; fall back to `argv._` for the URL.
        //   3. We don't use `conflicts` because it would fire on
        //      default-false flags and abort the bare command.
        const raw = argv._.filter(
          (entry): entry is string => typeof entry === "string" && entry !== "projects" && entry !== "clone",
        )
        const positionalFromRaw = raw[0]
        if (positionalFromRaw !== undefined && (typeof argv.url !== "string" || argv.url.length === 0)) {
          argv.url = positionalFromRaw
        }

        if (typeof argv.url !== "string" || argv.url.length === 0) {
          throw new Error(
            "missing <url>: pass a git-cloneable URL (HTTPS, SSH, git://, ssh://). For the interactive no-URL flow, run `/projects-clone` in the agent instead.",
          )
        }
        if (argv["bootstrap-only"]) {
          throw new Error(
            "--bootstrap-only is not supported by projects clone; the slash command handles the no-URL case interactively",
          )
        }
        if (typeof argv.name === "string" && !/^[a-z0-9][a-z0-9-]{0,62}$/.test(argv.name)) {
          throw new Error("--name must match ^[a-z0-9][a-z0-9-]{0,62}$")
        }
        if (argv["skip-git"] && argv["git-commit"]) {
          throw new Error("--skip-git and --git-commit are mutually exclusive")
        }
        if (typeof argv["git-author-name"] === "string" && argv["git-author-name"].length === 0) {
          throw new Error("--git-author-name cannot be empty")
        }
        if (typeof argv["git-author-email"] === "string" && argv["git-author-email"].length === 0) {
          throw new Error("--git-author-email cannot be empty")
        }
        if (typeof argv["git-branch"] === "string" && argv["git-branch"].length === 0) {
          throw new Error("--git-branch cannot be empty")
        }
        return true
      }),
  handler: Effect.fn("Cli.positronic.projects.clone")(function* (args) {
    const operations = args.dockerfile || args.buildContext || args.buildPlatform || args.managedServerId
      ? {
          schemaVersion: 1 as const,
          ...(args.dockerfile || args.buildContext || args.buildPlatform
            ? {
                image: {
                  ...(args.dockerfile ? { dockerfile: args.dockerfile } : {}),
                  ...(args.buildContext ? { context: args.buildContext } : {}),
                  ...(args.buildPlatform ? { platform: args.buildPlatform as "linux/amd64" | "linux/arm64" } : {}),
                },
              }
            : {}),
          ...(args.managedServerId ? { managedServerId: args.managedServerId } : {}),
        }
      : undefined
    const result = yield* withCliError(
      Effect.gen(function* () {
        const svc = yield* Projects.Service
        const summary = yield* svc.clone({
          url: args.url,
          ...(typeof args.name === "string" && args.name.length > 0 ? { name: args.name } : {}),
          ...(args["display-name"] !== undefined ? { displayName: args["display-name"] } : {}),
          ...(operations ? { operations } : {}),
          trust: args.trust,
          git: {
            enabled: !args["skip-git"],
            ...(args["git-commit"] ? { commitInitial: true } : {}),
            ...(typeof args["git-author-name"] === "string" ? { authorName: args["git-author-name"] } : {}),
            ...(typeof args["git-author-email"] === "string" ? { authorEmail: args["git-author-email"] } : {}),
            ...(typeof args["git-branch"] === "string" && args["git-branch"].length > 0
              ? { branch: args["git-branch"] }
              : {}),
            ...(args["recurse-submodules"] ? { recurseSubmodules: true } : {}),
          },
          analyze: !args["skip-analyze"],
          skipBootstrap: args["skip-bootstrap"],
          overwriteEmpty: args["overwrite-empty"],
        })
        if (args["skip-analyze"]) return { summary }
        const analysis = yield* svc.analyzeClone({ projectRoot: summary.projectRoot })
        return { summary, analysis }
      }),
    )
    if (args.format === "json") {
      console.log(JSON.stringify(result))
      return
    }
    UI.println(UI.Style.TEXT_SUCCESS_BOLD + `cloned project ${result.summary.name}` + UI.Style.TEXT_NORMAL)
    console.log(`  ${result.summary.projectRoot}`)
    console.log(`  git: ${result.summary.git ? "initialized" : "not initialized"}`)
    if (result.analysis) {
      console.log(`  default branch: ${result.analysis.defaultBranch}`)
      console.log(`  head: ${result.analysis.headCommit.slice(0, 12)}`)
      if (result.analysis.inferredStack.length > 0) {
        console.log(`  inferred stack: ${result.analysis.inferredStack.join(", ")}`)
      }
      if (result.analysis.inferredVerify.length > 0) {
        console.log(`  inferred verify: ${result.analysis.inferredVerify.join(", ")}`)
      }
    }
    if (!args["skip-bootstrap"]) {
      UI.println("")
      UI.println(
        "Next: in the agent, run `/project-open " +
          result.summary.name +
          "` to switch into the project — the agent will offer to bootstrap it via the project-bootstrap skill.",
      )
    }
  }),
})

export const PositronicProjectsCloneAnalyzeCommand = effectCmd({
  command: "clone-analyze <name>",
  describe: "inspect a cloned project without a server",
  instance: false,
  builder: (yargs) =>
    yargs.positional("name", { type: "string", demandOption: true }).option("format", {
      type: "string",
      choices: ["json"],
      default: "json",
    }),
  handler: Effect.fn("Cli.positronic.projects.cloneAnalyze")(function* (args) {
    const analysis = yield* withCliError(
      Effect.gen(function* () {
        const svc = yield* Projects.Service
        const summary = yield* svc.info(args.name)
        return yield* svc.analyzeClone({ projectRoot: summary.projectRoot })
      }),
    )
    console.log(JSON.stringify(analysis))
  }),
})

export const PositronicProjectsUpdateInstructionsCommand = effectCmd({
  command: "update-instructions <name>",
  describe: "atomically update a project's PROJECT.md",
  instance: false,
  builder: (yargs) =>
    yargs.positional("name", { type: "string", demandOption: true }).option("file", {
      type: "string",
      demandOption: true,
      describe: "UTF-8 file containing the confirmed brief",
    }),
  handler: Effect.fn("Cli.positronic.projects.updateInstructions")(function* (args) {
    const content = yield* withCliError(
      Effect.tryPromise({
        try: () => Bun.file(args.file).text(),
        catch: asCliError,
      }),
    )
    yield* withCliError(
      Effect.gen(function* () {
        const svc = yield* Projects.Service
        yield* svc.updateInstructions(args.name, content)
      }),
    )
    console.log(`updated instructions for ${args.name}`)
  }),
})

export const PositronicProjectsUpdatePolicyCommand = effectCmd({
  command: "update-policy <name>",
  describe: "validate and atomically update a project's policy.json",
  instance: false,
  builder: (yargs) =>
    yargs.positional("name", { type: "string", demandOption: true }).option("file", {
      type: "string",
      demandOption: true,
      describe: "JSON file containing ProjectPolicy",
    }),
  handler: Effect.fn("Cli.positronic.projects.updatePolicy")(function* (args) {
    const content = yield* withCliError(
      Effect.tryPromise({
        try: () => Bun.file(args.file).text(),
        catch: asCliError,
      }),
    )
    const policy = yield* withCliError(
      Schema.decodeUnknownEffect(Schema.fromJsonString(Projects.ProjectPolicy))(content),
    )
    yield* withCliError(
      Effect.gen(function* () {
        const svc = yield* Projects.Service
        yield* svc.updatePolicy(args.name, policy)
      }),
    )
    console.log(`updated policy for ${args.name}`)
  }),
})

export const PositronicProjectsReadMetadataCommand = effectCmd({
  command: "read-metadata <name>",
  describe: "read project metadata and its CAS mtime as JSON",
  instance: false,
  builder: (yargs) => yargs.positional("name", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.positronic.projects.readMetadata")(function* (args) {
    const svc = yield* Projects.Service
    console.log(JSON.stringify(yield* withCliError(svc.readFile(args.name, ".positronic/project.json"))))
  }),
})

export const PositronicProjectsUpdateMetadataCommand = effectCmd({
  command: "update-metadata <name>",
  describe: "update displayName/description while preserving other metadata (CAS)",
  instance: false,
  builder: (yargs) =>
    yargs
      .positional("name", { type: "string", demandOption: true })
      .option("file", { type: "string", demandOption: true, describe: "JSON metadata patch; null removes description" })
      .option("expected-mtime", { type: "number", demandOption: true }),
  handler: Effect.fn("Cli.positronic.projects.updateMetadata")(function* (args) {
    const content = yield* withCliError(
      Effect.tryPromise({
        try: () => Bun.file(args.file).text(),
        catch: asCliError,
      }),
    )
    const metadata = yield* withCliError(
      Schema.decodeUnknownEffect(Schema.fromJsonString(Projects.ProjectMetadata))(content),
    )
    const svc = yield* Projects.Service
    console.log(
      JSON.stringify(
        yield* withCliError(
          svc.updateMetadata(args.name, {
            metadata,
            expectedMtime: args.expectedMtime,
          }),
        ),
      ),
    )
  }),
})

export const PositronicProjectsGitInitCommand = effectCmd({
  command: "git-init <name>",
  describe: "initialize Git in a project if it is not already initialized",
  instance: false,
  builder: (yargs) =>
    yargs
      .positional("name", { type: "string", demandOption: true })
      .option("git-commit", { type: "boolean", default: false })
      .option("git-author-name", { type: "string" })
      .option("git-author-email", { type: "string" })
      .option("git-branch", { type: "string" })
      .option("gitignore-file", { type: "string" }),
  handler: Effect.fn("Cli.positronic.projects.gitInit")(function* (args) {
    const gitignore = args.gitignoreFile
      ? yield* withCliError(
          Effect.tryPromise({
            try: () => Bun.file(args.gitignoreFile).text(),
            catch: asCliError,
          }),
        )
      : undefined
    const result = yield* withCliError(
      Effect.gen(function* () {
        const svc = yield* Projects.Service
        return yield* svc.initGit(args.name, {
          ...(args.gitCommit ? { commitInitial: true } : {}),
          ...(args.gitAuthorName ? { authorName: args.gitAuthorName } : {}),
          ...(args.gitAuthorEmail ? { authorEmail: args.gitAuthorEmail } : {}),
          ...(args.gitBranch ? { branch: args.gitBranch } : {}),
          ...(gitignore !== undefined ? { gitignore } : {}),
        })
      }),
    )
    console.log(JSON.stringify(result))
  }),
})
