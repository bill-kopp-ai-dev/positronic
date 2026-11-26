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
      .command(PositronicScheduleTargetCommand)
      .command(PositronicScheduleListCommand)
      .command(PositronicScheduleAuditCommand)
      .command(PositronicSchedulePauseCommand)
      .command(PositronicScheduleResumeCommand)
      .command(PositronicScheduleDeleteCommand)
      .command(PositronicScheduleHistoryCommand)
      .command(PositronicScheduleAuthorizeCommand)
      .command(PositronicScheduleReviseShellCommand)
      .command(PositronicScheduleCancelCommand)
      .command(PositronicScheduleRetryCommand)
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
    `Action:   ${item.schedule.action ?? "prompt"}`,
    `Generation: ${item.schedule.target?.generation ?? "v1"}`,
    ...(item.schedule.target?.generation === "v2" ? [`Target session: ${item.schedule.target.sessionID}`, `Target project: ${item.schedule.target.projectKey} (${item.schedule.target.projectPath})`] : []),
    `Authorization: ${Schedule.Authorization.authorizationState(item.schedule)} at last read (rechecked at run)`,
    ...(item.schedule.action === "shell"
      ? [
          `Command:  ${item.schedule.command}`,
          `Shell:    ${item.schedule.shell}`,
          `Project:  ${item.schedule.projectKey} (${item.schedule.projectPath})`,
          `Location: ${item.schedule.location}`,
          `Directory: ${item.schedule.directory}`,
          `Deadline: ${item.schedule.deadlineMs}ms`,
          `Directory identity: ${item.schedule.directoryIdentity ?? "not observed"}`,
        ]
      : []),
    `Grants:   ${item.schedule.grants?.length ? item.schedule.grants.map((grant) => `${grant.permission}=${grant.pattern}`).join(", ") : "none"}`,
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
      .option("target-session", { type: "string", describe: "V2 target session; requires --server" })
      .option("target-project-key", { type: "string", describe: "registered project key for the V2 target" })
      .option("target-project-path", { type: "string", describe: "canonical project root for the V2 target" })
      .option("server", { type: "string", describe: "opencode serve URL used to validate and create a V2 target" })
      .option("skill", { type: "string", describe: "target skill for run_skill" })
      .option("project-key", { type: "string" })
      .option("project-path", { type: "string", describe: "project policy scope; project sessions must be inside this path, while global sessions may run from elsewhere" })
      .option("grant", { type: "string", array: true, describe: "preapprove one exact tool permission=pattern pair (requires --approve-automation)" })
      .option("approve-automation", { type: "boolean", default: false, describe: "confirm that the listed grants may run automatically" }),
  handler: Effect.fn("Cli.positronic.schedule.add")(function* (args) {
    const modes = [args.cron !== undefined, args.interval !== undefined, args.once !== undefined].filter(Boolean).length
    if (modes !== 1) return yield* new CliError({ message: "specify exactly one of --cron, --interval, or --once" })
    const runAt = args.once === undefined ? undefined : Date.parse(args.once as string)
    if (runAt !== undefined && Number.isNaN(runAt)) return yield* new CliError({ message: `invalid --once timestamp: ${args.once}` })
    const kind = args.cron !== undefined ? "cron" : args.interval !== undefined ? "interval" : "once"
    const grants = parseGrants(args.grant)
    const targetParts = [args.targetSession, args.targetProjectKey, args.targetProjectPath]
    if (targetParts.some((part) => part !== undefined) && targetParts.some((part) => part === undefined)) {
      return yield* new CliError({ message: "V2 targets require --target-session, --target-project-key, and --target-project-path" })
    }
    if (args.targetSession && !args.server) return yield* new CliError({ message: "V2 target selection requires --server so opencode serve can validate the session" })
    if (args.targetSession && args.session) return yield* new CliError({ message: "--session and V2 target options are mutually exclusive" })
    if (grants === undefined) return yield* new CliError({ message: "each --grant must be permission=pattern" })
    if (grants.length && !args.approveAutomation) {
      return yield* new CliError({ message: "--grant requires explicit --approve-automation" })
    }
    const created = yield* withCliError(
      Effect.gen(function* () {
        const target = args.targetSession ? {
          generation: "v2" as const,
          sessionID: args.targetSession as string,
          projectKey: args.targetProjectKey as string,
          projectPath: args.targetProjectPath as string,
        } : undefined
        if (target) {
          const response = yield* Effect.promise(() => fetch(`${String(args.server).replace(/\/$/, "")}/experimental/positronic/schedule`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              name: args.name,
              kind,
              trigger: args.trigger,
              prompt: args.prompt,
              ...(args.cron === undefined ? {} : { cron: args.cron }),
              ...(args.interval === undefined ? {} : { intervalMs: (args.interval as number) * 1000 }),
              ...(runAt === undefined ? {} : { runAt }),
              target,
              ...(args.skill === undefined ? {} : { skill: args.skill }),
              ...(args.projectKey === undefined ? {} : { projectKey: args.projectKey }),
              ...(args.projectPath === undefined ? {} : { projectPath: args.projectPath }),
              ...(grants.length ? { grants } : {}),
            }),
          }))
          if (!response.ok) return yield* new CliError({ message: `server rejected V2 target (${response.status}): ${yield* Effect.promise(() => response.text())}` })
          return yield* Effect.promise(() => response.json() as Promise<Schedule.Store.ScheduleWithNextRun>)
        }
        const schedules = yield* Schedule.Service
        const created = yield* schedules.create({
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
          ...(grants.length ? { grants } : {}),
        })
        return yield* schedules.get(created.schedule.name)
      }),
    )
    UI.println(UI.Style.TEXT_SUCCESS_BOLD + `created schedule ${created.schedule.name}` + UI.Style.TEXT_NORMAL)
    console.log(formatSchedule(created))
    const dispatcher = yield* Effect.promise(() => Schedule.RuntimeStatus.read(Paths.resolvePositronicPaths().home))
    console.log(`Dispatcher: ${dispatcher.active ? "active" : "inactive — start Positronic or run positronic serve"}`)
  }),
})

