import { Effect } from "effect"
import { McpDocker } from "@positronic/mcp-docker"
import { Projects } from "@positronic/projects"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js"
import { cmd } from "./cmd"
import { CliError, effectCmd } from "../effect-cmd"

const withCliError = <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, CliError, R> =>
  effect.pipe(Effect.mapError((cause) => new CliError({ message: cause instanceof Error ? cause.message : String(cause) })))

const managedCall = <A>(run: () => Promise<A>) => Effect.tryPromise({
  try: run,
  catch: (cause) => new CliError({ message: cause instanceof Error ? cause.message : String(cause) }),
})

export const PositronicMcpDockerCommand = cmd({
  command: "mcp-docker",
  describe: "manage digest-pinned Docker MCP manifests and project activation",
  builder: (yargs) =>
    yargs
      .command(PositronicMcpCatalogCommand)
      .command(PositronicMcpServerCommand)
      .command(PositronicMcpProfileCommand)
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

export const PositronicMcpCatalogCommand = cmd({
  command: "catalog",
  describe: "inspect Docker MCP catalogs (read-only)",
  builder: (yargs) => yargs.command(PositronicMcpCatalogListCommand).command(PositronicMcpCatalogShowCommand).command(PositronicMcpCatalogServersCommand).command(PositronicMcpCatalogVerifyCommand).demandCommand(),
  async handler() {},
})

export const PositronicMcpCatalogListCommand = effectCmd({
  command: "list",
  aliases: ["ls"],
  describe: "list installed Docker MCP catalogs",
  instance: false,
  handler: Effect.fn("Cli.positronic.mcp.catalog.list")(function* () {
    const docker = yield* McpDocker.Service
    console.log(yield* withCliError(docker.catalogList()))
  }),
})

export const PositronicMcpCatalogShowCommand = effectCmd({
  command: "show <reference>",
  describe: "show one installed Docker MCP catalog",
  instance: false,
  builder: (yargs) => yargs.positional("reference", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.positronic.mcp.catalog.show")(function* (args) {
    const docker = yield* McpDocker.Service
    console.log(yield* withCliError(docker.catalogShow(args.reference)))
  }),
})

export const PositronicMcpCatalogServersCommand = effectCmd({
  command: "servers <reference>",
  describe: "list servers in an installed Docker MCP catalog",
  instance: false,
  builder: (yargs) => yargs.positional("reference", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.positronic.mcp.catalog.servers")(function* (args) {
    const docker = yield* McpDocker.Service
    console.log(yield* withCliError(docker.catalogServers(args.reference)))
  }),
})

export const PositronicMcpCatalogVerifyCommand = effectCmd({
  command: "verify <reference> <digest>",
  describe: "check an installed catalog against a recorded sha256 content digest",
  instance: false,
  builder: (yargs) => yargs.positional("reference", { type: "string", demandOption: true }).positional("digest", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.positronic.mcp.catalog.verify")(function* (args) {
    const docker = yield* McpDocker.Service
    console.log(JSON.stringify(yield* withCliError(docker.catalogVerify(args.reference, args.digest)), null, 2))
  }),
})

export const PositronicMcpServerCommand = cmd({
  command: "server",
  describe: "manage Positronic MCP servers and inspect legacy Docker catalogs",
  builder: (yargs) => yargs
    .command(PositronicMcpServerInspectCommand)
    .command(PositronicMcpServerListCommand)
    .command(PositronicMcpServerShowCommand)
    .command(PositronicMcpServerInstallCommand)
    .command(PositronicMcpServerActivateCommand)
    .command(PositronicMcpServerDeactivateCommand)
    .command(PositronicMcpServerConfigureCommand)
    .command(PositronicMcpServerAllowCommand)
    .command(PositronicMcpServerRevokeCommand)
    .command(PositronicMcpServerScopeCommand)
    .command(PositronicMcpServerImageCommand)
    .command(PositronicMcpServerMetadataCommand)
    .command(PositronicMcpServerPreviewCommand)
    .command(PositronicMcpServerDiscoverCommand)
    .command(PositronicMcpServerDeleteCommand)
    .command(PositronicMcpServerRestoreCommand)
    .command(PositronicMcpServerPromoteCommand)
    .command(PositronicMcpServerMigrateCommand)
    .command(PositronicMcpServerRollbackCommand)
    .demandCommand(),
  async handler() {},
})

