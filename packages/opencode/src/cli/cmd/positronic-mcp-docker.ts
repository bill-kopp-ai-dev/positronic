import { Effect, Schema } from "effect"
import { RuntimePolicySchema } from "@positronic/mcp-docker/runtime-policy-schema"
import { RuntimePolicyAuthorization } from "@positronic/mcp-docker/runtime-policy-authorization"
import { RuntimeClient } from "@positronic/mcp-docker/runtime-client"
import { VcsClient } from "@positronic/mcp-docker/vcs-client"
import { VcsSchema } from "@positronic/mcp-docker/vcs-schema"
import { Diagnostics } from "@positronic/mcp-docker/diagnostics"
import { McpDocker } from "@positronic/mcp-docker"
import type { Mount } from "@positronic/mcp-docker/schema"
import { enabled, request } from "@positronic/mcp-docker/bridge"
import { Projects } from "@positronic/projects"
import { discoverManagedTools } from "@/server/routes/instance/httpapi/mcp-discovery"
import { cmd } from "./cmd"
import { CliError, effectCmd } from "../effect-cmd"

const withCliError = <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, CliError, R> =>
  effect.pipe(
    Effect.mapError((cause) => new CliError({ message: cause instanceof Error ? cause.message : String(cause) })),
  )

const managedCall = <A>(run: () => Promise<A>) =>
  Effect.tryPromise({
    try: run,
    catch: (cause) => {
      const diagnostic =
        cause && typeof cause === "object" && "diagnostic" in cause
          ? Schema.decodeUnknownOption(Diagnostics.Detail)(cause.diagnostic)
          : undefined
      return new CliError({
        message:
          diagnostic?._tag === "Some"
            ? JSON.stringify({ code: RuntimeClient.errorCode(cause), diagnostic: diagnostic.value })
            : cause instanceof Error
              ? cause.message
              : String(cause),
      })
    },
  })

export const PositronicMcpDockerCommand = cmd({
  command: "mcp-docker",
  describe: "manage Docker MCP servers and inspect the PBLabs MCP index",
  builder: (yargs) =>
    yargs
      .command(PositronicMcpIndexCommand)
      .command(PositronicMcpServerCommand)
      .command(PositronicMcpMaintenanceCommand)
      .command(PositronicMcpVcsCommand)
      .command(PositronicMcpPolicyCommand)
      .demandCommand(),
  async handler() {},
})

export const PositronicMcpVcsCommand = effectCmd({
  command: "vcs <action>",
  describe: "publish existing commits through the host's explicit repository and branch grants",
  instance: false,
  builder: (yargs) =>
    yargs
      .strict()
      .positional("action", {
        choices: ["capabilities", "status", "preflight", "publish"] as const,
        demandOption: true,
      })
      .option("project", {
        type: "string",
        describe: "registered project selector; filters capabilities or selects an operation target",
      })
      .option("repository", { type: "string" })
      .option("branch", { type: "string", describe: "branch name or full refs/heads ref" })
      .option("expected-remote", { type: "string", describe: "full observed remote commit OID" })
      .option("commit", { type: "string", describe: "full immutable commit OID to publish" })
      .option("session", { type: "string", describe: "declared originating session; does not grant authority" })
      .option("request-id", { type: "string", describe: "stable identity; reuse exactly after a lost response" })
      .option("job", { type: "string" })
      .option("reconcile", {
        type: "boolean",
        default: false,
        describe: "append a remote observation; never resends publication",
      })
      .option("dry-run", { type: "boolean", default: false }),
  handler: Effect.fn("Cli.positronic.mcp.vcs")(function* (args) {
    const requestJob =
      args.action === "status" && args.session && args.requestId && args.project && args.repository
        ? RuntimePolicyAuthorization.hash([args.project, args.repository, args.session, args.requestId])
        : undefined
    // Historical VCS IDs use JSON array hashing; canonical array encoding is identical.
    const job = args.job ?? requestJob
    if (
      (args.dryRun && args.action !== "publish") ||
      (args.reconcile && (args.action !== "status" || !job)) ||
      (args.job && args.action !== "status")
    )
      return yield* new CliError({ message: "Use --dry-run only with publish, and --job/--reconcile only with status" })
    if (
      (args.action === "capabilities" && (args.repository || args.branch)) ||
      (args.job && (args.project || args.repository || args.branch))
    )
      return yield* new CliError({
        message: "Repository and branch selectors are only valid for remote status and publish",
      })
    if (
      args.action !== "publish" &&
      args.action !== "preflight" &&
      (args.expectedRemote || args.commit || ((args.session || args.requestId) && !requestJob))
    )
      return yield* new CliError({ message: "Commit, expected OID and request identity are only valid for publish" })
    if (args.action === "preflight" && (args.session || args.requestId))
      return yield* new CliError({ message: "preflight does not accept a session or request identity" })
    if (!enabled()) return yield* new CliError({ message: "VCS: executor-unavailable; configure the OCI host bridge" })
    if (args.action === "capabilities") {
      const capabilities = yield* managedCall(() =>
        request<{ repositories: { project: string }[] }>("vcs-capabilities"),
      )
      console.log(
        JSON.stringify(
          args.project
            ? {
                ...capabilities,
                repositories: capabilities.repositories.filter((repository) => repository.project === args.project),
              }
            : capabilities,
          null,
          2,
        ),
      )
      return
    }
    if (args.action === "status" && job) {
      console.log(
        JSON.stringify(
          yield* managedCall(() => request(args.reconcile ? "vcs-reconcile" : "vcs-status", [job])),
          null,
          2,
        ),
      )
      return
    }
    if (!args.project || !args.repository || !args.branch)
      return yield* new CliError({ message: "Supply --project, --repository and --branch (or status --job)" })
    const selection = {
      version: 1,
      project: args.project,
      repository: args.repository,
      ref: args.branch.startsWith("refs/") ? args.branch : `refs/heads/${args.branch}`,
    }
    if (args.action === "status") {
      console.log(JSON.stringify(yield* managedCall(() => request("vcs-observe", [selection])), null, 2))
      return
    }
    if (args.action === "preflight") {
      const parsed = Schema.decodeUnknownOption(VcsSchema.Preflight)({
        ...selection,
        expectedRemoteOid: args.expectedRemote,
        targetOid: args.commit,
      })
      if (parsed._tag === "None")
        return yield* new CliError({ message: "preflight requires valid --expected-remote and --commit OIDs" })
      console.log(JSON.stringify(yield* managedCall(() => VcsClient.preflight(parsed.value)), null, 2))
      return
    }
    if (!args.expectedRemote || !args.commit || !args.session || !args.requestId)
      return yield* new CliError({
        message: "publish requires --expected-remote, --commit, --session and --request-id",
      })
    console.log(
      JSON.stringify(
        yield* managedCall(() =>
          request(args.dryRun ? "vcs-dry-run" : "vcs-publish", [
            {
              ...selection,
              expectedRemoteOid: args.expectedRemote,
              targetOid: args.commit,
              sessionID: args.session,
              requestId: args.requestId,
            },
          ]),
        ),
        null,
        2,
      ),
    )
  }),
})

