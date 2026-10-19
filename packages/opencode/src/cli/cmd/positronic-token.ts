import { Effect } from "effect"
import { Tokens } from "@positronic/global-agent"
import { cmd } from "./cmd"
import { CliError, effectCmd } from "../effect-cmd"

const withCliError = <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, CliError, R> =>
  effect.pipe(Effect.mapError((cause) => new CliError({ message: cause instanceof Error ? cause.message : String(cause) })))

export const PositronicTokenCommand = cmd({
  command: "token",
  describe: "manage Positronic bearer tokens for remote opencode serve access",
  builder: (yargs) =>
    yargs
      .command(PositronicTokenCreateCommand)
      .command(PositronicTokenListCommand)
      .command(PositronicTokenRevokeCommand)
      .demandCommand(),
  async handler() {},
})

export const PositronicTokenCreateCommand = effectCmd({
  command: "create",
  describe: "create a bearer token; the secret is displayed only once",
  instance: false,
  builder: (yargs) => yargs.option("label", { type: "string", describe: "optional operator label" }),
  handler: Effect.fn("Cli.positronic.token.create")(function* (args) {
    const tokens = yield* Tokens.Service
    console.log(JSON.stringify(yield* withCliError(tokens.create(args.label ? { label: args.label } : undefined)), null, 2))
  }),
})

export const PositronicTokenListCommand = effectCmd({
  command: "list",
  describe: "list bearer token metadata without secrets",
  instance: false,
  handler: Effect.fn("Cli.positronic.token.list")(function* () {
    const tokens = yield* Tokens.Service
    console.log(JSON.stringify(yield* withCliError(tokens.list()), null, 2))
  }),
})

export const PositronicTokenRevokeCommand = effectCmd({
  command: "revoke <id>",
  describe: "revoke a bearer token by ID",
  instance: false,
  builder: (yargs) => yargs.positional("id", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.positronic.token.revoke")(function* (args) {
    const tokens = yield* Tokens.Service
    const revoked = yield* withCliError(tokens.revoke(args.id))
    if (!revoked) yield* new CliError({ message: `token not found or already revoked: ${args.id}` })
    console.log(JSON.stringify({ id: args.id, revoked: true }, null, 2))
  }),
})