export const PositronicScheduleTargetCommand = effectCmd({
  command: "target <name>",
  describe: "select a verified V2 session target through opencode serve",
  instance: false,
  builder: (yargs) => yargs
    .positional("name", { type: "string", demandOption: true })
    .option("server", { type: "string", demandOption: true, describe: "opencode serve URL" })
    .option("session", { type: "string", demandOption: true, describe: "eligible V2 session ID" })
    .option("project-key", { type: "string", demandOption: true })
    .option("project-path", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.positronic.schedule.target")(function* (args) {
    const base = String(args.server).replace(/\/$/, "")
    const currentResponse = yield* Effect.promise(() => fetch(`${base}/experimental/positronic/schedule/${encodeURIComponent(String(args.name))}`))
    if (!currentResponse.ok) return yield* new CliError({ message: `server rejected schedule read (${currentResponse.status})` })
    const current = yield* Effect.promise(() => currentResponse.json() as Promise<{ schedule: Schedule.Schema.Schedule }>)
    const response = yield* Effect.promise(() => fetch(`${base}/experimental/positronic/schedule/${encodeURIComponent(String(args.name))}/target`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        target: { generation: "v2", sessionID: args.session, projectKey: args.projectKey, projectPath: args.projectPath },
        expected: current.schedule,
      }),
    }))
    if (!response.ok) return yield* new CliError({ message: `server rejected V2 target (${response.status}): ${yield* Effect.promise(() => response.text())}` })
    const updated = yield* Effect.promise(() => response.json() as Promise<Schedule.Store.ScheduleWithNextRun>)
    UI.println(`updated V2 target for ${args.name}`)
    console.log(formatSchedule(updated))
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
      console.log(JSON.stringify(schedules.map((item) => ({
        ...item,
        authorization: Schedule.Authorization.authorizationState(item.schedule),
      })), null, 2))
      return
    }
    if (schedules.length === 0) {
      UI.println("no schedules")
      return
    }
    const dispatcher = yield* Effect.promise(() => Schedule.RuntimeStatus.read(Paths.resolvePositronicPaths().home))
    console.log(`Dispatcher: ${dispatcher.active ? "active" : "inactive — start Positronic or run positronic serve"}`)
    console.log("NAME  ENABLED  KIND      TRIGGER        GENERATION  TARGET SESSION  AUTHORIZATION   NEXT RUN")
    console.log("─".repeat(105))
    schedules.forEach((item) => {
      console.log(
        `${item.schedule.name.padEnd(20)} ${String(item.schedule.enabled).padEnd(8)} ${item.schedule.kind.padEnd(9)} ${item.schedule.trigger.padEnd(14)} ${(item.schedule.target?.generation ?? "v1").padEnd(10)} ${(item.schedule.target?.sessionID ?? item.schedule.sessionID ?? "-").padEnd(15)} ${Schedule.Authorization.authorizationState(item.schedule).padEnd(15)} ${formatNextRun(item.nextRunAt)}`,
      )
    })
  }),
})

