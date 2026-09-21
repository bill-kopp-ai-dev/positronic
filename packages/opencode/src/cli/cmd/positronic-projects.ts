import type { Argv } from "yargs"
import { Effect } from "effect"
import { cmd } from "./cmd"
import { effectCmd, CliError } from "../effect-cmd"
import { Projects } from "@positronic/projects"
import { UI } from "../ui"

export const PositronicProjectsCommand = cmd({
  command: "projects",
  describe: "manage alternative-positronic projects (alternative to /projects)",
  builder: (yargs: Argv) =>
    yargs
      .command(PositronicProjectsListCommand)
      .command(PositronicProjectsInfoCommand)
      .command(PositronicProjectsOpenCommand)
      .command(PositronicProjectsCloseCommand)
      .command(PositronicProjectsCreateCommand)
      .demandCommand(),
  async handler() {},
})

const formatTable = (
  rows: ReadonlyArray<{
    name: string
    displayName: string
    trust: string
    open: boolean
    createdAt: number
  }>,
): string => {
  const nameWidth = Math.max(8, ...rows.map((r) => r.name.length))
  const titleWidth = Math.max(12, ...rows.map((r) => r.displayName.length))
  const lines: string[] = []
  const header = `${"NAME".padEnd(nameWidth)}  ${"DISPLAY".padEnd(titleWidth)}  TRUST   OPEN  CREATED`
  lines.push(header)
  lines.push("─".repeat(header.length))
  for (const row of rows) {
    const created = new Date(row.createdAt).toISOString().slice(0, 10)
    const open = row.open ? "yes" : "no"
    lines.push(
      `${row.name.padEnd(nameWidth)}  ${row.displayName.padEnd(titleWidth)}  ${row.trust.padEnd(6)}  ${open.padEnd(4)}  ${created}`,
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

    if (summaries.length === 0) {
      UI.println("no projects found under $POSITRONIC_PROJECTS/Projects")
      return
    }

    if (args.format === "json") {
      console.log(JSON.stringify(items, null, 2))
      return
    }

    console.log(formatTable(summaries))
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
  command: "close <name>",
  describe: "deactivate project",
  instance: false,
  builder: (yargs) => yargs.positional("name", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.positronic.projects.close")(function* (args) {
    const removed = yield* withCliError(
      Effect.gen(function* () {
        const svc = yield* Projects.Service
        yield* svc.restore()
        return yield* svc.close(args.name)
      }),
    )
    if (!removed) {
      UI.println("project was not open")
      return
    }
    UI.println(UI.Style.TEXT_SUCCESS_BOLD + `closed ${args.name}` + UI.Style.TEXT_NORMAL)
  }),
})

export const PositronicProjectsCreateCommand = effectCmd({
  command: "create <name>",
  describe: "create a new project capsule under $POSITRONIC_PROJECTS/Projects",
  instance: false,
  builder: (yargs) =>
    yargs
      .positional("name", { type: "string", demandOption: true })
      .option("display-name", { type: "string", describe: "human-readable name (defaults to <name>)" })
      .option("trust", {
        type: "string",
        choices: ["full", "minimal", "default"],
        default: "full",
        describe: "permission trust level for the new project",
      })
      .option("no-bootstrap", {
        type: "boolean",
        default: false,
        describe: "skip the interactive Fase B that would otherwise be offered by the agent",
      })
      .option("bootstrap-only", {
        type: "boolean",
        default: false,
        conflicts: "no-bootstrap",
        describe: "skip the deterministic Fase A and only instruct the operator to hand off to the agent",
      })
      .check((argv) => {
        if (argv["no-bootstrap"] && argv["bootstrap-only"]) {
          throw new Error("--no-bootstrap and --bootstrap-only are mutually exclusive")
        }
        return true
      }),
  handler: Effect.fn("Cli.positronic.projects.create")(function* (args) {
    if (args["bootstrap-only"]) {
      UI.println("bootstrap-only mode: the agent will offer the project-bootstrap skill on the next turn.")
      UI.println("Run `/project <name>` in the agent (or type `/project-create` interactively) to start the skill.")
      return
    }
    const summary = yield* withCliError(
      Effect.gen(function* () {
        const svc = yield* Projects.Service
        return yield* svc.create({
          name: args.name,
          ...(args.displayName !== undefined ? { displayName: args.displayName } : {}),
          trust: args.trust,
        })
      }),
    )
    UI.println(UI.Style.TEXT_SUCCESS_BOLD + `created project ${summary.name}` + UI.Style.TEXT_NORMAL)
    console.log(`  ${summary.projectRoot}`)
    if (!args["no-bootstrap"]) {
      UI.println("")
      UI.println(
        "Next: in the agent, run `/project " +
          summary.name +
          "` to switch into the project — the agent will offer to bootstrap it via the project-bootstrap skill.",
      )
    }
  }),
})
