import { Effect } from "effect"
import { SkillWorkshop } from "@positronic/skill-workshop"
import { cmd } from "./cmd"
import { CliError, effectCmd } from "../effect-cmd"

const withCliError = <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, CliError, R> =>
  effect.pipe(Effect.mapError((cause) => new CliError({ message: cause instanceof Error ? cause.message : String(cause) })))

export const PositronicWorkshopCommand = cmd({
  command: "workshop",
  describe: "review and publish staged agent skill proposals",
  builder: (yargs) => yargs.command(PositronicWorkshopListCommand).command(PositronicWorkshopInspectCommand).command(PositronicWorkshopApproveCommand).command(PositronicWorkshopRejectCommand).demandCommand(),
  async handler() {},
})

export const PositronicWorkshopListCommand = effectCmd({
  command: "list",
  describe: "list staged workshop proposals",
  instance: false,
  builder: (yargs) => yargs.option("agent", { type: "string" }).option("status", { type: "string", choices: ["staged", "approved", "rejected"] }),
  handler: Effect.fn("Cli.positronic.workshop.list")(function* (args) {
    const workshop = yield* SkillWorkshop.Service
    console.log(JSON.stringify(yield* withCliError(workshop.list({ ...(args.agent ? { agentID: args.agent } : {}), ...(args.status ? { status: args.status } : {}) })), null, 2))
  }),
})

export const PositronicWorkshopInspectCommand = effectCmd({
  command: "inspect <agent> <proposal>",
  describe: "inspect a staged skill proposal",
  instance: false,
  builder: (yargs) => yargs.positional("agent", { type: "string", demandOption: true }).positional("proposal", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.positronic.workshop.inspect")(function* (args) {
    const workshop = yield* SkillWorkshop.Service
    console.log(JSON.stringify(yield* withCliError(workshop.inspect({ agentID: args.agent, proposalID: args.proposal })), null, 2))
  }),
})

export const PositronicWorkshopApproveCommand = effectCmd({
  command: "approve <agent> <proposal>",
  describe: "approve a staged skill proposal",
  instance: false,
  builder: (yargs) => yargs.positional("agent", { type: "string", demandOption: true }).positional("proposal", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.positronic.workshop.approve")(function* (args) {
    const workshop = yield* SkillWorkshop.Service
    console.log(JSON.stringify(yield* withCliError(workshop.approve({ agentID: args.agent, proposalID: args.proposal })), null, 2))
  }),
})

export const PositronicWorkshopRejectCommand = effectCmd({
  command: "reject <agent> <proposal> <reason>",
  describe: "reject a staged skill proposal",
  instance: false,
  builder: (yargs) => yargs.positional("agent", { type: "string", demandOption: true }).positional("proposal", { type: "string", demandOption: true }).positional("reason", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.positronic.workshop.reject")(function* (args) {
    const workshop = yield* SkillWorkshop.Service
    console.log(JSON.stringify(yield* withCliError(workshop.reject({ agentID: args.agent, proposalID: args.proposal, reason: args.reason })), null, 2))
  }),
})
