import type { Argv } from "yargs"
import { Effect } from "effect"
import { cmd } from "./cmd"
import { effectCmd, CliError } from "../effect-cmd"
import { Journal } from "@positronic/journal"
import { UI } from "../ui"
import { PositronicJournalNoteCommand } from "./positronic-journal-note"

export const PositronicJournalCommand = cmd({
  command: "journal",
  describe: "manage alternative-positronic journal entries (alternative to /journal)",
  builder: (yargs: Argv) =>
    yargs
      .command(PositronicJournalNoteCommand)
      .command(PositronicJournalReadCommand)
      .command(PositronicJournalListCommand)
      .command(PositronicJournalAppendCommand)
      .command(PositronicJournalHeaderCommand)
      .command(PositronicJournalMarkdownCommand)
      .demandCommand(),
  async handler() {},
})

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

const formatTimestamp = (timestamp: number): string => new Date(timestamp).toISOString()

const formatEntry = (entry: Journal.JournalEntry): string =>
  `### ${formatTimestamp(entry.timestamp)} | ${entry.author}\n${entry.body}${
    entry.references?.length ? `\nReferences: ${entry.references.join(", ")}` : ""
  }`

const parseSinceFilter = (since: string | undefined): number | undefined => {
  if (!since) return undefined
  const parsed = Date.parse(since)
  if (Number.isNaN(parsed)) {
    throw new CliError({ message: `invalid --since value: ${since}` })
  }
  return parsed
}

export const PositronicJournalReadCommand = effectCmd({
  command: "read <name>",
  describe: "read journal entries for a project",
  instance: false,
  builder: (yargs) =>
    yargs
      .positional("name", { type: "string", demandOption: true })
      .option("format", {
        describe: "output format",
        type: "string",
        choices: ["markdown", "json"],
        default: "markdown",
      })
      .option("topic", { describe: "substring match (case-insensitive) in body+references", type: "string" })
      .option("author", { describe: "exact author match", type: "string" })
      .option("since", { describe: "ISO timestamp lower bound", type: "string" })
      .option("until", { describe: "ISO timestamp upper bound", type: "string" }),
  handler: Effect.fn("Cli.positronic.journal.read")(function* (args) {
    const filter: Journal.JournalFilter = {
      ...(args.topic !== undefined ? { topic: args.topic } : {}),
      ...(args.author !== undefined ? { author: args.author } : {}),
      ...(parseSinceFilter(args.since as string | undefined) !== undefined
        ? { since: parseSinceFilter(args.since as string | undefined) }
        : {}),
      ...(parseSinceFilter(args.until as string | undefined) !== undefined
        ? { until: parseSinceFilter(args.until as string | undefined) }
        : {}),
    }
    const entries = yield* withCliError(
      Effect.gen(function* () {
        const svc = yield* Journal.Service
        return yield* svc.read(args.name, filter)
      }),
    )
    if (args.format === "json") {
      console.log(JSON.stringify(entries, null, 2))
      return
    }
    if (entries.length === 0) {
      UI.println("no journal entries matched")
      return
    }
    console.log(entries.map(formatEntry).join("\n\n---\n\n"))
  }),
})

export const PositronicJournalListCommand = effectCmd({
  command: "list <name>",
  describe: "list journal entry summaries (timestamp + author + preview)",
  instance: false,
  builder: (yargs) =>
    yargs.positional("name", { type: "string", demandOption: true }).option("format", {
      describe: "output format",
      type: "string",
      choices: ["table", "json"],
      default: "table",
    }),
  handler: Effect.fn("Cli.positronic.journal.list")(function* (args) {
    const summaries = yield* withCliError(
      Effect.gen(function* () {
        const svc = yield* Journal.Service
        return yield* svc.list(args.name)
      }),
    )
    if (args.format === "json") {
      console.log(JSON.stringify(summaries, null, 2))
      return
    }
    if (summaries.length === 0) {
      UI.println("no journal entries")
      return
    }
    const tsWidth = Math.max(24, ...summaries.map((s) => formatTimestamp(s.timestamp).length))
    const authorWidth = Math.max(6, ...summaries.map((s) => s.author.length))
    console.log(`${"TIMESTAMP".padEnd(tsWidth)}  ${"AUTHOR".padEnd(authorWidth)}  PREVIEW`)
    console.log("─".repeat(tsWidth + authorWidth + 12))
    for (const summary of summaries) {
      console.log(
        `${formatTimestamp(summary.timestamp).padEnd(tsWidth)}  ${summary.author.padEnd(authorWidth)}  ${summary.preview}`,
      )
    }
  }),
})

export const PositronicJournalAppendCommand = effectCmd({
  command: "append <name>",
  describe: "append an entry to the project's journal",
  instance: false,
  builder: (yargs) =>
    yargs
      .positional("name", { type: "string", demandOption: true })
      .option("body", { alias: "b", type: "string", demandOption: true, describe: "entry body text" })
      .option("author", { type: "string", default: "operator", describe: "author tag" })
      .option("reference", { alias: "r", type: "string", array: true, describe: "reference tag (repeatable)" }),
  handler: Effect.fn("Cli.positronic.journal.append")(function* (args) {
    const references = args.reference as string[] | undefined
    const header = yield* withCliError(
      Effect.gen(function* () {
        const svc = yield* Journal.Service
        return yield* svc.append(args.name, {
          author: args.author as string,
          body: args.body as string,
          ...(references?.length ? { references } : {}),
        })
      }),
    )
    UI.println(UI.Style.TEXT_SUCCESS_BOLD + `appended entry to ${args.name}` + UI.Style.TEXT_NORMAL)
    console.log(`  lastEntryAt: ${formatTimestamp(header.lastEntryAt)}`)
    console.log(
      `  journal:     ${Journal.Paths.journalPathForProject(
        Journal.Paths.resolvePositronicPaths().home,
        header.projectPath,
      )}`,
    )
  }),
})

export const PositronicJournalHeaderCommand = effectCmd({
  command: "header <name>",
  describe: "show the journal header metadata",
  instance: false,
  builder: (yargs) =>
    yargs.positional("name", { type: "string", demandOption: true }).option("format", {
      type: "string",
      choices: ["table", "json"],
      default: "table",
    }),
  handler: Effect.fn("Cli.positronic.journal.header")(function* (args) {
    const header = yield* withCliError(
      Effect.gen(function* () {
        const svc = yield* Journal.Service
        return yield* svc.header(args.name)
      }),
    )
    if (args.format === "json") {
      console.log(JSON.stringify(header, null, 2))
      return
    }
    console.log(
      [
        `Project:    ${header.displayName}`,
        `Project key: ${header.projectKey}`,
        `Project path: ${header.projectPath}`,
        `Journal:    ${header.journalPointer}`,
        `Schema:     v${header.schemaVersion}`,
        `Created:    ${formatTimestamp(header.createdAt)}`,
        `Last entry: ${formatTimestamp(header.lastEntryAt)}`,
      ].join("\n"),
    )
  }),
})

export const PositronicJournalMarkdownCommand = effectCmd({
  command: "markdown <name>",
  describe: "print the raw markdown of the journal",
  instance: false,
  builder: (yargs) => yargs.positional("name", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.positronic.journal.markdown")(function* (args) {
    const markdown = yield* withCliError(
      Effect.gen(function* () {
        const svc = yield* Journal.Service
        return yield* svc.markdown(args.name)
      }),
    )
    console.log(markdown)
  }),
})
