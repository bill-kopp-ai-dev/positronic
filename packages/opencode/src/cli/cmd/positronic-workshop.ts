import { Effect } from "effect"
import { SkillWorkshop } from "@positronic/skill-workshop"
import type { ProposalSummary } from "@positronic/skill-workshop"
import type { Argv } from "yargs"
import { cmd } from "./cmd"
import { CliError, effectCmd } from "../effect-cmd"

const withCliError = <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, CliError, R> =>
  effect.pipe(
    Effect.mapError((cause) => {
      const reason = (cause as { reason?: string }).reason
      const isForbidden = (cause as { _tag?: string })._tag === "WorkshopError" && reason === "forbidden-global-action"
      return new CliError({
        message: cause instanceof Error ? cause.message : String(cause),
        ...(isForbidden ? { exitCode: 4 } : {}),
      })
    }),
  )

const subcommands = (yargs: Argv) =>
  yargs
    .command(PositronicWorkshopListCommand)
    .command(PositronicWorkshopInspectCommand)
    .command(PositronicWorkshopApproveCommand)
    .command(PositronicWorkshopRejectCommand)
    .demandCommand()

export const PositronicSkillWorkshopCommand = cmd({
  command: "skill-workshop",
  describe: "review and publish staged Global Skills and Local Skills",
  builder: subcommands,
  async handler() {},
})

export const PositronicWorkshopCommand = cmd({
  command: "workshop",
  describe: "deprecated alias for skill-workshop",
  builder: (yargs) => subcommands(yargs.middleware(() => console.warn("'workshop' is deprecated; use 'skill-workshop'."))),
  async handler() {},
})

export const PositronicWorkshopListCommand = effectCmd({
  command: "list",
  describe: "list staged Global Skill and Local Skill proposals",
  instance: false,
  builder: (yargs) =>
    yargs
      .option("agent", { type: "string" })
      .option("status", { type: "string", choices: ["staged", "approved", "rejected"] })
      .option("format", { type: "string", choices: ["table", "json"], default: "table" }),
  handler: Effect.fn("Cli.positronic.workshop.list")(function* (args) {
    const workshop = yield* SkillWorkshop.Service
    const proposals = yield* withCliError(
      workshop.list({ ...(args.agent ? { agentID: args.agent } : {}), ...(args.status ? { status: args.status } : {}) }),
    )
    if (args.format === "json") {
      console.log(JSON.stringify(proposals.map(({ scopeLabel: _scopeLabel, ...proposal }) => proposal), null, 2))
      return
    }
    printTable(proposals)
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
  describe: "approve a staged skill proposal (global approvals require --i-understand-this-is-global)",
  instance: false,
  builder: (yargs) =>
    yargs
      .positional("agent", { type: "string", demandOption: true })
      .positional("proposal", { type: "string", demandOption: true })
      .option("note", { type: "string" })
      .option("i-understand-this-is-global", { type: "boolean", default: false }),
  handler: Effect.fn("Cli.positronic.workshop.approve")(function* (args) {
    const workshop = yield* SkillWorkshop.Service
    console.log(
      JSON.stringify(
        yield* withCliError(
          workshop.approve({
            agentID: args.agent,
            proposalID: args.proposal,
            ...(args.note ? { note: args.note as string } : {}),
            acknowledgeGlobal: args.iUnderstandThisIsGlobal === true,
          }),
        ),
        null,
        2,
      ),
    )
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

function printTable(proposals: readonly ProposalSummary[]) {
  if (proposals.length === 0) {
    console.log("No skill proposals found.")
    return
  }
  console.log(["STATUS", "SCOPE", "NAME", "AGENT", "CREATED"].join("\t"))
  for (const proposal of proposals) {
    console.log([proposal.status, proposal.scopeLabel, proposal.name, proposal.agentID, proposal.createdAt].join("\t"))
  }
}
