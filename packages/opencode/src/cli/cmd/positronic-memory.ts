import { Effect, Schema } from "effect"
import { MemoryEvidence } from "@positronic/memory-graphify"
import { MemoryAccess } from "@/positronic/memory/access"
import { MemoryRuntime } from "@/positronic/memory/runtime"
import { MemoryContracts } from "@/positronic/memory/contracts"
import { Dream } from "@/dream"
import { Action } from "@/positronic/memory/global-graph-operations"
import { operationStatus } from "@/positronic/memory/navigator"
import { cmd } from "./cmd"
import { CliError, effectCmd } from "../effect-cmd"

const error = (cause: unknown) => new CliError({ message: cause instanceof Error ? cause.message : String(cause) })
const actor = { invoker: "operator" as const }
const scoped = <A, E, R>(effect: Effect.Effect<A, E, R>) => effect.pipe(Effect.mapError(error))
const context = { scope: "global" as const }
const readOptions = (yargs: import("yargs").Argv) =>
  yargs.option("scope", { choices: ["global"], default: "global", type: "string" })
const mutation = (yargs: import("yargs").Argv) =>
  yargs.option("target", { choices: ["global"], type: "string", demandOption: true }).strictOptions()
const graph = cmd({
  command: "graph",
  describe: "global graph operations and durable progress in server HOME",
  builder: (yargs) =>
    yargs
      .command(
        effectCmd({
          command: "status",
          describe: "show global revisions, source fingerprint and budget",
          handler: Effect.fn("Cli.memory.graph.status")(function* () {
            const dream = yield* Dream.Service
            console.log(JSON.stringify(yield* scoped(dream.navigatorStatus(actor)), null, 2))
          }),
        }),
      )
      .command(
        effectCmd({
          command: "operation <id>",
          describe: "read global durable progress",
          builder: (yargs) => yargs.positional("id", { type: "string", demandOption: true }),
          handler: Effect.fn("Cli.memory.graph.operation")(function* (args) {
            const dream = yield* Dream.Service
            console.log(JSON.stringify(operationStatus(yield* scoped(dream.operation(args.id, actor))), null, 2))
          }),
        }),
      )
      .command(
        effectCmd({
          command: "operate <action>",
          describe: "operate on the entire global graph; read filters never limit mutations",
          builder: (yargs) =>
            mutation(yargs)
              .positional("action", {
                choices: ["create", "update", "delete", "recreate"],
                type: "string",
                demandOption: true,
              })
              .option("idempotency-key", { type: "string", demandOption: true })
              .option("expected-revision", { type: "string", demandOption: true })
              .option("source-fingerprint", { type: "string", demandOption: true })
              .option("acknowledgement", { type: "string", describe: "DELETE GLOBAL MEMORY or RECREATE GLOBAL MEMORY" })
              .option("resume-operation-id", { type: "string" })
              .option("max-batches", { type: "number" })
              .option("max-analysis-calls", { type: "number" })
              .option("max-duration-ms", { type: "number" }),
          handler: Effect.fn("Cli.memory.graph.operate")(function* (args) {
            const dream = yield* Dream.Service
            const authority = yield* MemoryRuntime.Storage
            const storage = yield* scoped(authority.global())
            const settings = yield* scoped(storage.settings())
            const action = yield* scoped(Schema.decodeUnknownEffect(Action)(args.action))
            const destructive = action === "delete" || action === "recreate"
            const acknowledgement = action === "delete" ? "DELETE GLOBAL MEMORY" : "RECREATE GLOBAL MEMORY"
            if (destructive && args.acknowledgement !== acknowledgement)
              return yield* new CliError({
                message: `global ${action} requires --acknowledgement '${acknowledgement}'`,
              })
            const result = yield* scoped(
              dream.operate(
                {
                  version: 3,
                  target: "global",
                  action,
                  expectedRevision: args["expected-revision"],
                  sourceFingerprint: args["source-fingerprint"],
                  idempotencyKey: args["idempotency-key"],
                  confirmation: destructive
                    ? { action, revision: args["expected-revision"], acknowledgement }
                    : undefined,
                  resumeOperationID: args["resume-operation-id"],
                  budget: {
                    ...settings.budget,
                    maxBatches: args["max-batches"] ?? settings.budget.maxBatches,
                    maxAnalysisCalls: args["max-analysis-calls"] ?? settings.budget.maxAnalysisCalls,
                    maxDurationMs: args["max-duration-ms"] ?? settings.budget.maxDurationMs,
                  },
                },
                actor,
              ),
            )
            console.log(JSON.stringify(operationStatus(result), null, 2))
            if (result.state !== "success")
              return yield* new CliError({ message: result.error ?? `operation ${result.state}` })
          }),
        }),
      )
      .demandCommand(),
  async handler() {},
})
const evidenceCommand = (action: "delete" | "restore") =>
  effectCmd({
    command: `${action} <evidence-id>`,
    describe: `${action === "delete" ? "retract" : "restore"} one authorized evidence; independent supports remain`,
    builder: (yargs) =>
      mutation(yargs)
        .positional("evidence-id", { type: "string", demandOption: true })
        .option("expected-revision", { type: "string", demandOption: true })
        .option("confirm-evidence-id", { type: "string", demandOption: true }),
    handler: Effect.fn(`Cli.memory.${action}`)(function* (args) {
      if (args["confirm-evidence-id"] !== args["evidence-id"])
        return yield* new CliError({ message: "--confirm-evidence-id must match" })
      const memory = yield* MemoryAccess.Service
      const confirmation: MemoryContracts.Confirmation = {
        version: 3,
        target: "global",
        action,
        evidenceID: args["evidence-id"],
        revision: args["expected-revision"],
      }
      const result =
        action === "delete"
          ? yield* scoped(memory.delete(confirmation.evidenceID, confirmation.revision, confirmation, actor))
          : yield* scoped(memory.restore(confirmation, actor))
      console.log(JSON.stringify(result, null, 2))
    }),
  })

