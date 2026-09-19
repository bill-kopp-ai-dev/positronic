import { Effect } from "effect"
import { Dream } from "@/dream"
import { cmd } from "./cmd"
import { CliError, effectCmd } from "../effect-cmd"

const withCliError = <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, CliError, R> =>
  effect.pipe(Effect.mapError((cause) => new CliError({ message: cause instanceof Error ? cause.message : String(cause) })))

export const PositronicDreamCommand = cmd({
  command: "dream",
  describe: "consolidate old sessions into Positronic memory",
  builder: (yargs) => yargs.command(PositronicDreamStatusCommand).command(PositronicDreamRunCommand).demandCommand(),
  async handler() {},
})

export const PositronicDreamStatusCommand = effectCmd({
  command: "status",
  describe: "show durable Dream System status",
  instance: false,
  handler: Effect.fn("Cli.positronic.dream.status")(function* () {
    const dream = yield* Dream.Service
    console.log(JSON.stringify(yield* withCliError(dream.status()), null, 2))
  }),
})

export const PositronicDreamRunCommand = effectCmd({
  command: "run",
  describe: "run Dream consolidation for the current Positronic project",
  builder: (yargs) => yargs.option("force", { type: "boolean", default: false, describe: "include recent or already consolidated sessions" }),
  handler: Effect.fn("Cli.positronic.dream.run")(function* (args) {
    const dream = yield* Dream.Service
    console.log(JSON.stringify(yield* withCliError(dream.run({ force: args.force })), null, 2))
  }),
})