export const PositronicMcpServerInspectCommand = effectCmd({
  command: "inspect <reference> [server]",
  describe: "inspect a managed server, or a legacy Docker catalog server when two arguments are given",
  instance: false,
  builder: (yargs) => yargs.positional("reference", { type: "string", demandOption: true }).positional("server", { type: "string" }).option("project", { type: "string" }),
  handler: Effect.fn("Cli.positronic.mcp.server.inspect")(function* (args) {
    const docker = yield* McpDocker.Service
    if (args.server) return console.log(yield* withCliError(docker.serverInspect(args.reference, args.server)))
    const managed = yield* managedCall(() => docker.managedServers.inspect(args.reference))
    const config = yield* managedCall(() => docker.managedServers.config(args.reference, args.project))
    console.log(JSON.stringify({ server: managed, config }, null, 2))
  }),
})

export const PositronicMcpServerListCommand = effectCmd({
  command: "list",
  describe: "list Positronic MCP installations",
  instance: false,
  handler: Effect.fn("Cli.positronic.mcp.server.list")(function* () {
    const docker = yield* McpDocker.Service
    console.log(JSON.stringify(yield* managedCall(() => docker.managedServers.list()), null, 2))
  }),
})

export const PositronicMcpServerShowCommand = effectCmd({
  command: "show <id>",
  describe: "show installation and global or selected project configuration",
  instance: false,
  builder: (yargs) => yargs.positional("id", { type: "string", demandOption: true }).option("project", { type: "string" }),
  handler: Effect.fn("Cli.positronic.mcp.server.show")(function* (args) {
    const docker = yield* McpDocker.Service
    const server = yield* managedCall(() => docker.managedServers.inspect(args.id))
    const config = yield* managedCall(() => docker.managedServers.config(args.id, args.project))
    console.log(JSON.stringify({ server, config }, null, 2))
  }),
})

export const PositronicMcpServerInstallCommand = effectCmd({
  command: "install-local <id> <image>",
  describe: "install a local Docker image disabled by default",
  instance: false,
  builder: (yargs) => yargs.positional("id", { type: "string", demandOption: true }).positional("image", { type: "string", demandOption: true })
    .option("name", { type: "string" }).option("description", { type: "string", default: "" }).option("version", { type: "string", default: "0.1.0" })
    .option("scope", { choices: ["global", "local"] as const, default: "local" as const }),
  handler: Effect.fn("Cli.positronic.mcp.server.install")(function* (args) {
    const docker = yield* McpDocker.Service
    console.log(JSON.stringify(yield* managedCall(() => docker.managedServers.install({
      id: args.id, displayName: args.name ?? args.id, description: args.description, version: args.version,
      scope: args.scope, source: { type: "local-image", imageId: args.image },
    })), null, 2))
  }),
})

export const PositronicMcpServerActivateCommand = effectCmd({
  command: "activate <id> <revision>",
  describe: "activate an installed server; configuration gates still apply",
  instance: false,
  builder: (yargs) => yargs.positional("id", { type: "string", demandOption: true }).positional("revision", { type: "number", demandOption: true }),
  handler: Effect.fn("Cli.positronic.mcp.server.activate")(function* (args) {
    const docker = yield* McpDocker.Service
    console.log(JSON.stringify(yield* managedCall(() => docker.managedServers.activate(args.id, true, args.revision)), null, 2))
  }),
})

export const PositronicMcpServerDeactivateCommand = effectCmd({
  command: "deactivate <id> <revision>",
  describe: "deactivate an installed server",
  instance: false,
  builder: (yargs) => yargs.positional("id", { type: "string", demandOption: true }).positional("revision", { type: "number", demandOption: true }),
  handler: Effect.fn("Cli.positronic.mcp.server.deactivate")(function* (args) {
    const docker = yield* McpDocker.Service
    console.log(JSON.stringify(yield* managedCall(() => docker.managedServers.activate(args.id, false, args.revision)), null, 2))
  }),
})

