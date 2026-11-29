import { Effect } from "effect"
import { CliError, effectCmd } from "../effect-cmd"
import { FileLock } from "@opencode-ai/core/file-lock"
import { Paths } from "@positronic/projects"
import { join } from "node:path"
import { McpDocker } from "@positronic/mcp-docker"
import { listenServer, withNetworkOptions, resolveNetworkOptions } from "../network"
import { Flag } from "@opencode-ai/core/flag/flag"
import { disposeAllInstancesAndEmitGlobalDisposed } from "../../server/global-lifecycle"

export const ServeCommand = effectCmd({
  command: "serve",
  builder: (yargs) => withNetworkOptions(yargs),
  describe: "starts a headless opencode server",
  // Server loads instances per-request via x-opencode-directory header — no
  // need for an ambient project InstanceContext at startup.
  instance: false,
  handler: Effect.fn("Cli.serve")(function* (args) {
    return yield* FileLock.withLock(
      join(Paths.resolvePositronicPaths().home, "runtime"),
      "serve.lock",
      Effect.gen(function* () {
        const docker = yield* McpDocker.Service
        const recovered = yield* Effect.tryPromise({
          try: () => docker.managedServers.recoverExecutions(),
          catch: () => new CliError({ message: "MCP cleanup-pending; run mcp server recover-runs before starting" }),
        })
        if (recovered.some((run) => run.status === "ambiguous"))
          return yield* new CliError({ message: "MCP ownership is ambiguous; inspect private execution records" })
        if (!Flag.OPENCODE_SERVER_PASSWORD) {
          console.log("Warning: OPENCODE_SERVER_PASSWORD is not set; server is unsecured.")
        }
        const opts = yield* resolveNetworkOptions(args)
        const server = yield* listenServer(opts)
        console.log(`opencode server listening on ${server.url}`)

        yield* Effect.callback<void>((resume) => {
          const stop = () => resume(Effect.void)
          process.once("SIGTERM", stop)
          process.once("SIGINT", stop)
          return Effect.sync(() => {
            process.off("SIGTERM", stop)
            process.off("SIGINT", stop)
          })
        }).pipe(
          Effect.ensuring(Effect.promise(() => server.stop(true))),
          Effect.ensuring(disposeAllInstancesAndEmitGlobalDisposed({ swallowErrors: true })),
        )
      }),
    ).pipe(
      Effect.mapError((cause) =>
        cause instanceof CliError
          ? cause
          : cause instanceof FileLock.Error
            ? new CliError({
                message:
                  cause.reason === "busy"
                    ? "Another server owns this HOME, or its ownership cannot be verified"
                    : `Cannot acquire or release the HOME lock: ${cause.message}`,
              })
            : new CliError({ message: `Server startup failed: ${String(cause)}` }),
      ),
    )
  }),
})
