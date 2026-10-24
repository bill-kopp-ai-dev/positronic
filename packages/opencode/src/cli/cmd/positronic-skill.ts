import { Effect } from "effect"
import { SkillWorkshop, type SkillFile, type SkillSummary } from "@positronic/skill-workshop"
import { Service as SkillManageService } from "@positronic/skill-workshop/manage"
import { CliError, effectCmd, fail } from "../effect-cmd"
import { cmd } from "./cmd"
import type { Argv } from "yargs"

const withCliError = <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, CliError, R> =>
  effect.pipe(
    Effect.mapError((cause) =>
      new CliError({
        message: cause instanceof Error ? cause.message : String(cause),
        ...(isForbiddenGlobal(cause) ? { exitCode: 4 } : {}),
      }),
    ),
  )

const isForbiddenGlobal = (cause: unknown): boolean =>
  cause !== null &&
  typeof cause === "object" &&
  "_tag" in cause &&
  (cause as { _tag?: unknown })._tag === "WorkshopError" &&
  (cause as { reason?: string }).reason === "forbidden-global-action"

const subcommands = (yargs: Argv) =>
  yargs
    .command(PositronicSkillListCommand)
    .command(PositronicSkillShowCommand)
    .command(PositronicSkillCreateCommand)
    .command(PositronicSkillEditCommand)
    .command(PositronicSkillDeleteCommand)
    .demandCommand()

export const PositronicSkillCommand = cmd({
  command: "skill",
  describe: "manage installed Global Skills and Local Skills",
  builder: subcommands,
  async handler() {},
})

export const PositronicSkillListCommand = effectCmd({
  command: "list",
  describe: "list installed Global Skills and Local Skills",
  instance: false,
  builder: (yargs) =>
    yargs
      .option("scope", { type: "string", choices: ["global", "local"], demandOption: true })
      .option("project-path", { type: "string" })
      .option("format", { type: "string", choices: ["table", "json"], default: "table" }),
  handler: Effect.fn("Cli.positronic.skill.list")(function* (args) {
    const manage = yield* SkillManageService
    const skills: readonly SkillSummary[] = yield* withCliError(
      manage.list({
        scope: args.scope as "global" | "local",
        ...(args.projectPath ? { projectPath: args.projectPath } : {}),
      }),
    )
    if (args.format === "json") {
      console.log(JSON.stringify(skills, null, 2))
      return
    }
    printTable(skills)
  }),
})

export const PositronicSkillShowCommand = effectCmd({
  command: "show <name>",
  describe: "show a Global Skill or Local Skill by name",
  instance: false,
  builder: (yargs) =>
    yargs
      .positional("name", { type: "string", demandOption: true })
      .option("scope", { type: "string", choices: ["global", "local"], demandOption: true })
      .option("project-path", { type: "string" }),
  handler: Effect.fn("Cli.positronic.skill.show")(function* (args) {
    const manage = yield* SkillManageService
    const skill: SkillFile = yield* withCliError(
      manage.show({
        name: args.name,
        scope: args.scope as "global" | "local",
        ...(args.projectPath ? { projectPath: args.projectPath } : {}),
      }),
    )
    console.log(JSON.stringify(skill, null, 2))
  }),
})

export const PositronicSkillCreateCommand = effectCmd({
  command: "create <name>",
  describe: "stage a new Global Skill or Local Skill for review",
  instance: false,
  builder: (yargs) =>
    yargs
      .positional("name", { type: "string", demandOption: true })
      .option("scope", { type: "string", choices: ["global", "local"], demandOption: true })
      .option("project-path", { type: "string" })
      .option("file", { type: "string", describe: "path to a SKILL.md to use as content" })
      .option("description", { type: "string" })
      .option("i-understand-this-is-global", { type: "boolean", default: false }),
  handler: Effect.fn("Cli.positronic.skill.create")(function* (args) {
    const agentID = "operator"
    const projectPath = args.projectPath as string | undefined
    if (args.scope === "local" && !projectPath) {
      return yield* fail("local skill create requires --project-path", 2)
    }
    if (args.scope === "global" && !args.iUnderstandThisIsGlobal) {
      return yield* fail("Refusing global approval: pass --i-understand-this-is-global", 4)
    }
    const file = args.file as string | undefined
    const content = yield* readContent(file)
    const workshop = yield* SkillWorkshop.Service
    const proposal = yield* withCliError(
      workshop.propose({
        agentID,
        name: args.name,
        content,
        ...(args.description ? { description: args.description as string } : {}),
        scope: args.scope === "local" ? "project" : "global",
        ...(projectPath ? { projectPath } : {}),
        operation: "create",
        acknowledgeGlobal: args.iUnderstandThisIsGlobal === true,
      } as Parameters<typeof workshop.propose>[0]),
    )
    console.log(JSON.stringify({ proposalID: proposal.id, status: proposal.status, scope: proposal.scope }, null, 2))
  }),
})