export const PositronicMcpMaintenanceCommand = effectCmd({
  command: "maintenance <action> [job]",
  describe: "run host-authorized OCI image maintenance jobs; never forwards shell or Docker argv",
  instance: false,
  builder: (yargs) =>
    yargs
      .positional("action", {
        choices: ["capabilities", "submit", "scan", "status", "cancel", "authorize", "remove"] as const,
        demandOption: true,
      })
      .positional("job", { type: "string" })
      .option("project", {
        type: "string",
        describe: "registered project selector; filters capabilities or selects an operation target",
      })
      .option("recipe", { type: "string" })
      .option("image-id", { type: "string", describe: "immutable sha256 image ID for a registered project scan" })
      .option("session", {
        type: "string",
        describe: "originating session for the audit receipt; host recipe grants remain authoritative",
      })
      .option("request-id", { type: "string", describe: "stable operation identity; reuse after timeout" })
      .option("directory", { type: "string", default: process.cwd() }),
  handler: Effect.fn("Cli.positronic.mcp.maintenance")(function* (args) {
    if (args.action === "submit" && (!args.project || !args.recipe || !args.session || !args.requestId))
      return yield* new CliError({ message: "submit requires --project, --recipe, --session and --request-id" })
    if (args.action === "scan" && (!args.project || !args.recipe || !args.imageId || !args.session || !args.requestId))
      return yield* new CliError({
        message: "scan requires --project, --recipe, --image-id, --session and --request-id",
      })
    if (args.action !== "capabilities" && args.action !== "submit" && args.action !== "scan" && !args.job)
      return yield* new CliError({ message: "Supply the job ID returned by submit" })
    if (!enabled())
      return yield* new CliError({
        message: "MCP maintenance: executor-unavailable; this operation requires the configured OCI host bridge",
      })
    if (args.action === "capabilities") {
      const capabilities = yield* managedCall(() =>
        request<{
          maintenance: { recipes: { project: string }[] } | null
          vcs: { repositories: { project: string }[] } | null
        }>("capabilities"),
      )
      console.log(
        JSON.stringify(
          args.project
            ? {
                ...capabilities,
                maintenance: capabilities.maintenance
                  ? {
                      ...capabilities.maintenance,
                      recipes: capabilities.maintenance.recipes.filter((recipe) => recipe.project === args.project),
                    }
                  : capabilities.maintenance,
                vcs: capabilities.vcs
                  ? {
                      ...capabilities.vcs,
                      repositories: capabilities.vcs.repositories.filter(
                        (repository) => repository.project === args.project,
                      ),
                    }
                  : capabilities.vcs,
              }
            : capabilities,
          null,
          2,
        ),
      )
      return
    }
    if (args.action === "submit") {
      console.log(
        JSON.stringify(
          yield* managedCall(() =>
            request("maintenance-submit", [
              {
                project: args.project,
                recipe: args.recipe,
                sessionID: args.session,
                requestId: args.requestId,
                directory: args.directory,
              },
            ]),
          ),
          null,
          2,
        ),
      )
      return
    }
    if (args.action === "scan") {
      console.log(
        JSON.stringify(
          yield* managedCall(() =>
            request("maintenance-scan", [
              {
                project: args.project,
                recipe: args.recipe,
                imageId: args.imageId,
                sessionID: args.session,
                requestId: args.requestId,
              },
            ]),
          ),
          null,
          2,
        ),
      )
      return
    }
    console.log(JSON.stringify(yield* managedCall(() => request(`maintenance-${args.action}`, [args.job])), null, 2))
  }),
})