export const PositronicScheduleAuditCommand = effectCmd({
  command: "audit <name>",
  describe: "inspect stored grants, approval fingerprint, and Markdown/SQLite index consistency",
  instance: false,
  builder: (yargs) => yargs
    .positional("name", { type: "string", demandOption: true })
    .option("format", { type: "string", choices: ["text", "json"], default: "text" }),
  handler: Effect.fn("Cli.positronic.schedule.audit")(function* (args) {
    const audit = yield* withCliError(Effect.gen(function* () {
      const schedules = yield* Schedule.Service
      return yield* schedules.audit(args.name as string)
    }))
    if (args.format === "json") {
      console.log(JSON.stringify(audit, null, 2))
      return
    }
    console.log(`Name:          ${audit.name}`)
    console.log(`ID:            ${audit.scheduleID}`)
    console.log(`Authorization: ${audit.authorization} (from Markdown)`)
    console.log(`Modified:      ${new Date(audit.updatedAt).toISOString()}`)
    if (audit.shell) {
      console.log(`Command:       ${audit.shell.command}`)
      console.log(`Shell:         ${audit.shell.shell}`)
      console.log(`Project:       ${audit.shell.projectKey} (${audit.shell.projectPath})`)
      console.log(`Location:      ${audit.shell.location}`)
      console.log(`Directory:     ${audit.shell.directory}`)
      console.log(`Deadline:      ${audit.shell.deadlineMs}ms`)
      console.log(`Directory identity: ${audit.shell.directoryIdentity ?? "not observed"}`)
    }
    console.log(`Grants:        ${audit.grants.length}`)
    audit.grants.forEach((grant) => console.log(`  ${grant.permission}=${grant.pattern}`))
    console.log(`Fingerprint:   ${audit.fingerprintPresent ? audit.fingerprintMatch ? "matches" : "stale" : "absent"}`)
    console.log(`SQLite index:  ${audit.indexMatches ? "matches" : "differs from Markdown"}`)
    console.log(`Markdown hash: ${audit.definitionHashCurrent}`)
    console.log(`Indexed hash:  ${audit.definitionHashIndexed ?? "absent"}`)
    console.log(`Trigger rules: ${audit.scheduleRulesThatWouldBePassed.length} would be passed if this schedule reaches the gate`)
    audit.scheduleRulesThatWouldBePassed.forEach((rule) => console.log(`  ${rule.permission}=${rule.pattern}`))
    if (audit.authorization === "approval-stale") {
      console.log(`Approval no longer matches the definition modified at ${new Date(audit.updatedAt).toISOString()}.`)
    }
    if (audit.authorization !== "current") {
      console.log(audit.shell
        ? "Recovery: positronic schedule authorize <name> --approve-automation"
        : "Recovery: positronic schedule authorize <name> --grant permission=pattern --approve-automation")
      console.log("Then retry a blocked run with: positronic schedule retry <run-id>")
    }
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
  builder: (yargs) => yargs.positional("id", { type: "string", demandOption: true }).option("format", { type: "string", choices: ["text", "json"], default: "text" }),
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
    if (args.format === "json") console.log(JSON.stringify(history, null, 2))
    else history.forEach((run) => {
      const detail = run.detail?.replaceAll("\n", " | ")
      console.log(`${run.id} · ${run.status} · attempt ${run.attempts}${run.reasonCode ? ` · reason ${run.reasonCode}` : ""}${run.receipt ? ` · ${run.receipt.generation}/${run.receipt.stage} · session ${run.receipt.sessionID} · message ${run.receipt.messageID}` : ""}${detail ? ` · ${detail}` : ""}`)
    })
  }),
})

function parseGrants(value: unknown): { permission: string; pattern: string }[] | undefined {
  if (value === undefined) return []
  const values = Array.isArray(value) ? value : [value]
  const grants: { permission: string; pattern: string }[] = []
  for (const item of values) {
    if (typeof item !== "string") return undefined
    const separator = item.indexOf("=")
    if (separator < 1 || separator === item.length - 1) return undefined
    grants.push({ permission: item.slice(0, separator), pattern: item.slice(separator + 1) })
  }
  return grants
}

export const PositronicScheduleAuthorizeCommand = effectCmd({
  command: "authorize <name>",
  describe: "approve or revoke exact tool grants for a schedule",
  instance: false,
  builder: (yargs) => yargs
    .positional("name", { type: "string", demandOption: true })
    .option("grant", { type: "string", array: true, describe: "exact tool permission=pattern pair" })
    .option("approve-automation", { type: "boolean", default: false, describe: "explicitly approve the listed grants" })
    .option("revoke", { type: "boolean", default: false, describe: "revoke all grants" }),
  handler: Effect.fn("Cli.positronic.schedule.authorize")(function* (args) {
    const grants = parseGrants(args.grant)
    if (grants === undefined) return yield* new CliError({ message: "each --grant must be permission=pattern" })
    if (args.revoke && (grants.length || args.approveAutomation)) return yield* new CliError({ message: "--revoke cannot be combined with grants" })
    const updated = yield* withCliError(Effect.gen(function* () {
      const schedules = yield* Schedule.Service
      const current = yield* schedules.get(args.name as string)
      if (current.schedule.action === "shell" && !args.revoke && !grants.length) {
        if (!args.approveAutomation) return yield* new CliError({ message: "approving a fixed shell requires --approve-automation" })
        yield* schedules.approveShell(args.name as string, current.schedule)
        return yield* schedules.get(args.name as string)
      }
      if (!args.revoke && !grants.length) return yield* new CliError({ message: "pass --grant permission=pattern or explicitly request --revoke" })
      if (!args.revoke && grants.length && !args.approveAutomation) {
        return yield* new CliError({ message: "granting automation requires --approve-automation" })
      }
      yield* schedules.setGrants(args.name as string, args.revoke ? [] : grants, current.schedule)
      return yield* schedules.get(args.name as string)
    }))
    const approvedShell = updated.schedule.action === "shell" && !args.revoke && !grants.length
    UI.println(args.revoke ? `revoked schedule grants for ${args.name}` : approvedShell ? `approved fixed shell ${args.name}` : `stored ${grants.length} grants for ${args.name}`)
    console.log(formatSchedule(updated))
  }),
})