const commands = [
  effectCmd({
    command: "admin",
    describe: "operator-only commands that manage global storage outside the graph protocol",
    instance: false,
    builder: (yargs) =>
      yargs
        .command(
          effectCmd({
            command: "archive",
            describe:
              "move the legacy/non-canonical root away so a fresh global graph can be published; original files preserved as $POSITRONIC_HOME/memory.<timestamp>.bak",
            instance: false,
            handler: Effect.fn("Cli.memory.admin.archive")(function* () {
              const authority = yield* MemoryRuntime.Storage
              const storage = yield* scoped(authority.global())
              const result = yield* scoped(storage.archiveLegacy())
              console.log(JSON.stringify(result, null, 2))
            }),
          }),
        )
        .demandCommand(),
    handler: () => Effect.void,
  }),
  effectCmd({
    command: "query",
    describe: "query authorized global memory; project-key is a read filter",
    builder: (yargs) =>
      readOptions(yargs)
        .option("project-key", { type: "string" })
        .option("without-project", { type: "boolean" })
        .option("text", { type: "string" })
        .option("source", { type: "string", choices: ["session", "manual", "file"] })
        .option("cursor", { type: "string" })
        .option("limit", { type: "number", default: 50 }),
    handler: Effect.fn("Cli.memory.query")(function* (args) {
      const memory = yield* MemoryAccess.Service
      const filter = yield* scoped(
        Schema.decodeUnknownEffect(MemoryEvidence.ViewFilter)({
          projectKeys: args["project-key"] ? [args["project-key"]] : undefined,
          withoutProject: args["without-project"],
          text: args.text,
          source: args.source,
          cursor: args.cursor,
          limit: args.limit,
        }),
      )
      console.log(JSON.stringify(yield* scoped(memory.query({ ...context, filter }, actor)), null, 2))
    }),
  }),
  effectCmd({
    command: "get <id>",
    describe: "read projected content and authorized evidence revisions",
    builder: (yargs) => readOptions(yargs).positional("id", { type: "string", demandOption: true }),
    handler: Effect.fn("Cli.memory.get")(function* (args) {
      const memory = yield* MemoryAccess.Service
      console.log(JSON.stringify(yield* scoped(memory.get({ context, id: args.id }, actor)), null, 2))
    }),
  }),
  effectCmd({
    command: "upsert <key>",
    describe: "save manual evidence; expected-revision refers to evidence",
    builder: (yargs) =>
      mutation(yargs)
        .positional("key", { type: "string", demandOption: true })
        .option("origin-scope", { choices: ["global", "project"], type: "string", demandOption: true })
        .option("file", { type: "string", demandOption: true })
        .option("node-id", {
          type: "string",
          describe: "attach independent manual support to an authorized existing node",
        })
        .option("kind", { choices: ["fact", "entity", "decision", "observation"], type: "string", default: "fact" })
        .option("expected-revision", { type: "string" })
        .option("if-absent", { type: "boolean", default: false })
        .option("i-understand-this-is-global", { type: "boolean", default: false })
        .option("metadata-file", { type: "string" })
        .option("edges-file", { type: "string" }),
    handler: Effect.fn("Cli.memory.upsert")(function* (args) {
      const memory = yield* MemoryAccess.Service
      const content = yield* Effect.tryPromise({ try: () => Bun.file(args.file).text(), catch: error })
      const readJSON = (file: string) => Effect.tryPromise({ try: () => Bun.file(file).json(), catch: error })
      const input = yield* scoped(
        Schema.decodeUnknownEffect(MemoryContracts.Save)({
          version: 3,
          target: "global",
          key: args.key,
          originScope: args["origin-scope"],
          nodeID: args["node-id"],
          kind: args.kind,
          content,
          metadata: args["metadata-file"] ? yield* readJSON(args["metadata-file"]) : undefined,
          edges: args["edges-file"] ? yield* readJSON(args["edges-file"]) : undefined,
          ifAbsent: args["if-absent"],
          expectedRevision: args["expected-revision"],
          acknowledgeGlobal: args["i-understand-this-is-global"],
        }),
      )
      console.log(JSON.stringify(yield* scoped(memory.upsert(input, actor)), null, 2))
    }),
  }),
  evidenceCommand("delete"),
  evidenceCommand("restore"),
  effectCmd({
    command: "traverse <id>",
    describe: "inspect authorized global relations",
    builder: (yargs) =>
      readOptions(yargs)
        .positional("id", { type: "string", demandOption: true })
        .option("depth", { type: "number", default: 1 })
        .option("limit", { type: "number", default: 100 }),
    handler: Effect.fn("Cli.memory.traverse")(function* (args) {
      const memory = yield* MemoryAccess.Service
      console.log(
        JSON.stringify(
          yield* scoped(memory.traverse({ context, id: args.id }, { depth: args.depth, limit: args.limit }, actor)),
          null,
          2,
        ),
      )
    }),
  }),
  effectCmd({
    command: "suppressions",
    describe: "list authorized retracted evidence",
    builder: (yargs) =>
      readOptions(yargs).option("cursor", { type: "string" }).option("limit", { type: "number", default: 50 }),
    handler: Effect.fn("Cli.memory.suppressions")(function* (args) {
      const memory = yield* MemoryAccess.Service
      console.log(
        JSON.stringify(
          yield* scoped(memory.suppressions(context, actor, { cursor: args.cursor, limit: args.limit })),
          null,
          2,
        ),
      )
    }),
  }),
  effectCmd({
    command: "status",
    describe: "show global backend and recall configuration",
    handler: Effect.fn("Cli.memory.status")(function* () {
      const memory = yield* MemoryAccess.Service
      const settings = yield* MemoryRuntime.Configuration
      const authority = yield* MemoryRuntime.Storage
      yield* scoped(memory.authorize(context, "memory_retrieve", actor))
      const storage = yield* scoped(authority.global())
      const preferences = yield* scoped(storage.settings())
      console.log(
        JSON.stringify(
          {
            target: "global",
            backend: settings.backend,
            diagnostic: settings.diagnostic,
            recallEnabled: settings.recall.enabled,
            dreamEnabled: preferences.dreamEnabled,
            dreamSettingsRevision: preferences.revision,
            restartRequired: true,
          },
          null,
          2,
        ),
      )
    }),
  }),
] as const
export const PositronicMemoryCommand = cmd({
  command: "memory",
  describe: "inspect and manage global agent memory",
  builder: (yargs) =>
    yargs
      .command(commands[0])
      .command(commands[1])
      .command(commands[2])
      .command(commands[3])
      .command(commands[4])
      .command(commands[5])
      .command(commands[6])
      .command(commands[7])
      .command(commands[8])
      .command(graph)
      .demandCommand(),
  async handler() {},
})
