import { DreamReview } from "@/positronic/memory/dream-review"
import { Effect } from "effect"
import { Dream } from "@/dream"
import { cmd } from "./cmd"
import { CliError, effectCmd } from "../effect-cmd"

const withCliError = <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, CliError, R> =>
  effect.pipe(
    Effect.mapError((cause) => new CliError({ message: cause instanceof Error ? cause.message : String(cause) })),
  )

export const PositronicDreamCommand = cmd({
  command: "dream",
  describe: "consolidate old sessions into Positronic memory",
  builder: (yargs) =>
    yargs
      .command(PositronicDreamStatusCommand)
      .command(PositronicDreamEnableCommand)
      .command(PositronicDreamDisableCommand)
      .command(PositronicDreamRunCommand)
      .command(PositronicDreamRunsCommand)
      .command(PositronicDreamSuggestionsCommand)
      .command(PositronicDreamResolveCommand)
      .demandCommand(),
  async handler() {},
})

export const PositronicDreamStatusCommand = effectCmd({
  command: "status",
  describe: "show durable Dream System status",
  handler: Effect.fn("Cli.positronic.dream.status")(function* () {
    const review = yield* DreamReview.Service
    console.log(JSON.stringify(yield* withCliError(review.status({ invoker: "operator" })), null, 2))
  }),
})

const toggle = (enabled: boolean) =>
  effectCmd({
    command: enabled ? "enable" : "disable",
    describe: `${enabled ? "enable" : "disable"} automatic Dream checks for this project`,
    builder: (yargs) => yargs.option("expected-revision", { type: "string", demandOption: true }),
    handler: Effect.fn(`Cli.positronic.dream.${enabled ? "enable" : "disable"}`)(function* (args) {
      const dream = yield* Dream.Service
      console.log(JSON.stringify(yield* withCliError(dream.setEnabled(enabled, args["expected-revision"])), null, 2))
    }),
  })

export const PositronicDreamEnableCommand = toggle(true)
export const PositronicDreamDisableCommand = toggle(false)

export const PositronicDreamRunCommand = effectCmd({
  command: "run",
  describe: "run Dream consolidation for the current Positronic project",
  builder: (yargs) =>
    yargs
      .option("idempotency-key", { type: "string" })
      .option("force", {
        type: "boolean",
        default: false,
        describe: "deprecated; graph recreation requires contextual confirmation",
      })
      .option("acknowledge-force", {
        type: "boolean",
        default: false,
        describe: "confirm provider usage for forced reprocessing",
      }),
  handler: Effect.fn("Cli.positronic.dream.run")(function* (args) {
    if (args.force && !args["acknowledge-force"])
      return yield* new CliError({ message: "force requires --acknowledge-force" })
    const dream = yield* Dream.Service
    console.log(
      JSON.stringify(
        yield* withCliError(dream.run({ force: args.force, idempotencyKey: args["idempotency-key"], operator: true })),
        null,
        2,
      ),
    )
  }),
})

export const PositronicDreamRunsCommand = effectCmd({
  command: "runs",
  describe: "list authorized durable run history",
  builder: (yargs) => yargs.option("project-key", { type: "string" }),
  handler: Effect.fn("Cli.dream.runs")(function* (args) {
    console.log(
      JSON.stringify(
        yield* withCliError((yield* DreamReview.Service).runs({ invoker: "operator" }, args["project-key"])),
        null,
        2,
      ),
    )
  }),
})
export const PositronicDreamSuggestionsCommand = effectCmd({
  command: "suggestions",
  describe: "list suggestions with authorized source references",
  handler: Effect.fn("Cli.dream.suggestions")(function* () {
    console.log(
      JSON.stringify(yield* withCliError((yield* DreamReview.Service).suggestions({ invoker: "operator" })), null, 2),
    )
  }),
})
export const PositronicDreamResolveCommand = effectCmd({
  command: "resolve <id>",
  describe: "legacy global promotion (unavailable in project-local Memory)",
  builder: (yargs) =>
    yargs
      .positional("id", { type: "string", demandOption: true })
      .option("action", { choices: ["accept", "reject"], type: "string", demandOption: true })
      .option("expected-revision", { type: "string", demandOption: true })
      .option("file", { type: "string" })
      .option("i-understand-this-is-global", { type: "boolean", default: false }),
  handler: Effect.fn("Cli.dream.resolve")(function* (args) {
    const content = args.file
      ? yield* Effect.tryPromise({
          try: () => Bun.file(args.file!).text(),
          catch: (error) => new CliError({ message: String(error) }),
        })
      : undefined
    console.log(
      JSON.stringify(
        yield* withCliError(
          (yield* DreamReview.Service).resolve(
            args.id,
            {
              action: args.action as "accept" | "reject",
              expectedRevision: args["expected-revision"],
              content,
              acknowledgeGlobal: args["i-understand-this-is-global"],
            },
            { invoker: "operator" },
          ),
        ),
        null,
        2,
      ),
    )
  }),
})
