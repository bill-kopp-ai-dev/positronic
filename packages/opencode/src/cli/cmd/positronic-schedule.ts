import type { Argv } from "yargs"
import { Effect } from "effect"
import { Schedule } from "@positronic/schedule"
import { Paths } from "@positronic/projects"
import { cmd } from "./cmd"
import { CliError, effectCmd } from "../effect-cmd"
import { UI } from "../ui"

export const PositronicScheduleCommand = cmd({
  command: "schedule",
  describe: "manage durable alternative-positronic schedules (alternative to /schedule-*)",
  builder: (yargs: Argv) =>
    yargs
      .command(PositronicScheduleAddCommand)
      .command(PositronicScheduleListCommand)
      .command(PositronicSchedulePauseCommand)
      .command(PositronicScheduleResumeCommand)
      .command(PositronicScheduleDeleteCommand)
      .command(PositronicScheduleHistoryCommand)
      .demandCommand(),
  async handler() {},
})

const asCliError = (cause: unknown): CliError =>
  new CliError({ message: cause instanceof Error ? cause.message : String(cause) })

const withCliError = <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, CliError, R> =>
  effect.pipe(Effect.mapError(asCliError))

const formatNextRun = (nextRunAt: number | undefined): string => (nextRunAt === undefined ? "-" : new Date(nextRunAt).toISOString())

const formatSchedule = (item: Schedule.Store.ScheduleWithNextRun): string =>
  [
    `Name:     ${item.schedule.name}`,
    `ID:       ${item.schedule.id}`,
    `Enabled:  ${item.schedule.enabled}`,
    `Schedule: ${item.schedule.kind === "cron" ? item.schedule.cron : item.schedule.kind === "interval" ? `${item.schedule.intervalMs}ms` : new Date(item.schedule.runAt!).toISOString()}`,
    `Trigger:  ${item.schedule.trigger}`,
    `Next run: ${formatNextRun(item.nextRunAt)}`,
  ].join("\n")

export const PositronicScheduleAddCommand = effectCmd({
  command: "add <name>",
  describe: "create a cron, interval, or one-time schedule",
  instance: false,
  builder: (yargs) =>
    yargs
      .positional("name", { type: "string", demandOption: true, describe: "lowercase schedule slug" })
      .option("cron", { type: "string", describe: "five-field cron expression" })
      .option("interval", { type: "number", describe: "interval in seconds (minimum 60)" })
      .option("once", { type: "string", describe: "ISO timestamp for a one-time run" })
      .option("trigger", { type: "string", choices: ["wake_session", "run_skill", "notify_only"], demandOption: true })
      .option("prompt", { alias: "p", type: "string", demandOption: true, describe: "trigger payload" })
      .option("session", { type: "string", describe: "target session for wake_session" })
      .option("skill", { type: "string", describe: "target skill for run_skill" })
      .option("project-key", { type: "string" })
      .option("project-path", { type: "string" }),
  handler: Effect.fn("Cli.positronic.schedule.add")(function* (args) {
    const modes = [args.cron !== undefined, args.interval !== undefined, args.once !== undefined].filter(Boolean).length
    if (modes !== 1) return yield* new CliError({ message: "specify exactly one of --cron, --interval, or --once" })
    const runAt = args.once === undefined ? undefined : Date.parse(args.once as string)
    if (runAt !== undefined && Number.isNaN(runAt)) return yield* new CliError({ message: `invalid --once timestamp: ${args.once}` })
    const kind = args.cron !== undefined ? "cron" : args.interval !== undefined ? "interval" : "once"
    const created = yield* withCliError(
      Effect.gen(function* () {
        const schedules = yield* Schedule.Service
        return yield* schedules.create({
          name: args.name as string,
          kind,
          trigger: args.trigger as Schedule.Schema.TriggerKind,
          prompt: args.prompt as string,
          ...(args.cron === undefined ? {} : { cron: args.cron as string }),
          ...(args.interval === undefined ? {} : { intervalMs: (args.interval as number) * 1000 }),
          ...(runAt === undefined ? {} : { runAt }),
          ...(args.session === undefined ? {} : { sessionID: args.session as string }),
          ...(args.skill === undefined ? {} : { skill: args.skill as string }),
          ...(args.projectKey === undefined ? {} : { projectKey: args.projectKey as string }),
          ...(args.projectPath === undefined ? {} : { projectPath: args.projectPath as string }),
        })
      }),
    )
    UI.println(UI.Style.TEXT_SUCCESS_BOLD + `created schedule ${created.schedule.name}` + UI.Style.TEXT_NORMAL)
    console.log(formatSchedule(created))
    const dispatcher = yield* Effect.promise(() => Schedule.RuntimeStatus.read(Paths.resolvePositronicPaths().home))
    console.log(`Dispatcher: ${dispatcher.active ? "active" : "inactive — start Positronic or run positronic serve"}`)
  }),
})