export const PositronicMcpIndexCommand = cmd({
  command: "index",
  describe: "inspect the curated PBLabs MCP index (read-only)",
  builder: (yargs) =>
    yargs
      .command(PositronicMcpIndexListCommand)
      .command(PositronicMcpIndexShowCommand)
      .command(PositronicMcpIndexSnapshotCommand)
      .command(PositronicMcpIndexVerifyCommand)
      .command(PositronicMcpIndexLockCommand)
      .demandCommand(),
  async handler() {},
})

export const PositronicMcpIndexListCommand = effectCmd({
  command: "list",
  aliases: ["ls"],
  describe: "list the MCP apps published in the PBLabs index",
  instance: false,
  handler: Effect.fn("Cli.positronic.mcp.index.list")(function* () {
    const docker = yield* McpDocker.Service
    console.log(JSON.stringify(yield* withCliError(docker.indexApps()), null, 2))
  }),
})

export const PositronicMcpIndexShowCommand = effectCmd({
  command: "show <id>",
  describe: "show one MCP app published in the PBLabs index",
  instance: false,
  builder: (yargs) => yargs.positional("id", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.positronic.mcp.index.show")(function* (args) {
    const docker = yield* McpDocker.Service
    console.log(JSON.stringify(yield* withCliError(docker.indexApp(args.id)), null, 2))
  }),
})

export const PositronicMcpIndexSnapshotCommand = effectCmd({
  command: "snapshot",
  describe: "print the pinned snapshot of the PBLabs index",
  instance: false,
  handler: Effect.fn("Cli.positronic.mcp.index.snapshot")(function* () {
    const docker = yield* McpDocker.Service
    console.log(JSON.stringify(yield* withCliError(docker.indexSnapshot()), null, 2))
  }),
})

export const PositronicMcpIndexLockCommand = effectCmd({
  command: "lock",
  describe: "generate capabilities.lock from the pinned approved index; never pulls images",
  instance: false,
  handler: Effect.fn("Cli.positronic.mcp.index.lock")(function* () {
    const docker = yield* McpDocker.Service
    console.log(JSON.stringify(yield* withCliError(docker.indexLock()), null, 2))
  }),
})

export const PositronicMcpIndexVerifyCommand = effectCmd({
  command: "verify <id> <digest>",
  describe: "check an indexed app against a recorded sha256 metadata digest",
  instance: false,
  builder: (yargs) =>
    yargs
      .positional("id", { type: "string", demandOption: true })
      .positional("digest", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.positronic.mcp.index.verify")(function* (args) {
    const docker = yield* McpDocker.Service
    console.log(JSON.stringify(yield* withCliError(docker.indexVerify(args.id, args.digest)), null, 2))
  }),
})

export const PositronicMcpServerCommand = cmd({
  command: "server",
  describe: "manage Positronic MCP servers",
  builder: (yargs) =>
    yargs
      .command(PositronicMcpServerInspectCommand)
      .command(PositronicMcpServerListCommand)
      .command(PositronicMcpServerShowCommand)
      .command(PositronicMcpServerInstallCommand)
      .command(PositronicMcpServerLocalImagesCommand)
      .command(PositronicMcpServerAuthorizeLocalCommand)
      .command(PositronicMcpServerRevokeLocalCommand)
      .command(PositronicMcpServerInstallIndexCommand)
      .command(PositronicMcpServerAcquireCommand)
      .command(PositronicMcpServerActivateCommand)
      .command(PositronicMcpServerDeactivateCommand)
      .command(PositronicMcpServerConfigureCommand)
      .command(PositronicMcpServerProjectsCommand)
      .command(PositronicMcpServerScopeCommand)
      .command(PositronicMcpServerRecoverTransitionCommand)
      .command(PositronicMcpServerImageCommand)
      .command(PositronicMcpServerMetadataCommand)
      .command(PositronicMcpServerPreviewCommand)
      .command(PositronicMcpServerDiscoverCommand)
      .command(PositronicMcpServerRecoverRunsCommand)
      .command(PositronicMcpServerDeleteCommand)
      .command(PositronicMcpServerRestoreCommand)
      .command(PositronicMcpServerRepairRegistryCommand)
      .demandCommand(),
  async handler() {},
})