export const PositronicMcpServerConfigureCommand = effectCmd({
  command: "configure <id> <revision>",
  describe: "save network, bind mounts and tool allowlist",
  instance: false,
  builder: (yargs) => yargs.positional("id", { type: "string", demandOption: true }).positional("revision", { type: "number", demandOption: true })
    .option("project", { type: "string" }).option("network", { choices: ["none", "bridge", "host"] as const, default: "bridge" as const })
    .option("mount", { type: "array", string: true, default: [] }).option("tools", { type: "string", default: "" }),
  handler: Effect.fn("Cli.positronic.mcp.server.configure")(function* (args) {
    const docker = yield* McpDocker.Service
    const mounts = (args.mount as string[]).map((entry: string) => {
      const [source, target, mode] = entry.split("|")
      if (!source?.startsWith("/") || !target?.startsWith("/") || !["ro", "rw"].includes(mode ?? "")) throw new CliError({ message: "mount format: /source|/target|ro or rw" })
      return { source, target, readonly: mode === "ro" }
    })
    console.log(JSON.stringify(yield* managedCall(() => docker.managedServers.saveConfig(args.id, args.project, {
      network: args.network, mounts, allowedTools: args.tools.split(",").map((tool: string) => tool.trim()).filter(Boolean),
    }, args.revision)), null, 2))
  }),
})

export const PositronicMcpServerAllowCommand = effectCmd({
  command: "allow-project <id> <project> <revision>",
  describe: "allow a registered project to use a local server",
  instance: false,
  builder: (yargs) => yargs.positional("id", { type: "string", demandOption: true }).positional("project", { type: "string", demandOption: true }).positional("revision", { type: "number", demandOption: true }),
  handler: Effect.fn("Cli.positronic.mcp.server.allow")(function* (args) {
    const docker = yield* McpDocker.Service
    const projects = yield* Projects.Service
    yield* projects.restore()
    const project = yield* withCliError(projects.info(args.project))
    console.log(JSON.stringify(yield* managedCall(() => docker.managedServers.allowProject(args.id, { projectKey: project.projectKey, projectRoot: project.projectRoot }, args.revision)), null, 2))
  }),
})

export const PositronicMcpServerRevokeCommand = effectCmd({
  command: "revoke-project <id> <project-key> <revision>",
  describe: "revoke one project's access",
  instance: false,
  builder: (yargs) => yargs.positional("id", { type: "string", demandOption: true }).positional("project-key", { type: "string", demandOption: true }).positional("revision", { type: "number", demandOption: true }),
  handler: Effect.fn("Cli.positronic.mcp.server.revoke")(function* (args) {
    const docker = yield* McpDocker.Service
    console.log(JSON.stringify(yield* managedCall(() => docker.managedServers.revokeProject(args.id, args.projectKey, args.revision)), null, 2))
  }),
})

export const PositronicMcpServerScopeCommand = effectCmd({
  command: "scope <id> <scope> <revision>",
  describe: "switch Global/Local scope; global requires --confirm ID",
  instance: false,
  builder: (yargs) => yargs.positional("id", { type: "string", demandOption: true }).positional("scope", { choices: ["global", "local"] as const, demandOption: true })
    .positional("revision", { type: "number", demandOption: true }).option("confirm", { type: "string" }),
  handler: Effect.fn("Cli.positronic.mcp.server.scope")(function* (args) {
    if (args.scope === "global" && args.confirm !== args.id) return yield* new CliError({ message: "type --confirm <id> to grant global reach" })
    const docker = yield* McpDocker.Service
    console.log(JSON.stringify(yield* managedCall(() => docker.managedServers.scope(args.id, args.scope, args.revision)), null, 2))
  }),
})

export const PositronicMcpServerImageCommand = effectCmd({
  command: "update-image <id> <image> <revision>",
  describe: "pin a new local image ID",
  instance: false,
  builder: (yargs) => yargs.positional("id", { type: "string", demandOption: true }).positional("image", { type: "string", demandOption: true }).positional("revision", { type: "number", demandOption: true }),
  handler: Effect.fn("Cli.positronic.mcp.server.image")(function* (args) {
    const docker = yield* McpDocker.Service
    console.log(JSON.stringify(yield* managedCall(() => docker.managedServers.image(args.id, { type: "local-image", imageId: args.image }, args.revision)), null, 2))
  }),
})

