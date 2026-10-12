import { Effect, Schema } from "effect"
import { MemoryGraph } from "@positronic/memory-graphify"
import { MemoryAccess } from "@/positronic/memory/access"
import { MemoryRuntime } from "@/positronic/memory/runtime"
import { InstanceState } from "@/effect/instance-state"
import { Dream } from "@/dream"
import { Action } from "@/positronic/memory/graph-operations"
import { operationStatus } from "@/positronic/memory/navigator"
import { cmd } from "./cmd"
import { CliError, effectCmd } from "../effect-cmd"

const error = (cause: unknown) => new CliError({ message: cause instanceof Error ? cause.message : String(cause) })
const actor = { invoker: "operator" as const }
const scoped = <A, E, R>(effect: Effect.Effect<A, E, R>) => effect.pipe(Effect.mapError(error))
const context = (input: { scope: string; projectKey?: string; session?: string }) =>
  Effect.gen(function* () {
    if (input.scope === "global")
      return yield* new CliError({ message: "Global Memory is unavailable; select a registered project" })
    const storage = yield* MemoryRuntime.Storage
    const instance = yield* InstanceState.context
    const project = (yield* storage.project(input.projectKey ?? instance.directory)).owner
    if (input.scope === "session") {
      if (!input.session) return yield* new CliError({ message: "session scope requires --session" })
      return { scope: "session" as const, projectKey: project.projectKey, sessionID: input.session }
    }
    return { scope: "project" as const, projectKey: project.projectKey }
  }).pipe(Effect.mapError(error))
const options = (yargs: import("yargs").Argv) =>
  yargs
    .option("scope", { choices: ["global", "project", "session"], default: "project", type: "string" })
    .option("project-key", { type: "string" })
    .option("session", { type: "string" })
const mutation = (yargs: import("yargs").Argv) =>
  options(yargs)
    .option("expected-revision", { type: "string" })
    .option("i-understand-this-is-global", { type: "boolean", default: false })
const currentProject = (key?: string) =>
  Effect.gen(function* () {
    const storage = yield* MemoryRuntime.Storage
    const local = yield* scoped(storage.project((yield* InstanceState.context).directory))
    if (key !== undefined && key !== local.owner.projectKey)
      return yield* new CliError({ message: "request differs from current project" })
    yield* scoped(
      (yield* MemoryAccess.Service).authorize(
        { scope: "project", projectKey: local.owner.projectKey },
        "memory_retrieve",
        actor,
      ),
    )
    return local.owner.projectKey
  })