export const PositronicMcpServerRepairRegistryCommand = effectCmd({
  command: "repair-registry",
  describe: "inspect or repair a corrupt managed MCP registry",
  instance: false,
  builder: (yargs) => yargs
    .option("strategy", { choices: ["list", "discard", "rebuild"] as const, default: "list" as const })
    .option("confirm", { type: "string", describe: "required for discard or rebuild: repair-registry" }),
  handler: Effect.fn("Cli.positronic.mcp.server.repairRegistry")(function* (args) {
    const docker = yield* McpDocker.Service
    console.log(JSON.stringify(yield* managedCall(() => docker.managedServers.repairRegistry(args.strategy, args.confirm)), null, 2))
  }),
})

export const PositronicMcpServerInspectCommand = effectCmd({
  command: "inspect <reference>",
  describe: "inspect a managed MCP server and its redacted configuration",
  instance: false,
  builder: (yargs) =>
    yargs.positional("reference", { type: "string", demandOption: true }).option("project", { type: "string" }),
  handler: Effect.fn("Cli.positronic.mcp.server.inspect")(function* (args) {
    const docker = yield* McpDocker.Service
    const managed = yield* managedCall(() => docker.managedServers.inspect(args.reference))
    const config = yield* managedCall(async () => {
      const value = await docker.managedServers.config(args.reference, args.project)
      return value ? McpDocker.Managed.redactConfig(value) : undefined
    })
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
  builder: (yargs) =>
    yargs.positional("id", { type: "string", demandOption: true }).option("project", { type: "string" }),
  handler: Effect.fn("Cli.positronic.mcp.server.show")(function* (args) {
    const docker = yield* McpDocker.Service
    const server = yield* managedCall(() => docker.managedServers.inspect(args.id))
    const config = yield* managedCall(async () => {
      const value = await docker.managedServers.config(args.id, args.project)
      return value ? McpDocker.Managed.redactConfig(value) : undefined
    })
    console.log(JSON.stringify({ server, config }, null, 2))
  }),
})

export const PositronicMcpServerLocalImagesCommand = effectCmd({
  command: "local-images",
  describe: "list explicitly authorized local image IDs and the authorization revision",
  instance: false,
  handler: Effect.fn("Cli.positronic.mcp.server.localImages")(function* () {
    const docker = yield* McpDocker.Service
    console.log(JSON.stringify(yield* managedCall(() => docker.managedServers.localImageAuthorizations()), null, 2))
  }),
})

export const PositronicMcpServerAuthorizeLocalCommand = effectCmd({
  command: "authorize-local <image> <revision>",
  describe: "authorize one full local Docker image ID at the current authorization revision",
  instance: false,
  builder: (yargs) =>
    yargs
      .positional("image", { type: "string", demandOption: true })
      .positional("revision", { type: "number", demandOption: true }),
  handler: Effect.fn("Cli.positronic.mcp.server.authorizeLocal")(function* (args) {
    const docker = yield* McpDocker.Service
    console.log(
      JSON.stringify(
        yield* managedCall(() => docker.managedServers.authorizeLocalImage(args.image, args.revision)),
        null,
        2,
      ),
    )
  }),
})

export const PositronicMcpServerRevokeLocalCommand = effectCmd({
  command: "revoke-local <image> <revision>",
  describe: "revoke one local image ID for subsequent activation, discovery and calls",
  instance: false,
  builder: (yargs) =>
    yargs
      .positional("image", { type: "string", demandOption: true })
      .positional("revision", { type: "number", demandOption: true }),
  handler: Effect.fn("Cli.positronic.mcp.server.revokeLocal")(function* (args) {
    const docker = yield* McpDocker.Service
    console.log(
      JSON.stringify(
        yield* managedCall(() => docker.managedServers.revokeLocalImage(args.image, args.revision)),
        null,
        2,
      ),
    )
  }),
})

export const PositronicMcpServerInstallCommand = effectCmd({
  command: "install-local <id> <image>",
  describe: "install a local Docker image disabled by default",
  instance: false,
  builder: (yargs) =>
    yargs
      .positional("id", { type: "string", demandOption: true })
      .positional("image", { type: "string", demandOption: true })
      .option("name", { type: "string" })
      .option("description", { type: "string", default: "" })
      .option("version", { type: "string", default: "0.1.0" })
      .option("scope", { choices: ["global", "local"] as const, default: "local" as const }),
  handler: Effect.fn("Cli.positronic.mcp.server.install")(function* (args) {
    const docker = yield* McpDocker.Service
    console.log(
      JSON.stringify(
        yield* managedCall(() =>
          docker.managedServers.install({
            id: args.id,
            displayName: args.name ?? args.id,
            description: args.description,
            version: args.version,
            scope: args.scope,
            source: { type: "local-image", imageId: args.image },
          }),
        ),
        null,
        2,
      ),
    )
  }),
})

export const PositronicMcpServerAcquireCommand = effectCmd({
  command: "acquire <app>",
  describe: "pull the exact OCI digest authorized by capabilities.lock",
  instance: false,
  builder: (yargs) => yargs.positional("app", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.positronic.mcp.server.acquire")(function* (args) {
    const docker = yield* McpDocker.Service
    console.log(JSON.stringify(yield* managedCall(() => docker.managedServers.acquire(args.app)), null, 2))
  }),
})

export const PositronicMcpServerInstallIndexCommand = effectCmd({
  command: "install-index <id> <app>",
  describe: "install an acquired approved OCI digest from capabilities.lock, initially disabled",
  instance: false,
  builder: (yargs) =>
    yargs
      .positional("id", { type: "string", demandOption: true })
      .positional("app", { type: "string", demandOption: true })
      .option("scope", { choices: ["global", "local"] as const, default: "local" as const }),
  handler: Effect.fn("Cli.positronic.mcp.server.installIndex")(function* (args) {
    const docker = yield* McpDocker.Service
    console.log(
      JSON.stringify(
        yield* managedCall(async () => {
          const lock = await docker.managedServers.capabilitiesLock()
          const app = lock.apps.find((app) => app.id === args.app)
          if (!app) throw new CliError({ message: "MCP app is not authorized in capabilities.lock" })
          return docker.managedServers.install({
            id: args.id,
            displayName: args.app,
            description: "",
            version: app.version,
            scope: args.scope,
            source: { type: "pinned-image", reference: app.repositoryDigest },
          })
        }),
        null,
        2,
      ),
    )
  }),
})

export const PositronicMcpServerActivateCommand = effectCmd({
  command: "activate <id> <revision>",
  describe: "activate an installed server; configuration gates still apply",
  instance: false,
  builder: (yargs) =>
    yargs
      .positional("id", { type: "string", demandOption: true })
      .positional("revision", { type: "number", demandOption: true }),
  handler: Effect.fn("Cli.positronic.mcp.server.activate")(function* (args) {
    const docker = yield* McpDocker.Service
    console.log(
      JSON.stringify(yield* managedCall(() => docker.managedServers.activate(args.id, true, args.revision)), null, 2),
    )
  }),
})

export const PositronicMcpServerDeactivateCommand = effectCmd({
  command: "deactivate <id> <revision>",
  describe: "deactivate an installed server",
  instance: false,
  builder: (yargs) =>
    yargs
      .positional("id", { type: "string", demandOption: true })
      .positional("revision", { type: "number", demandOption: true }),
  handler: Effect.fn("Cli.positronic.mcp.server.deactivate")(function* (args) {
    const docker = yield* McpDocker.Service
    console.log(
      JSON.stringify(yield* managedCall(() => docker.managedServers.activate(args.id, false, args.revision)), null, 2),
    )
  }),
})

export const PositronicMcpServerConfigureCommand = effectCmd({
  command: "configure <id> <revision>",
  describe: "save network, bind mounts, secret-file references and tool allowlist",
  instance: false,
  builder: (yargs) =>
    yargs
      .positional("id", { type: "string", demandOption: true })
      .positional("revision", { type: "number", demandOption: true })
      .option("project", { type: "string" })
      .option("network", { choices: ["none", "bridge"] as const, default: "none" as const })
      .option("request-policy", {
        type: "string",
        describe: "JSON file with discovery/read/tool deadlines and per-tool overrides",
      })
      .option("permissions", {
        type: "string",
        describe: "JSON file with resource/template/prompt allowlists; omitted lists allow all",
      })
      .option("resources", {
        type: "string",
        describe: "JSON file with per-container memoryMiB, cpus, cpuShares, pidsLimit and readOnly",
      })
      .option("env", { type: "array", string: true, default: [] })
      .option("secret-file", {
        type: "array",
        string: true,
        default: [],
        describe: "mount an existing host secret file read-only: ENV_NAME=/absolute/path",
      })
      .option("mount", { type: "array", string: true, default: [] })
      .option("tools", { type: "string", default: "" }),
  handler: Effect.fn("Cli.positronic.mcp.server.configure")(function* (args) {
    const docker = yield* McpDocker.Service
    const mounts: Mount[] = (args.mount as string[]).map((entry: string) => {
      const [source, target, mode] = entry.split("|")
      if (!source?.startsWith("/") || !target?.startsWith("/") || !["ro", "rw"].includes(mode ?? ""))
        throw new CliError({ message: "mount format: /source|/target|ro or rw" })
      return { source, target, readonly: mode === "ro" }
    })
    for (const entry of args.secretFile as string[]) {
      const index = entry.indexOf("=")
      if (index < 1) throw new CliError({ message: "secret-file format: ENV_NAME=/absolute/path" })
      const name = entry.slice(0, index)
      const source = entry.slice(index + 1)
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) || !source.startsWith("/")) {
        throw new CliError({ message: "secret-file format: ENV_NAME=/absolute/path" })
      }
      mounts.push({ source, target: `/app/.secrets/${name.toLowerCase()}`, readonly: true, kind: "secret", name })
    }
    const env = Object.fromEntries(
      (args.env as string[]).map((entry: string) => {
        const index = entry.indexOf("=")
        if (index < 1) throw new CliError({ message: "env format: NAME=value" })
        return [entry.slice(0, index), entry.slice(index + 1)]
      }),
    )
    console.log(
      JSON.stringify(
        yield* managedCall(async () =>
          McpDocker.Managed.redactConfig(
            await docker.managedServers.saveConfig(
              args.id,
              args.project,
              {
                network: args.network,
                mounts,
                env: Object.keys(env).length ? env : undefined,
                requestPolicy: args.requestPolicy ? await Bun.file(args.requestPolicy).json() : undefined,
                permissions: args.permissions ? await Bun.file(args.permissions).json() : undefined,
                resources: args.resources ? await Bun.file(args.resources).json() : undefined,
                allowedTools: args.tools
                  .split(",")
                  .map((tool: string) => tool.trim())
                  .filter(Boolean),
              },
              args.revision,
            ),
          ),
        ),
        null,
        2,
      ),
    )
  }),
})