export const PositronicMcpServerMetadataCommand = effectCmd({
  command: "metadata <id> <revision>",
  describe: "edit display name, description or version",
  instance: false,
  builder: (yargs) => yargs.positional("id", { type: "string", demandOption: true }).positional("revision", { type: "number", demandOption: true })
    .option("name", { type: "string" }).option("description", { type: "string" }).option("version", { type: "string" }),
  handler: Effect.fn("Cli.positronic.mcp.server.metadata")(function* (args) {
    const docker = yield* McpDocker.Service
    const current = yield* managedCall(() => docker.managedServers.inspect(args.id))
    console.log(JSON.stringify(yield* managedCall(() => docker.managedServers.metadata(args.id, {
      displayName: args.name ?? current.displayName, description: args.description ?? current.description,
      version: args.version ?? current.version,
    }, args.revision)), null, 2))
  }),
})

export const PositronicMcpServerPreviewCommand = effectCmd({
  command: "preview <id> <project>",
  describe: "show effective local command and tool allowlist for a project",
  instance: false,
  builder: (yargs) => yargs.positional("id", { type: "string", demandOption: true }).positional("project", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.positronic.mcp.server.preview")(function* (args) {
    const docker = yield* McpDocker.Service
    const projects = yield* Projects.Service
    yield* projects.restore()
    const project = yield* withCliError(projects.info(args.project))
    const effective = yield* managedCall(() => docker.managedServers.effective(project.projectRoot))
    console.log(JSON.stringify({ id: args.id, project: project.projectRoot, available: !!effective[args.id], config: effective[args.id] }, null, 2))
  }),
})

export const PositronicMcpServerDiscoverCommand = effectCmd({
  command: "discover <id>",
  describe: "initialize a configured server and list its tools",
  instance: false,
  builder: (yargs) => yargs.positional("id", { type: "string", demandOption: true }).option("project", { type: "string" }),
  handler: Effect.fn("Cli.positronic.mcp.server.discover")(function* (args) {
    const docker = yield* McpDocker.Service
    const command = yield* managedCall(() => docker.managedServers.discoveryCommand(args.id, args.project))
    const tools = yield* managedCall(async () => {
      const client = new Client({ name: "positronic-mcp-inspector", version: "0.1.0" })
      const transport = new StdioClientTransport({ command: command[0]!, args: [...command.slice(1)] })
      try {
        await client.connect(transport)
        return (await client.listTools()).tools.map((tool) => tool.name)
      } finally { await client.close() }
    })
    console.log(JSON.stringify({ tools }, null, 2))
  }),
})

export const PositronicMcpServerDeleteCommand = effectCmd({
  command: "delete <id> <revision>",
  describe: "delete Positronic installation with backup; keeps Docker image and data",
  instance: false,
  builder: (yargs) => yargs.positional("id", { type: "string", demandOption: true }).positional("revision", { type: "number", demandOption: true }).option("confirm", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.positronic.mcp.server.delete")(function* (args) {
    const docker = yield* McpDocker.Service
    console.log(JSON.stringify(yield* managedCall(() => docker.managedServers.delete(args.id, args.revision, args.confirm)), null, 2))
  }),
})

export const PositronicMcpServerRestoreCommand = effectCmd({
  command: "restore <backup>",
  describe: "restore a deleted installation and its configuration from a private backup",
  instance: false,
  builder: (yargs) => yargs.positional("backup", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.positronic.mcp.server.restore")(function* (args) {
    const docker = yield* McpDocker.Service
    console.log(JSON.stringify(yield* managedCall(() => docker.managedServers.restore(args.backup)), null, 2))
  }),
})

