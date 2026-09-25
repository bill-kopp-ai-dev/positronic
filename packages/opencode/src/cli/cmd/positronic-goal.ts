import type { Argv } from "yargs"
import { Effect, Schema } from "effect"
import { stat } from "node:fs/promises"
import { Goal } from "@positronic/goal"
import { Projects } from "@positronic/projects"
import { cmd } from "./cmd"
import { CliError, effectCmd } from "../effect-cmd"
import { UI } from "../ui"

export const PositronicGoalCommand = cmd({
  command: "goal",
  describe: "manage durable alternative-positronic session goals (alternative to /goal)",
  builder: (yargs: Argv) =>
    yargs
      .command(PositronicGoalCreateCommand)
      .command(PositronicGoalEditCommand)
      .command(PositronicGoalStatusCommand)
      .command(PositronicGoalPauseCommand)
      .command(PositronicGoalResumeCommand)
      .command(PositronicGoalCompleteCommand)
      .command(PositronicGoalBlockCommand)
      .command(PositronicGoalClearCommand)
      .demandCommand(),
  async handler() {},
})

const asCliError = (cause: unknown): CliError =>
  new CliError({
    message:
      cause && typeof cause === "object" && "_tag" in cause && (cause as { _tag: unknown })._tag === "GoalError"
        ? `${(cause as { reason?: string }).reason ?? "error"}: ${
            (cause as { message?: string }).message ?? (cause instanceof Error ? cause.message : String(cause))
          }`
        : cause instanceof Error
          ? cause.message
          : String(cause),
  })

const withCliError = <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, CliError, R> =>
  effect.pipe(Effect.mapError(asCliError))

const formatGoal = (goal: Goal.Schema.Goal): string =>
  [
    `Session:   ${goal.sessionID}`,
    `Project:   ${goal.displayName} (${goal.projectKey})`,
    `Status:    ${goal.status}`,
    `Objective: ${goal.objective}`,
    `Budget:    ${goal.progress.turns}/${goal.limits.maxTurns} turns, ${goal.progress.tokens}/${goal.limits.maxTokens} tokens`,
    ...(goal.reason ? [`Reason:    ${goal.reason}`] : []),
    ...(goal.evidence ? [`Evidence:  ${goal.evidence.summary}`] : []),
  ].join("\n")

export const PositronicGoalCreateCommand = effectCmd({
  command: "create [project]",
  describe: "create the active goal for a session",
  instance: false,
  builder: (yargs) =>
    yargs
      .positional("project", { type: "string", describe: "project key or name; defaults to the unique open project" })
      .option("session", { type: "string", demandOption: true, describe: "Positronic session ID" })
      .option("objective", { alias: "o", type: "string", demandOption: true, describe: "goal objective" }),
  handler: Effect.fn("Cli.positronic.goal.create")(function* (args) {
    const goal = yield* withCliError(
      Effect.gen(function* () {
        const projects = yield* Projects.Service
        yield* projects.restore()
        const service = yield* Goal.Service
        const project = args.project as string | undefined
        return yield* service.create({
          sessionID: args.session as string,
          ...(project !== undefined && project !== "" ? { projectKeyOrName: project } : {}),
          objective: args.objective as string,
        })
      }),
    )
    UI.println(UI.Style.TEXT_SUCCESS_BOLD + `created active goal for ${goal.sessionID}` + UI.Style.TEXT_NORMAL)
    console.log(formatGoal(goal))
  }),
})

export const PositronicGoalEditCommand = effectCmd({
  command: "edit",
  describe: "replace the objective of a non-terminal session goal",
  instance: false,
  builder: (yargs) =>
    yargs
      .option("session", { type: "string", demandOption: true, describe: "Positronic session ID" })
      .option("objective", { alias: "o", type: "string", demandOption: true, describe: "new goal objective" }),
  handler: Effect.fn("Cli.positronic.goal.edit")(function* (args) {
    const goal = yield* withCliError(
      Effect.gen(function* () {
        const service = yield* Goal.Service
        return yield* service.edit(args.session as string, args.objective as string)
      }),
    )
    UI.println(`edited goal for ${goal.sessionID}`)
    console.log(formatGoal(goal))
  }),
})

export const PositronicGoalStatusCommand = effectCmd({
  command: "status",
  describe: "show the goal for a session",
  instance: false,
  builder: (yargs) =>
    yargs
      .option("session", { type: "string", demandOption: true, describe: "Positronic session ID" })
      .option("format", { type: "string", choices: ["table", "json"], default: "table" }),
  handler: Effect.fn("Cli.positronic.goal.status")(function* (args) {
    const goal = yield* withCliError(
      Effect.gen(function* () {
        const service = yield* Goal.Service
        return yield* service.read(args.session as string)
      }),
    )
    if (!goal) {
      UI.println("no goal for this session")
      return
    }
    if (args.format === "json") {
      console.log(JSON.stringify(goal, null, 2))
      return
    }
    console.log(formatGoal(goal))
  }),
})