export const PositronicMcpServerScopeCommand = effectCmd({
  command: "scope <id> <scope> <revision>",
  describe: "preview or apply a coordinated Global/Local transition",
  instance: false,
  builder: (yargs) =>
    yargs
      .positional("id", { type: "string", demandOption: true })
      .positional("scope", { choices: ["global", "local"] as const, demandOption: true })
      .positional("revision", { type: "number", demandOption: true })
      .option("project", { type: "array", string: true, default: [] })
      .option("source-project", { type: "string" })
      .option("reuse-mounts", { type: "boolean", default: false })
      .option("activate", { type: "boolean" })
      .option("draft", { type: "boolean", default: false })
      .option("preview-token", { type: "string" })
      .option("idempotency-key", { type: "string" })
      .option("confirm", { type: "string" }),
  handler: Effect.fn("Cli.positronic.mcp.server.scope")(function* (args) {
    const docker = yield* McpDocker.Service
    const projects = yield* Projects.Service
    yield* projects.restore()
    const current = yield* managedCall(() => docker.managedServers.inspect(args.id))
    const selected = yield* Effect.forEach(args.project as string[], (key) => withCliError(projects.info(key)))
    const mountDecisions = args.reuseMounts
      ? Object.fromEntries(
          (args.scope === "global" ? ["global"] : selected.map((item) => item.projectKey)).map((key) => [
            key,
            "reuse" as const,
          ]),
        )
      : undefined
    const proposal = {
      id: args.id,
      targetScope: args.scope,
      expectedServerRevision: args.revision,
      projects: selected.map((item) => ({ projectKey: item.projectKey, projectRoot: item.projectRoot })),
      sourceProjectKey: args.sourceProject,
      mountDecisions,
      activateWhenReady: args.activate ?? current.activated,
      saveDisabledDraft: args.draft,
    }
    const preview = yield* managedCall(async () =>
      McpDocker.Managed.redactTransitionPreview(await docker.managedServers.previewTransition(proposal)),
    )
    if (!args.previewToken) {
      console.log(JSON.stringify(preview, null, 2))
      return
    }
    if (!args.idempotencyKey)
      return yield* new CliError({ message: "--idempotency-key is required to apply a preview" })
    console.log(
      JSON.stringify(
        yield* managedCall(() =>
          docker.managedServers.applyTransition(
            preview.proposal,
            args.previewToken!,
            args.idempotencyKey!,
            args.confirm,
          ),
        ),
        null,
        2,
      ),
    )
  }),
})

