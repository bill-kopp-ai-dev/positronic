import { Effect } from "effect"
import { McpDocker } from "@positronic/mcp-docker"
import { cmd } from "./cmd"
import { CliError, effectCmd } from "../effect-cmd"

const withCliError = <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, CliError, R> =>
  effect.pipe(Effect.mapError((cause) => new CliError({ message: cause instanceof Error ? cause.message : String(cause) })))

export const PositronicMcpDockerCommand = cmd({
  command: "mcp-docker",
  describe: "manage digest-pinned Docker MCP manifests and project activation",
  builder: (yargs) =>
    yargs
      .command(PositronicMcpRegistryCommand)
      .command(PositronicMcpActivateCommand)
      .command(PositronicMcpDeactivateCommand)
      .command(PositronicMcpPullCommand)
      .command(PositronicMcpUpCommand)
      .command(PositronicMcpDownCommand)
      .command(PositronicMcpLogsCommand)
      .command(PositronicMcpContainersCommand)
      .demandCommand(),
  async handler() {},
})

export const PositronicMcpRegistryCommand = effectCmd({
  command: "registry [query]",
  describe: "list registry manifests or filter by capability hint",
  instance: false,
  builder: (yargs) => yargs.positional("query", { type: "string" }).option("format", { type: "string", choices: ["json", "table"], default: "table" }),
  handler: Effect.fn("Cli.positronic.mcp.registry")(function* (args) {
    const docker = yield* McpDocker.Service
    const manifests = yield* withCliError(args.query ? docker.searchCapabilities(args.query) : docker.list())
    if (args.format === "json") return console.log(JSON.stringify(manifests, null, 2))
    console.log(manifests.map((item) => `${item.id.padEnd(20)} ${item.displayName}\n  ${item.runtime.image}`).join("\n"))
  }),
})

export const PositronicMcpActivateCommand = effectCmd({
  command: "activate <project> <manifest>",
  describe: "activate a registry MCP for one project",
  instance: false,
  builder: (yargs) => yargs.positional("project", { type: "string", demandOption: true }).positional("manifest", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.positronic.mcp.activate")(function* (args) {
    const docker = yield* McpDocker.Service
    const activation = yield* withCliError(docker.activate(args.project, args.manifest))
    console.log(JSON.stringify(activation, null, 2))
  }),
})

export const PositronicMcpDeactivateCommand = effectCmd({
  command: "deactivate <project> <manifest>",
  describe: "remove an MCP from one project context",
  instance: false,
  builder: (yargs) => yargs.positional("project", { type: "string", demandOption: true }).positional("manifest", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.positronic.mcp.deactivate")(function* (args) {
    const docker = yield* McpDocker.Service
    console.log(JSON.stringify(yield* withCliError(docker.deactivate(args.project, args.manifest)), null, 2))
  }),
})

export const PositronicMcpPullCommand = effectCmd({
  command: "pull <manifest>",
  describe: "pull a registered digest-pinned Docker MCP image",
  instance: false,
  builder: (yargs) => yargs.positional("manifest", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.positronic.mcp.pull")(function* (args) {
    const docker = yield* McpDocker.Service
    console.log(JSON.stringify(yield* withCliError(docker.pull(args.manifest)), null, 2))
  }),
})

export const PositronicMcpUpCommand = effectCmd({
  command: "up <manifest>",
  describe: "start a registered Docker MCP container",
  instance: false,
  builder: (yargs) => yargs.positional("manifest", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.positronic.mcp.up")(function* (args) {
    const docker = yield* McpDocker.Service
    console.log(JSON.stringify(yield* withCliError(docker.up(args.manifest)), null, 2))
  }),
})

export const PositronicMcpDownCommand = effectCmd({
  command: "down <container>",
  describe: "stop and remove a broker-owned MCP container",
  instance: false,
  builder: (yargs) => yargs.positional("container", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.positronic.mcp.down")(function* (args) {
    const docker = yield* McpDocker.Service
    yield* withCliError(docker.down(args.container))
  }),
})

export const PositronicMcpLogsCommand = effectCmd({
  command: "logs <container>",
  describe: "show broker-owned MCP container logs",
  instance: false,
  builder: (yargs) => yargs.positional("container", { type: "string", demandOption: true }).option("tail", { type: "number", default: 200 }),
  handler: Effect.fn("Cli.positronic.mcp.logs")(function* (args) {
    const docker = yield* McpDocker.Service
    console.log(yield* withCliError(docker.logs(args.container, args.tail)))
  }),
})

export const PositronicMcpContainersCommand = effectCmd({
  command: "containers",
  describe: "list broker-owned MCP containers",
  instance: false,
  handler: Effect.fn("Cli.positronic.mcp.containers")(function* () {
    const docker = yield* McpDocker.Service
    console.log(JSON.stringify(yield* withCliError(docker.containers()), null, 2))
  }),
})
