import type { Argv } from "yargs"
import { Effect } from "effect"
import { Heartbeat } from "@positronic/heartbeat"
import { DreamJournal } from "@/positronic/journal/dream-journal"
import { JournalMaintenanceRuntime } from "@/positronic/journal/maintenance-runtime"
import { MaintenanceDispatcher } from "@/positronic/journal/maintenance-dispatcher"
import { TaskStore } from "@/heartbeat/task-store"
import { Paths } from "@positronic/projects"
import { DreamJournalDispatcher } from "@/positronic/journal/dream-dispatcher"
import { cmd } from "./cmd"
import { CliError, effectCmd } from "../effect-cmd"

const error = (cause: unknown) => new CliError({ message: cause instanceof Error ? cause.message : String(cause) })
const output = (value: unknown, format: string) => {
  if (format === "json") return console.log(JSON.stringify(value, null, 2))
  if (value === null) return console.log("no heartbeat")
  if (value && typeof value === "object" && "heartbeat" in value && value.heartbeat &&
      typeof value.heartbeat === "object" && "everyMs" in value.heartbeat) {
    const item = value as Heartbeat.Schema.WithNextRun
    console.log("Scope:    Global agent")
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
  describe: "manage the global agent heartbeat on this host",
  builder: (yargs: Argv) => yargs
    .command(SetCommand).command(StatusCommand).command(PauseCommand)
    .command(ResumeCommand).command(ClearCommand).command(HistoryCommand).command(JournalizeDreamCommand).command(MemoryMaintenanceCommand).demandCommand(),
  async handler() {},
})

const SetCommand = effectCmd({
  command: "set", describe: "set the global heartbeat",
  builder: (yargs) => yargs.option("every", { type: "string", demandOption: true })
    .option("prompt", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.heartbeat.set")(function* (args) {
    const everyMs = yield* Effect.try({ try: () => parseInterval(args.every), catch: error })
    const heartbeat = yield* Heartbeat.Service
    const result = yield* heartbeat.set({ everyMs, prompt: args.prompt }).pipe(Effect.mapError(error))
    output(result, "json")
  }),
})

const StatusCommand = effectCmd({
  command: "status", describe: "show the global heartbeat",
  instance: false,
  builder: (yargs) => yargs.option("format", { choices: ["table", "json"] as const, default: "table" as const }),
  handler: Effect.fn("Cli.heartbeat.status")(function* (args) {
    const heartbeat = yield* Heartbeat.Service
    const result = yield* heartbeat.get().pipe(Effect.mapError(error))
    output(args.format === "json" ? { heartbeat: result ?? null } : result ?? null, args.format)
  }),
})

const PauseCommand = effectCmd({
  command: "pause", describe: "pause the global heartbeat", instance: false,
  handler: Effect.fn("Cli.heartbeat.pause")(function* () {
    const heartbeat = yield* Heartbeat.Service
    output(yield* heartbeat.pause().pipe(Effect.mapError(error)), "json")
  }),
})

const ResumeCommand = effectCmd({
  command: "resume", describe: "resume the global heartbeat", instance: false,
  handler: Effect.fn("Cli.heartbeat.resume")(function* () {
    const heartbeat = yield* Heartbeat.Service
    output(yield* heartbeat.resume().pipe(Effect.mapError(error)), "json")
  }),
})

const ClearCommand = effectCmd({
  command: "clear", describe: "clear the global heartbeat", instance: false,
  handler: Effect.fn("Cli.heartbeat.clear")(function* () {
    const heartbeat = yield* Heartbeat.Service
    output({ cleared: yield* heartbeat.clear().pipe(Effect.mapError(error)) }, "json")
  }),
})

const HistoryCommand = effectCmd({
  command: "history", describe: "show recent heartbeat runs", instance: false,
  builder: (yargs) => yargs.option("limit", { type: "number", default: 50 })
    .option("format", { choices: ["table", "json"] as const, default: "table" as const }),
  handler: Effect.fn("Cli.heartbeat.history")(function* (args) {
    const heartbeat = yield* Heartbeat.Service
    const runs = yield* heartbeat.history({ limit: args.limit }).pipe(Effect.mapError(error))
    if (args.format === "json") return output({ runs }, "json")
    if (runs.length === 0) return console.log("no recorded runs")
    for (const run of runs) console.log(`${new Date(run.reservedAt).toISOString()} ${run.status} ${run.detail ?? ""}`)
  }),
})