export const PositronicMcpServerProjectsCommand = effectCmd({
  command: "projects <id> <revision>",
  describe: "preview or apply the full set of allowed local projects",
  instance: false,
  builder: (yargs) =>
    yargs
      .positional("id", { type: "string", demandOption: true })
      .positional("revision", { type: "number", demandOption: true })
      .option("project", { type: "array", string: true, default: [] })
      .option("source-project", { type: "string" })
      .option("reuse-mounts", { type: "boolean", default: false })
      .option("activate", { type: "boolean" })
      .option("draft", { type: "boolean", default: false })
      .option("preview-token", { type: "string" })
      .option("idempotency-key", { type: "string" }),
  handler: Effect.fn("Cli.positronic.mcp.server.projects")(function* (args) {
    const docker = yield* McpDocker.Service
    const projects = yield* Projects.Service
    yield* projects.restore()
    const current = yield* managedCall(() => docker.managedServers.inspect(args.id))
    if (current.scope !== "local") return yield* new CliError({ message: "Server must already be Local" })
    const selected = yield* Effect.forEach(args.project as string[], (key) => withCliError(projects.info(key)))
    const mountDecisions = args.reuseMounts
      ? Object.fromEntries(selected.map((item) => [item.projectKey, "reuse" as const]))
      : undefined
    const proposal = {
      id: args.id,
      targetScope: "local" as const,
      expectedServerRevision: args.revision,
      projects: selected.map((item) => ({ projectKey: item.projectKey, projectRoot: item.projectRoot })),
      sourceProjectKey: args.sourceProject,
      mountDecisions,
      activateWhenReady: args.activate ?? current.activated,
      saveDisabledDraft: args.draft,
    }
    const preview = yield* managedCall(async () =>
      McpDocker.Managed.redactTransitionPreview(await docker.managedServers.previewTransition(proposal)),
    )
    if (!args.previewToken) {
      console.log(JSON.stringify(preview, null, 2))
      return
    }
    if (!args.idempotencyKey)
      return yield* new CliError({ message: "--idempotency-key is required to apply a preview" })
    console.log(
      JSON.stringify(
        yield* managedCall(() =>
          docker.managedServers.applyTransition(preview.proposal, args.previewToken!, args.idempotencyKey!),
        ),
        null,
        2,
      ),
    )
  }),
})