export const PositronicGoalPauseCommand = effectCmd({
  command: "pause",
  describe: "pause the active goal for a session",
  instance: false,
  builder: (yargs) =>
    yargs
      .option("session", { type: "string", demandOption: true, describe: "Positronic session ID" })
      .option("reason", { type: "string", describe: "optional pause reason" }),
  handler: Effect.fn("Cli.positronic.goal.pause")(function* (args) {
    const goal = yield* withCliError(
      Effect.gen(function* () {
        const service = yield* Goal.Service
        return yield* service.pause(args.session as string, args.reason as string | undefined)
      }),
    )
    UI.println(`paused goal for ${goal.sessionID}`)
  }),
})

export const PositronicGoalResumeCommand = effectCmd({
  command: "resume",
  describe: "resume a paused, blocked, or budget-limited goal",
  instance: false,
  builder: (yargs) =>
    yargs.option("session", { type: "string", demandOption: true, describe: "Positronic session ID" }),
  handler: Effect.fn("Cli.positronic.goal.resume")(function* (args) {
    const goal = yield* withCliError(
      Effect.gen(function* () {
        const service = yield* Goal.Service
        return yield* service.resume(args.session as string)
      }),
    )
    UI.println(`resumed goal for ${goal.sessionID}`)
  }),
})

export const PositronicGoalCompleteCommand = effectCmd({
  command: "complete",
  describe: "complete an active goal with structured evidence from a private JSON file",
  instance: false,
  builder: (yargs) =>
    yargs
      .option("session", { type: "string", demandOption: true, describe: "Positronic session ID" })
      .option("evidence-file", {
        type: "string",
        demandOption: true,
        describe: "0600 JSON file containing GoalEvidence",
      }),
  handler: Effect.fn("Cli.positronic.goal.complete")(function* (args) {
    const evidenceFile = args.evidenceFile as string
    const raw = yield* Effect.tryPromise({
      try: async () => {
        const info = await stat(evidenceFile)
        if (!info.isFile()) throw new Error("evidence path must be a regular file")
        if ((info.mode & 0o077) !== 0) throw new Error("evidence file must have mode 0600 or stricter")
        return await Bun.file(evidenceFile).json()
      },
      catch: (cause) => asCliError(cause),
    })
    const evidence = yield* Schema.decodeUnknownEffect(Goal.Schema.GoalEvidence)(raw).pipe(
      Effect.mapError(() => new CliError({ message: "evidence file does not contain a valid GoalEvidence object" })),
    )
    const completed = yield* withCliError(
      Effect.gen(function* () {
        const service = yield* Goal.Service
        return yield* service.complete(args.session as string, evidence)
      }),
    )
    UI.println(UI.Style.TEXT_SUCCESS_BOLD + `completed goal for ${completed.sessionID}` + UI.Style.TEXT_NORMAL)
  }),
})

export const PositronicGoalBlockCommand = effectCmd({
  command: "block",
  describe: "block an active goal with a concrete external reason",
  instance: false,
  builder: (yargs) =>
    yargs
      .option("session", { type: "string", demandOption: true, describe: "Positronic session ID" })
      .option("reason", { type: "string", demandOption: true, describe: "external blocker" }),
  handler: Effect.fn("Cli.positronic.goal.block")(function* (args) {
    const blocked = yield* withCliError(
      Effect.gen(function* () {
        const service = yield* Goal.Service
        return yield* service.block(args.session as string, args.reason as string)
      }),
    )
    UI.println(`blocked goal for ${blocked.sessionID}: ${blocked.reason}`)
  }),
})

export const PositronicGoalClearCommand = effectCmd({
  command: "clear",
  describe: "clear the goal for a session",
  instance: false,
  builder: (yargs) =>
    yargs.option("session", { type: "string", demandOption: true, describe: "Positronic session ID" }),
  handler: Effect.fn("Cli.positronic.goal.clear")(function* (args) {
    const cleared = yield* withCliError(
      Effect.gen(function* () {
        const service = yield* Goal.Service
        return yield* service.clear(args.session as string)
      }),
    )
    if (cleared) {
      UI.println(UI.Style.TEXT_SUCCESS_BOLD + `cleared goal for ${args.session}` + UI.Style.TEXT_NORMAL)
    } else {
      UI.println(`no goal to clear for ${args.session}`)
    }
  }),
})