const JournalizeDreamCommand = effectCmd({
  command: "journalize-dream <action>",
  describe: "configure the opt-in Dream journaling task on the existing heartbeat",
  instance: false,
  builder: (yargs) => yargs.positional("action",{choices:["status","enable","pause"] as const,demandOption:true})
    .option("session",{type:"array",string:true,description:"Explicit source session delegation (repeatable)"})
    .option("every",{type:"string",default:"30m"})
    .option("batch-size",{type:"number",default:20})
    .option("backfill",{choices:["none","available"] as const,description:"Required on enable: capture only new attempts or all still-available terminal results"})
    .option("acknowledge",{type:"string",description:"Enable requires JOURNALIZE DREAM"}),
  handler: Effect.fn("Cli.heartbeat.journalizeDream")(function* (args) {
    const journal = yield* DreamJournal.Service
    const current = yield* journal.status().pipe(Effect.mapError(error))
    if (args.action === "status") {
      const definition = yield* (yield* Heartbeat.Service).get().pipe(Effect.mapError(error))
      return output({ ...current, heartbeatEveryMs: definition?.heartbeat.everyMs ?? null,
        effectiveMinimumMs: current.task && definition ? Math.max(current.task.config.everyMs, definition.heartbeat.everyMs) : null,
        cadence: "first-heartbeat-opportunity-after-nextDueAt" }, "json")
    }
    if (args.action === "pause") {
      if (!current.task) return yield* new CliError({message:"journalize-dream is not configured"})
      yield* journal.configure({expectedRevision:current.task.revision,enabled:false,config:current.task.config,backfill:"none"}).pipe(Effect.mapError(error))
      return output(yield* journal.status().pipe(Effect.mapError(error)),"json")
    }
    const heartbeat = yield* Heartbeat.Service
    if (!(yield* heartbeat.get().pipe(Effect.mapError(error)))) return yield* new CliError({message:"Configure the global heartbeat first; journalize-dream preserves its prompt and cadence."})
    if (!args.session?.length || !args.backfill) return yield* new CliError({message:"enable requires --session and an explicit --backfill none|available"})
    if (args.acknowledge !== "JOURNALIZE DREAM") return yield* new CliError({message:"enable requires --acknowledge 'JOURNALIZE DREAM'"})
    const everyMs = yield* Effect.try({try:() => parseInterval(args.every),catch:error})
    yield* journal.configure({
      expectedRevision:current.task?.revision ?? 0,enabled:true,backfill:args.backfill,acknowledgement:args.acknowledge,
      config:{...DreamJournalDispatcher.defaults,everyMs,batchSize:args.batchSize,sessionIDs:args.session.map(String)},
    }).pipe(Effect.mapError(error))
    output(yield* journal.status().pipe(Effect.mapError(error)),"json")
  }),
})

const MemoryMaintenanceCommand = effectCmd({
  command: "memory-maintenance <action>",
  describe: "inspect or opt in to bounded Journal maintenance on the existing Heartbeat",
  instance: false,
  builder: (yargs) => yargs.positional("action", { choices: ["status", "disk", "enable", "pause"] as const, demandOption: true })
    .option("task", { choices: MaintenanceDispatcher.TASKS, default: "memory-maintenance" as const })
    .option("session", { type: "array", string: true, description: "Explicit source session delegation" })
    .option("every", { type: "string", description: "Default daily; weekly for memory-compaction" })
    .option("delegate", { type: "array", string: true, choices: ["cool", "archive", "compact"] as const, description: "Specific delegated actions; omission enables dry-run only" })
    .option("cold-days", { type: "number", default: 90 })
    .option("archive-days", { type: "number", default: 180 })
    .option("max-sources", { type: "number", default: 4 })
    .option("max-notes", { type: "number", default: 20 })
    .option("max-actions", { type: "number", default: 5 })
    .option("max-bytes", { type: "number", default: 128 * 1024 })
    .option("max-duration-ms", { type: "number", default: 30_000 })
    .option("expected-revision", { type: "number", description: "Required for enable/pause; read from status" })
    .option("acknowledge", { type: "string", description: "Enable requires MEMORY MAINTENANCE" }),
  handler: Effect.fn("Cli.heartbeat.memoryMaintenance")(function* (args) {
    const service = yield* JournalMaintenanceRuntime.Service
    if (args.action === "status") return output(yield* service.status().pipe(Effect.mapError(error)), "json")
    if (args.action === "disk") return output(yield* service.disk().pipe(Effect.mapError(error)), "json")
    if (args.expectedRevision === undefined) return yield* new CliError({ message: "enable/pause requires --expected-revision from status" })
    const tasks = new TaskStore(Paths.resolvePositronicPaths().home)
    const current = yield* tasks.get(args.task).pipe(Effect.mapError(error))
    if (args.action === "pause") {
      if (!current) return yield* new CliError({ message: "maintenance task is not configured" })
      const config = yield* Effect.try({ try: () => MaintenanceDispatcher.decode(JSON.parse(current.config)), catch: error })
      yield* service.configure({ task: args.task, expectedRevision: args.expectedRevision, enabled: false, config }).pipe(Effect.mapError(error))
    } else {
      const everyMs = yield* Effect.try({ try: () => parseInterval(args.every ?? (args.task === "memory-compaction" ? "7d" : "1d")), catch: error })
      const config = yield* Effect.try({ try: () => MaintenanceDispatcher.decode({ ...MaintenanceDispatcher.defaults,
        sessionIDs: args.session?.map(String) ?? [], everyMs, delegation: args.delegate ?? [], coldDays: args.coldDays,
        archiveDays: args.archiveDays, maxSources: args.maxSources, maxNotes: args.maxNotes, maxActions: args.maxActions,
        maxBytes: args.maxBytes, maxDurationMs: args.maxDurationMs,
      }), catch: error })
      yield* service.configure({ task: args.task, expectedRevision: args.expectedRevision, enabled: true, config, acknowledgement: args.acknowledge }).pipe(Effect.mapError(error))
    }
    output(yield* service.status().pipe(Effect.mapError(error)), "json")
  }),
})