export const PositronicMcpServerPromoteCommand = effectCmd({
  command: "promote <id> <revision>",
  describe: "replace legacy v1 activation with validated v2 configuration",
  instance: false,
  builder: (yargs) => yargs.positional("id", { type: "string", demandOption: true }).positional("revision", { type: "number", demandOption: true }).option("confirm", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.positronic.mcp.server.promote")(function* (args) {
    if (args.confirm !== args.id) return yield* new CliError({ message: "type --confirm <id> to promote" })
    const docker = yield* McpDocker.Service
    console.log(JSON.stringify(yield* managedCall(() => docker.managedServers.promote(args.id, args.revision)), null, 2))
  }),
})

export const PositronicMcpServerMigrateCommand = effectCmd({
  command: "migrate",
  describe: "preview or apply v1 to v2 registry migration with backup",
  instance: false,
  builder: (yargs) => yargs.option("apply", { type: "boolean", default: false }),
  handler: Effect.fn("Cli.positronic.mcp.server.migrate")(function* (args) {
    const docker = yield* McpDocker.Service
    console.log(JSON.stringify(yield* managedCall(() => docker.managedServers.migrate(!args.apply)), null, 2))
  }),
})

export const PositronicMcpServerRollbackCommand = effectCmd({
  command: "rollback-migration <backup>",
  describe: "restore the v1 registry and activations before any server promotion",
  instance: false,
  builder: (yargs) => yargs.positional("backup", { type: "string", demandOption: true }).option("confirm", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.positronic.mcp.server.rollback")(function* (args) {
    if (args.confirm !== "ROLLBACK") return yield* new CliError({ message: "type --confirm ROLLBACK" })
    const docker = yield* McpDocker.Service
    console.log(JSON.stringify(yield* managedCall(() => docker.managedServers.rollbackMigration(args.backup)), null, 2))
  }),
})

export const PositronicMcpProfileCommand = cmd({
  command: "profile",
  describe: "inspect and reconcile Docker MCP profiles",
  builder: (yargs) => yargs.command(PositronicMcpProfileListCommand).command(PositronicMcpProfileShowCommand).command(PositronicMcpProfilePreviewCommand).command(PositronicMcpProfileValidateCommand).command(PositronicMcpProfileReconcileCommand).demandCommand(),
  async handler() {},
})

export const PositronicMcpProfileListCommand = effectCmd({
  command: "list",
  aliases: ["ls"],
  describe: "list Docker MCP profiles",
  instance: false,
  handler: Effect.fn("Cli.positronic.mcp.profile.list")(function* () {
    const docker = yield* McpDocker.Service
    console.log(yield* withCliError(docker.profileList()))
  }),
})

export const PositronicMcpProfileShowCommand = effectCmd({
  command: "show <profile>",
  describe: "show one Docker MCP profile",
  instance: false,
  builder: (yargs) => yargs.positional("profile", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.positronic.mcp.profile.show")(function* (args) {
    const docker = yield* McpDocker.Service
    console.log(yield* withCliError(docker.profileShow(args.profile)))
  }),
})

export const PositronicMcpProfilePreviewCommand = effectCmd({
  command: "preview <project>",
  describe: "preview composed Positronic MCP definitions without changing Docker",
  instance: false,
  builder: (yargs) => yargs.positional("project", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.positronic.mcp.profile.preview")(function* (args) {
    const docker = yield* McpDocker.Service
    console.log(JSON.stringify(yield* withCliError(docker.profilePreview(args.project)), null, 2))
  }),
})

export const PositronicMcpProfileValidateCommand = effectCmd({
  command: "validate <project>",
  describe: "compare a project's v2 MCP specification with installed catalog digests, images and tools",
  instance: false,
  builder: (yargs) => yargs.positional("project", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.positronic.mcp.profile.validate")(function* (args) {
    const docker = yield* McpDocker.Service
    console.log(JSON.stringify(yield* withCliError(docker.profileValidate(args.project)), null, 2))
  }),
})

export const PositronicMcpProfileReconcileCommand = effectCmd({
  command: "reconcile <project>",
  describe: "create and verify an immutable Docker MCP profile for a validated project",
  instance: false,
  builder: (yargs) => yargs.positional("project", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.positronic.mcp.profile.reconcile")(function* (args) {
    const docker = yield* McpDocker.Service
    console.log(JSON.stringify(yield* withCliError(docker.profileReconcile(args.project)), null, 2))
  }),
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