export const PositronicSkillEditCommand = effectCmd({
  command: "edit <name>",
  describe: "edit a Local Skill in place or stage a Global Skill update",
  instance: false,
  builder: (yargs) =>
    yargs
      .positional("name", { type: "string", demandOption: true })
      .option("scope", { type: "string", choices: ["global", "local"], demandOption: true })
      .option("project-path", { type: "string" })
      .option("file", { type: "string", describe: "path to a SKILL.md to use as content" })
      .option("expected-mtime", { type: "number" })
      .option("i-understand-this-is-global", { type: "boolean", default: false }),
  handler: Effect.fn("Cli.positronic.skill.edit")(function* (args) {
    const manage = yield* SkillManageService
    const projectPath = args.projectPath as string | undefined
    if (args.scope === "local" && !projectPath) {
      return yield* fail("local skill edit requires --project-path", 2)
    }
    if (args.scope === "global" && !args.iUnderstandThisIsGlobal) {
      return yield* fail("Refusing global approval: pass --i-understand-this-is-global", 4)
    }
    const file = args.file as string | undefined
    const content = yield* readContent(file)
    const result: SkillFile = yield* withCliError(
      manage.edit({
        name: args.name,
        scope: args.scope as "global" | "local",
        ...(projectPath ? { projectPath } : {}),
        content,
        expectedMtime: (args.expectedMtime as number | undefined) ?? 0,
        acknowledgeGlobal: args.iUnderstandThisIsGlobal === true,
      }),
    )
    console.log(JSON.stringify(result, null, 2))
  }),
})

export const PositronicSkillDeleteCommand = effectCmd({
  command: "delete <name>",
  describe: "delete a Local Skill in place or stage a Global Skill delete",
  instance: false,
  builder: (yargs) =>
    yargs
      .positional("name", { type: "string", demandOption: true })
      .option("scope", { type: "string", choices: ["global", "local"], demandOption: true })
      .option("project-path", { type: "string" })
      .option("i-understand-this-is-global", { type: "boolean", default: false }),
  handler: Effect.fn("Cli.positronic.skill.delete")(function* (args) {
    const manage = yield* SkillManageService
    const projectPath = args.projectPath as string | undefined
    if (args.scope === "local" && !projectPath) {
      return yield* fail("local skill delete requires --project-path", 2)
    }
    if (args.scope === "global" && !args.iUnderstandThisIsGlobal) {
      return yield* fail("Refusing global approval: pass --i-understand-this-is-global", 4)
    }
    const result = yield* withCliError(
      manage.delete({
        name: args.name,
        scope: args.scope as "global" | "local",
        ...(projectPath ? { projectPath } : {}),
        acknowledgeGlobal: args.iUnderstandThisIsGlobal === true,
      }),
    )
    console.log(JSON.stringify(result, null, 2))
  }),
})

function printTable(skills: readonly SkillSummary[]) {
  if (skills.length === 0) {
    console.log("No installed skills.")
    return
  }
  console.log(["SCOPE", "NAME", "DESCRIPTION", "MODIFIED"].join("\t"))
  for (const skill of skills) {
    console.log([skill.scope, skill.name, skill.description ?? "", new Date(skill.mtime).toISOString()].join("\t"))
  }
}

function readContent(file: string | undefined): Effect.Effect<string, CliError> {
  return Effect.tryPromise({
    try: async () => {
      if (!file) throw new Error("--file is required so the CLI can read SKILL.md content")
      const text = await Bun.file(file).text()
      return text
    },
    catch: (cause) =>
      new CliError({
        message: cause instanceof Error ? cause.message : String(cause),
        exitCode: 2,
      }),
  })
}