export const PositronicScheduleReviseShellCommand = effectCmd({
  command: "revise-shell <name>",
  describe: "replace the approved fixed-shell command, shell, project, location, directory, and deadline",
  instance: false,
  builder: (yargs) => yargs
    .positional("name", { type: "string", demandOption: true })
    .option("command", { type: "string", demandOption: true, describe: "literal command" })
    .option("shell", { type: "string", demandOption: true, describe: "absolute shell path" })
    .option("project-key", { type: "string", demandOption: true })
    .option("project-path", { type: "string", demandOption: true })
    .option("location", { type: "string", demandOption: true })
    .option("directory", { type: "string", demandOption: true, describe: "canonical absolute directory" })
    .option("deadline-ms", { type: "number", demandOption: true })
    .option("confirm-invalidation", { type: "boolean", default: false, describe: "accept that the current approval becomes stale" }),
  handler: Effect.fn("Cli.positronic.schedule.reviseShell")(function* (args) {
    const updated = yield* withCliError(Effect.gen(function* () {
      const schedules = yield* Schedule.Service
      const current = yield* schedules.get(args.name as string)
      return yield* schedules.updateShell(args.name as string, {
        command: args.command as string,
        shell: args.shell as string,
        projectKey: args.projectKey as string,
        projectPath: args.projectPath as string,
        location: args.location as string,
        directory: args.directory as string,
        deadlineMs: args.deadlineMs as number,
      }, current.schedule, Boolean(args.confirmInvalidation))
    }))
    UI.println(updated.authorizationInvalidated ? `revised ${args.name}; approval is stale` : `revised ${args.name}`)
    console.log(formatSchedule(updated))
  }),
})

export const PositronicScheduleCancelCommand = effectCmd({
  command: "cancel <name> <runID>",
  describe: "cancel a fixed shell run through the server that owns the supervisor",
  instance: false,
  builder: (yargs) => yargs
    .positional("name", { type: "string", demandOption: true })
    .positional("runID", { type: "string", demandOption: true })
    .option("server", { type: "string", demandOption: true, describe: "opencode serve URL" }),
  handler: Effect.fn("Cli.positronic.schedule.cancel")(function* (args) {
    const response = yield* Effect.tryPromise({
      try: () => fetch(`${String(args.server).replace(/\/$/, "")}/experimental/positronic/schedule/${encodeURIComponent(args.name as string)}/runs/${encodeURIComponent(args.runID as string)}/cancel`, { method: "POST" }),
      catch: (cause) => new CliError({ message: cause instanceof Error ? cause.message : String(cause) }),
    })
    const body = yield* Effect.tryPromise({
      try: () => response.text(),
      catch: (cause) => new CliError({ message: cause instanceof Error ? cause.message : String(cause) }),
    })
    if (!response.ok) return yield* new CliError({ message: `${response.status} ${body}` })
    UI.println(body)
  }),
})

export const PositronicScheduleRetryCommand = effectCmd({
  command: "retry <runID>",
  describe: "retry a policy-blocked run using its existing run ID",
  instance: false,
  builder: (yargs) => yargs
    .positional("runID", { type: "string", demandOption: true })
    .option("i-understand-possible-duplicate", { type: "boolean", default: false, describe: "explicitly accept possible duplicate external effects for uncertain runs" }),
  handler: Effect.fn("Cli.positronic.schedule.retry")(function* (args) {
    const run = yield* withCliError(Effect.gen(function* () {
      const schedules = yield* Schedule.Service
      return yield* schedules.retryRun(
        args.runID as string,
        Boolean(args.iUnderstandPossibleDuplicate),
        undefined,
        "operator:cli",
      )
    }))
    UI.println(`retry queued for ${run.id} (attempt ${run.attempts})`)
  }),
})
