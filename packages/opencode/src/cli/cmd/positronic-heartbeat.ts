import type { Argv } from "yargs"
import { Effect } from "effect"
import { resolve } from "node:path"
import { Heartbeat } from "@positronic/heartbeat"
import { Session } from "@/session/session"
import { SessionID } from "@/session/schema"
import { cmd } from "./cmd"
import { CliError, effectCmd } from "../effect-cmd"

const error = (cause: unknown) => new CliError({ message: cause instanceof Error ? cause.message : String(cause) })
const output = (value: unknown, format: string) => {
  if (format === "json") return console.log(JSON.stringify(value, null, 2))
  if (value === null) return console.log("no heartbeat")
  if (value && typeof value === "object" && "heartbeat" in value && value.heartbeat &&
      typeof value.heartbeat === "object" && "sessionID" in value.heartbeat) {
    const item = value as Heartbeat.Schema.WithNextRun
    console.log(`Session:  ${item.heartbeat.sessionID}`)
    console.log(`Enabled:  ${item.heartbeat.enabled}`)
    console.log(`Every:    ${item.heartbeat.everyMs}ms`)
    console.log(`Next run: ${item.nextRunAt === null ? "—" : new Date(item.nextRunAt).toISOString()}`)
    console.log(`Prompt:   ${item.heartbeat.prompt}`)
    return
  }
  console.log(value)
}

export function parseInterval(value: string): number {
  const match = /^(\d+)(s|m|h|d)$/.exec(value)
  if (!match) throw new CliError({ message: "--every must be like 90s, 10m, 2h or 1d" })
  const multiplier = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 }[match[2] as "s" | "m" | "h" | "d"]
  const result = Number(match[1]) * multiplier
  if (!Number.isSafeInteger(result) || result < 60_000) throw new CliError({ message: "interval must be at least 60 seconds" })
  return result
}

export const PositronicHeartbeatCommand = cmd({
  command: "heartbeat",
  describe: "manage recurring instructions for sessions",
  builder: (yargs: Argv) => yargs
    .command(SetCommand).command(StatusCommand).command(PauseCommand)
    .command(ResumeCommand).command(ClearCommand).command(HistoryCommand).demandCommand(),
  async handler() {},
})

const requiredSession = (yargs: Argv) => yargs.option("session", { type: "string", demandOption: true })

const SetCommand = effectCmd({
  command: "set", describe: "set the heartbeat for a session",
  builder: (yargs) => requiredSession(yargs).option("every", { type: "string", demandOption: true })
    .option("prompt", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.heartbeat.set")(function* (args) {
    const everyMs = yield* Effect.try({ try: () => parseInterval(args.every), catch: error })
    const sessionID = yield* Effect.try({ try: () => SessionID.make(args.session), catch: error })
    const sessions = yield* Session.Service
    const session = yield* sessions.get(sessionID).pipe(Effect.mapError(error))
    if (resolve(session.directory) !== resolve(process.cwd())) return yield* new CliError({ message: "session belongs to another directory" })
    const heartbeat = yield* Heartbeat.Service
    const result = yield* heartbeat.set({ sessionID, directory: resolve(process.cwd()), everyMs, prompt: args.prompt }).pipe(Effect.mapError(error))
    output(result, "json")
  }),
})

const StatusCommand = effectCmd({
  command: "status", describe: "show a session heartbeat",
  instance: false,
  builder: (yargs) => requiredSession(yargs).option("format", { choices: ["table", "json"] as const, default: "table" as const }),
  handler: Effect.fn("Cli.heartbeat.status")(function* (args) {
    const heartbeat = yield* Heartbeat.Service
    const result = yield* heartbeat.get(args.session).pipe(Effect.mapError(error))
    output(args.format === "json" ? { heartbeat: result ?? null } : result ?? null, args.format)
  }),
})

const PauseCommand = effectCmd({
  command: "pause", describe: "pause a session heartbeat", instance: false,
  builder: requiredSession,
  handler: Effect.fn("Cli.heartbeat.pause")(function* (args) {
    const heartbeat = yield* Heartbeat.Service
    output(yield* heartbeat.pause(args.session).pipe(Effect.mapError(error)), "json")
  }),
})

const ResumeCommand = effectCmd({
  command: "resume", describe: "resume a session heartbeat", instance: false,
  builder: requiredSession,
  handler: Effect.fn("Cli.heartbeat.resume")(function* (args) {
    const heartbeat = yield* Heartbeat.Service
    output(yield* heartbeat.resume(args.session).pipe(Effect.mapError(error)), "json")
  }),
})

const ClearCommand = effectCmd({
  command: "clear", describe: "clear a session heartbeat", instance: false,
  builder: requiredSession,
  handler: Effect.fn("Cli.heartbeat.clear")(function* (args) {
    const heartbeat = yield* Heartbeat.Service
    output({ cleared: yield* heartbeat.clear(args.session).pipe(Effect.mapError(error)) }, "json")
  }),
})

const HistoryCommand = effectCmd({
  command: "history", describe: "show recent heartbeat runs", instance: false,
  builder: (yargs) => requiredSession(yargs).option("limit", { type: "number", default: 50 })
    .option("format", { choices: ["table", "json"] as const, default: "table" as const }),
  handler: Effect.fn("Cli.heartbeat.history")(function* (args) {
    const heartbeat = yield* Heartbeat.Service
    const runs = yield* heartbeat.history({ sessionID: args.session, limit: args.limit }).pipe(Effect.mapError(error))
    if (args.format === "json") return output({ runs }, "json")
    if (runs.length === 0) return console.log("no recorded runs")
    for (const run of runs) console.log(`${new Date(run.reservedAt).toISOString()} ${run.status} ${run.detail ?? ""}`)
  }),
})