const graph = cmd({
  command: "graph",
  describe: "technical project graph operations and durable progress",
  builder: (yargs) =>
    yargs
      .command(
        effectCmd({
          command: "status",
          describe: "show project Navigator status, revisions and aggregate budget",
          handler: Effect.fn("Cli.memory.graph.status")(function* () {
            yield* currentProject()
            console.log(JSON.stringify(yield* scoped((yield* Dream.Service).navigatorStatus()), null, 2))
          }),
        }),
      )
      .command(
        effectCmd({
          command: "operation <id>",
          describe: "read durable progress in the current project",
          builder: (yargs) => yargs.positional("id", { type: "string", demandOption: true }),
          handler: Effect.fn("Cli.memory.graph.operation")(function* (args) {
            const key = yield* currentProject()
            console.log(
              JSON.stringify(operationStatus(yield* scoped((yield* Dream.Service).operation(args.id, key))), null, 2),
            )
          }),
        }),
      )
      .command(
        effectCmd({
          command: "operate <action>",
          describe: "execute bounded create/update/delete/recreate; recreation discards agent nodes",
          builder: (yargs) =>
            yargs
              .positional("action", {
                choices: ["create", "update", "delete", "recreate"],
                type: "string",
                demandOption: true,
              })
              .option("project-key", { type: "string" })
              .option("idempotency-key", { type: "string", demandOption: true })
              .option("expected-revision", { type: "string" })
              .option("confirm-action", { choices: ["delete", "recreate"], type: "string" })
              .option("confirm-project-key", { type: "string" })
              .option("confirm-revision", { type: "string" })
              .option("resume-operation-id", { type: "string" })
              .option("max-batches", { type: "number", default: 10 })
              .option("max-analysis-calls", { type: "number", default: 200 })
              .option("max-duration-ms", { type: "number", default: 1800000 }),
          handler: Effect.fn("Cli.memory.graph.operate")(function* (args) {
            const projectKey = yield* currentProject(args["project-key"])
            const action = yield* Schema.decodeUnknownEffect(Action)(args.action).pipe(Effect.mapError(error))
            const destructive = action === "delete" || action === "recreate"
            if (destructive && (!args["confirm-action"] || !args["confirm-project-key"] || !args["confirm-revision"]))
              return yield* new CliError({
                message:
                  "delete/recreate requires --confirm-action, --confirm-project-key and --confirm-revision; recreate discards manually inserted nodes",
              })
            const result = yield* scoped(
              (yield* Dream.Service).operate(
                {
                  action,
                  projectKey,
                  idempotencyKey: args["idempotency-key"],
                  expectedRevision: args["expected-revision"],
                  confirmation: destructive
                    ? {
                        action: args["confirm-action"] as Action,
                        projectKey: args["confirm-project-key"]!,
                        revision: args["confirm-revision"]!,
                      }
                    : undefined,
                  resumeOperationID: args["resume-operation-id"],
                  budget: {
                    maxBatches: args["max-batches"],
                    maxAnalysisCalls: args["max-analysis-calls"],
                    maxDurationMs: args["max-duration-ms"],
                  },
                },
                true,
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
const commands = [
  effectCmd({
    command: "query",
    describe: "query contextual memory",
    builder: (yargs) =>
      options(yargs)
        .option("text", { type: "string" })
        .option("source", { type: "string" })
        .option("cursor", { type: "string" })
        .option("limit", { type: "number", default: 50 }),
    handler: Effect.fn("Cli.memory.query")(function* (args) {
      const memory = yield* MemoryAccess.Service
      console.log(
        JSON.stringify(
          yield* scoped(
            memory.query(
              {
                ...(yield* context({ scope: args.scope, projectKey: args["project-key"], session: args.session })),
                text: args.text,
                source: args.source,
                cursor: args.cursor,
                limit: args.limit,
              },
              actor,
            ),
          ),
          null,
          2,
        ),
      )
    }),
  }),
  effectCmd({
    command: "get <id>",
    describe: "read a node and its opaque revision",
    builder: (yargs) => options(yargs).positional("id", { type: "string", demandOption: true }),
    handler: Effect.fn("Cli.memory.get")(function* (args) {
      const memory = yield* MemoryAccess.Service
      console.log(
        JSON.stringify(
          yield* scoped(
            memory.get(
              {
                context: yield* context({ scope: args.scope, projectKey: args["project-key"], session: args.session }),
                id: args.id,
              },
              actor,
            ),
          ),
          null,
          2,
        ),
      )
    }),
  }),
  effectCmd({
    command: "upsert <id>",
    describe: "save reviewed memory with CAS",
    builder: (yargs) =>
      mutation(yargs)
        .positional("id", { type: "string", demandOption: true })
        .option("file", { type: "string", demandOption: true })
        .option("kind", { choices: ["fact", "entity", "decision", "observation"], type: "string", default: "fact" })
        .option("if-absent", { type: "boolean", default: false })
        .option("metadata-file", { type: "string" })
        .option("edges-file", { type: "string" }),
    handler: Effect.fn("Cli.memory.upsert")(function* (args) {
      const memory = yield* MemoryAccess.Service
      const content = yield* Effect.tryPromise({ try: () => Bun.file(args.file).text(), catch: error })
      const metadata = args["metadata-file"]
        ? yield* Effect.tryPromise({ try: () => Bun.file(args["metadata-file"]!).json(), catch: error }).pipe(
            Effect.flatMap(Schema.decodeUnknownEffect(MemoryGraph.MemoryMetadata)),
            Effect.mapError(error),
          )
        : undefined
      const edges = args["edges-file"]
        ? yield* Effect.tryPromise({ try: () => Bun.file(args["edges-file"]!).json(), catch: error }).pipe(
            Effect.flatMap(Schema.decodeUnknownEffect(Schema.Array(MemoryGraph.MemoryEdge))),
            Effect.mapError(error),
          )
        : undefined
      console.log(
        JSON.stringify(
          yield* scoped(
            memory.upsert(
              {
                ref: {
                  context: yield* context({
                    scope: args.scope,
                    projectKey: args["project-key"],
                    session: args.session,
                  }),
                  id: args.id,
                },
                kind: args.kind as MemoryGraph.MemoryNodeKind,
                content,
                metadata,
                edges,
                expectedRevision: args["expected-revision"],
                ifAbsent: args["if-absent"],
                acknowledgeGlobal: args["i-understand-this-is-global"],
              },
              actor,
            ),
          ),
          null,
          2,
        ),
      )
    }),
  }),
  effectCmd({
    command: "delete <id>",
    describe: "delete one contextual node and incident relations",
    builder: (yargs) =>
      mutation(yargs)
        .positional("id", { type: "string", demandOption: true })
        .option("confirm-id", { type: "string", demandOption: true }),
    handler: Effect.fn("Cli.memory.delete")(function* (args) {
      if (args["confirm-id"] !== args.id || !args["expected-revision"])
        return yield* new CliError({ message: "--confirm-id must match and --expected-revision is required" })
      const memory = yield* MemoryAccess.Service
      const ref = {
        context: yield* context({ scope: args.scope, projectKey: args["project-key"], session: args.session }),
        id: args.id,
      }
      console.log(
        JSON.stringify(
          yield* scoped(
            memory.delete(
              ref,
              args["expected-revision"],
              {
                action: "delete",
                ref,
                revision: args["expected-revision"],
                acknowledgeGlobal: args["i-understand-this-is-global"],
              },
              actor,
            ),
          ),
          null,
          2,
        ),
      )
    }),
  }),
  effectCmd({
    command: "traverse <id>",
    describe: "inspect contextual relations",
    builder: (yargs) =>
      options(yargs)
        .positional("id", { type: "string", demandOption: true })
        .option("depth", { type: "number", default: 1 })
        .option("limit", { type: "number", default: 100 }),
    handler: Effect.fn("Cli.memory.traverse")(function* (args) {
      const memory = yield* MemoryAccess.Service
      console.log(
        JSON.stringify(
          yield* scoped(
            memory.traverse(
              {
                context: yield* context({ scope: args.scope, projectKey: args["project-key"], session: args.session }),
                id: args.id,
              },
              { depth: args.depth, limit: args.limit },
              actor,
            ),
          ),
          null,
          2,
        ),
      )
    }),
  }),
  effectCmd({
    command: "suppressions",
    describe: "list operator suppressions",
    builder: (yargs) =>
      options(yargs).option("cursor", { type: "string" }).option("limit", { type: "number", default: 50 }),
    handler: Effect.fn("Cli.memory.suppressions")(function* (args) {
      const memory = yield* MemoryAccess.Service
      console.log(
        JSON.stringify(
          yield* scoped(
            memory.suppressions(
              yield* context({ scope: args.scope, projectKey: args["project-key"], session: args.session }),
              actor,
              { cursor: args.cursor, limit: args.limit },
            ),
          ),
          null,
          2,
        ),
      )
    }),
  }),
  effectCmd({
    command: "restore <id>",
    describe: "restore one Dream suppression",
    builder: (yargs) =>
      mutation(yargs)
        .positional("id", { type: "string", demandOption: true })
        .option("confirm-id", { type: "string", demandOption: true }),
    handler: Effect.fn("Cli.memory.restore")(function* (args) {
      if (args["confirm-id"] !== args.id || !args["expected-revision"])
        return yield* new CliError({ message: "matching --confirm-id and --expected-revision required" })
      const memory = yield* MemoryAccess.Service
      console.log(
        JSON.stringify(
          yield* scoped(
            memory.restore(
              {
                action: "restore",
                ref: {
                  context: yield* context({
                    scope: args.scope,
                    projectKey: args["project-key"],
                    session: args.session,
                  }),
                  id: args.id,
                },
                revision: args["expected-revision"],
                acknowledgeGlobal: args["i-understand-this-is-global"],
              },
              actor,
            ),
          ),
          null,
          2,
        ),
      )
    }),
  }),
  effectCmd({
    command: "status",
    describe: "show effective backend and recall configuration",
    handler: Effect.fn("Cli.memory.status")(function* () {
      const settings = yield* MemoryRuntime.status()
      const memory = yield* MemoryAccess.Service
      const storage = yield* MemoryRuntime.Storage
      const instance = yield* InstanceState.context
      const local = yield* scoped(storage.project(instance.directory))
      const preferences = yield* scoped(local.settings())
      yield* scoped(memory.authorize(yield* context({ scope: "project" }), "memory_retrieve", actor))
      console.log(
        JSON.stringify(
          {
            backend: settings.backend,
            diagnostic: settings.diagnostic,
            recallEnabled: settings.recall.enabled,
            dreamEnabled: preferences.dreamEnabled && !settings.diagnostic,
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
  describe: "inspect and manage contextual declarative memory",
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
      .command(graph)
      .demandCommand(),
  async handler() {},
})