export const PositronicMcpServerRecoverTransitionCommand = effectCmd({
  command: "recover-transition <id> <backup> <revision>",
  describe: "restore a private transition snapshot after explicit review",
  instance: false,
  builder: (yargs) =>
    yargs
      .positional("id", { type: "string", demandOption: true })
      .positional("backup", { type: "string", demandOption: true })
      .positional("revision", { type: "number", demandOption: true })
      .option("confirm", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.positronic.mcp.server.recover-transition")(function* (args) {
    const docker = yield* McpDocker.Service
    console.log(
      JSON.stringify(
        yield* managedCall(() =>
          docker.managedServers.recoverTransition(args.id, args.backup, args.revision, args.confirm),
        ),
        null,
        2,
      ),
    )
  }),
})

export const PositronicMcpServerImageCommand = effectCmd({
  command: "update-image <id> <image> <revision>",
  describe: "pin an authorized local image ID or exact OCI repository digest",
  instance: false,
  builder: (yargs) =>
    yargs
      .positional("id", { type: "string", demandOption: true })
      .positional("image", { type: "string", demandOption: true })
      .positional("revision", { type: "number", demandOption: true }),
  handler: Effect.fn("Cli.positronic.mcp.server.image")(function* (args) {
    const docker = yield* McpDocker.Service
    console.log(
      JSON.stringify(
        yield* managedCall(() =>
          docker.managedServers.image(
            args.id,
            args.image.includes("@sha256:")
              ? { type: "pinned-image", reference: args.image }
              : { type: "local-image", imageId: args.image },
            args.revision,
          ),
        ),
        null,
        2,
      ),
    )
  }),
})

export const PositronicMcpServerMetadataCommand = effectCmd({
  command: "metadata <id> <revision>",
  describe: "edit display name, description or version",
  instance: false,
  builder: (yargs) =>
    yargs
      .positional("id", { type: "string", demandOption: true })
      .positional("revision", { type: "number", demandOption: true })
      .option("name", { type: "string" })
      .option("description", { type: "string" })
      // "version" is a reserved yargs key and the root command already owns it:
      // the global handler consumed the value and the subcommand received
      // `false`, which the manager would have written into the registry.
      .option("server-version", { type: "string" }),
  handler: Effect.fn("Cli.positronic.mcp.server.metadata")(function* (args) {
    const docker = yield* McpDocker.Service
    if (process.argv.some((value) => value === "--version" || value.startsWith("--version=")))
      throw new CliError({ message: "use --server-version to set the managed server version" })
    if (args.serverVersion !== undefined && typeof args.serverVersion !== "string")
      throw new CliError({ message: "metadata version must be a string" })
    const current = yield* managedCall(() => docker.managedServers.inspect(args.id))
    console.log(
      JSON.stringify(
        yield* managedCall(() =>
          docker.managedServers.metadata(
            args.id,
            {
              displayName: args.name ?? current.displayName,
              description: args.description ?? current.description,
              version: args.serverVersion ?? current.version,
            },
            args.revision,
          ),
        ),
        null,
        2,
      ),
    )
  }),
})

export const PositronicMcpServerPreviewCommand = effectCmd({
  command: "preview <id> <project>",
  describe: "show effective local command and tool allowlist for a project",
  instance: false,
  builder: (yargs) =>
    yargs
      .positional("id", { type: "string", demandOption: true })
      .positional("project", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.positronic.mcp.server.preview")(function* (args) {
    const docker = yield* McpDocker.Service
    const projects = yield* Projects.Service
    yield* projects.restore()
    const project = yield* withCliError(projects.info(args.project))
    const effective = yield* managedCall(() => docker.managedServers.effective(project.projectRoot))
    console.log(
      JSON.stringify(
        { id: args.id, project: project.projectRoot, available: !!effective[args.id], config: effective[args.id] },
        null,
        2,
      ),
    )
  }),
})