export const PositronicScheduleListCommand = effectCmd({
  command: "list",
  describe: "list schedule definitions and their next runs",
  instance: false,
  builder: (yargs) => yargs.option("format", { type: "string", choices: ["table", "json"], default: "table" }),
  handler: Effect.fn("Cli.positronic.schedule.list")(function* (args) {
    const schedules = yield* withCliError(
      Effect.gen(function* () {
        const service = yield* Schedule.Service
        return yield* service.list()
      }),
    )
    if (args.format === "json") {
      console.log(JSON.stringify(schedules, null, 2))
      return
    }
    if (schedules.length === 0) {
      UI.println("no schedules")
      return
    }
    const dispatcher = yield* Effect.promise(() => Schedule.RuntimeStatus.read(Paths.resolvePositronicPaths().home))
    console.log(`Dispatcher: ${dispatcher.active ? "active" : "inactive — start Positronic or run positronic serve"}`)
    console.log("NAME  ENABLED  KIND      TRIGGER        NEXT RUN")
    console.log("─".repeat(80))
    schedules.forEach((item) => {
      console.log(
        `${item.schedule.name.padEnd(20)} ${String(item.schedule.enabled).padEnd(8)} ${item.schedule.kind.padEnd(9)} ${item.schedule.trigger.padEnd(14)} ${formatNextRun(item.nextRunAt)}`,
      )
    })
  }),
})

export const PositronicSchedulePauseCommand = effectCmd({
  command: "pause <name>",
  describe: "pause a schedule without deleting its Markdown definition",
  instance: false,
  builder: (yargs) => yargs.positional("name", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.positronic.schedule.pause")(function* (args) {
    const paused = yield* withCliError(
      Effect.gen(function* () {
        const schedules = yield* Schedule.Service
        return yield* schedules.pause(args.name as string)
      }),
    )
    UI.println(`paused schedule ${paused.schedule.name}`)
  }),
})

export const PositronicScheduleResumeCommand = effectCmd({
  command: "resume <name>",
  describe: "resume a paused schedule",
  instance: false,
  builder: (yargs) => yargs.positional("name", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.positronic.schedule.resume")(function* (args) {
    const resumed = yield* withCliError(
      Effect.gen(function* () {
        const schedules = yield* Schedule.Service
        return yield* schedules.resume(args.name as string)
      }),
    )
    UI.println(`resumed schedule ${resumed.schedule.name}; next run ${formatNextRun(resumed.nextRunAt)}`)
  }),
})

export const PositronicScheduleDeleteCommand = effectCmd({
  command: "delete <name>",
  describe: "delete a schedule definition while preserving its run history",
  instance: false,
  builder: (yargs) => yargs.positional("name", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.positronic.schedule.delete")(function* (args) {
    const deleted = yield* withCliError(
      Effect.gen(function* () {
        const schedules = yield* Schedule.Service
        return yield* schedules.delete(args.name as string)
      }),
    )
    UI.println(deleted ? `deleted schedule ${args.name}` : `no schedule named ${args.name}`)
  }),
})

export const PositronicScheduleHistoryCommand = effectCmd({
  command: "history <id>",
  describe: "show the run history for a schedule ID",
  instance: false,
  builder: (yargs) => yargs.positional("id", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.positronic.schedule.history")(function* (args) {
    const history = yield* withCliError(
      Effect.gen(function* () {
        const schedules = yield* Schedule.Service
        return yield* schedules.history(args.id as string)
      }),
    )
    if (history.length === 0) {
      UI.println("no recorded runs")
      return
    }
    console.log(JSON.stringify(history, null, 2))
  }),
})