export const PositronicMcpServerDiscoverCommand = effectCmd({
  command: "discover <id>",
  describe: "initialize a configured server and list its tools",
  instance: false,
  builder: (yargs) =>
    yargs.positional("id", { type: "string", demandOption: true }).option("project", { type: "string" }),
  handler: Effect.fn("Cli.positronic.mcp.server.discover")(function* (args) {
    const docker = yield* McpDocker.Service
    const command = yield* managedCall(() => docker.managedServers.discoveryCommand(args.id, args.project))
    const result = yield* managedCall(() => discoverManagedTools(command, docker.managedServers))
    if (result.error) return yield* new CliError({ message: result.error })
    console.log(JSON.stringify({ tools: result.tools.map((tool) => tool.name) }, null, 2))
  }),
})

export const PositronicMcpServerRecoverRunsCommand = effectCmd({
  command: "recover-runs",
  describe: "reconcile owned MCP containers after a dead process; preserve live owners",
  instance: false,
  handler: Effect.fn("Cli.positronic.mcp.server.recoverRuns")(function* () {
    const docker = yield* McpDocker.Service
    console.log(JSON.stringify(yield* managedCall(() => docker.managedServers.recoverExecutions()), null, 2))
  }),
})

export const PositronicMcpServerDeleteCommand = effectCmd({
  command: "delete <id> <revision>",
  describe: "delete Positronic installation with backup; keeps Docker image and data",
  instance: false,
  builder: (yargs) =>
    yargs
      .positional("id", { type: "string", demandOption: true })
      .positional("revision", { type: "number", demandOption: true })
      .option("confirm", { type: "string", demandOption: true }),
  handler: Effect.fn("Cli.positronic.mcp.server.delete")(function* (args) {
    const docker = yield* McpDocker.Service
    console.log(
      JSON.stringify(
        yield* managedCall(() => docker.managedServers.delete(args.id, args.revision, args.confirm)),
        null,
        2,
      ),
    )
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

export const PositronicMcpPolicyCommand = effectCmd({
  command: "policy <action>",
  describe: "query and change executor policy using the same scoped session authorization as native tools",
  instance: false,
  builder: (yargs) =>
    yargs
      .strict()
      .positional("action", { choices: ["get", "update", "status"] as const, demandOption: true })
      .option("authorization", {
        type: "string",
        demandOption: true,
        describe: "exact-payload signed envelope file, or - for stdin; issued by trusted session permission adapter",
      })
      .option("family", { choices: ["maintenance", "vcs"] as const })
      .option("scope", { choices: ["project", "defaults"] as const })
      .option("project", { type: "string" })
      .option("target", { type: "string", describe: "recipe or repository identity" })
      .option("expected-revision", { type: "string" })
      .option("request-id", { type: "string" }),
  handler: Effect.fn("Cli.positronic.mcp.policy")(function* (args) {
    const text = yield* managedCall(() =>
      args.authorization === "-" ? Bun.stdin.text() : Bun.file(args.authorization).text(),
    )
    if (text.length > 64 * 1024) return yield* new CliError({ message: "Runtime policy: invalid-request" })
    const json = Schema.decodeUnknownOption(Schema.UnknownFromJsonString)(text)
    const envelope = Schema.decodeUnknownOption(RuntimePolicySchema.Envelope)(
      json._tag === "Some" ? json.value : undefined,
    )
    if (envelope._tag === "None")
      return yield* new CliError({ message: "Runtime policy: policy-denied; a session flag is not authorization" })
    const parsed =
      args.action === "get"
        ? Schema.decodeUnknownOption(RuntimePolicySchema.Selection)(envelope.value.input)
        : args.action === "update"
          ? Schema.decodeUnknownOption(RuntimePolicySchema.Update)(envelope.value.input)
          : Schema.decodeUnknownOption(RuntimePolicySchema.Operation)(envelope.value.input)
    if (parsed._tag === "None") return yield* new CliError({ message: "Runtime policy: invalid-request" })
    const selection = parsed.value
    if (
      envelope.value.authorization.action !== args.action ||
      (args.family && args.family !== selection.family) ||
      (args.scope && args.scope !== selection.scope) ||
      (args.project && args.project !== selection.project) ||
      (args.target && args.target !== selection.target) ||
      (args.requestId && args.requestId !== envelope.value.authorization.requestId) ||
      (args.expectedRevision &&
        args.expectedRevision !== (envelope.value.input as typeof RuntimePolicySchema.Update.Type).expectedRevision) ||
      envelope.value.authorization.payloadHash !== RuntimePolicyAuthorization.hash(envelope.value.input)
    )
      return yield* new CliError({
        message: "Runtime policy: policy-denied; selectors cannot expand or alter the signed payload",
      })
    const result =
      args.action === "get"
        ? yield* managedCall(() => RuntimeClient.call("policy-get", [envelope.value], RuntimePolicySchema.View))
        : yield* managedCall(() =>
            RuntimeClient.call(`policy-${args.action}`, [envelope.value], RuntimePolicySchema.Receipt),
          )
    console.log(JSON.stringify(result, null, 2))
  }),
})
