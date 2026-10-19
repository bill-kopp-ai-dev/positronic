import { Effect } from "effect"
import { effectCmd } from "../effect-cmd"
import { withNetworkOptions, resolveNetworkOptions } from "../network"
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
    const { Server } = yield* Effect.promise(() => import("../../server/server"))
    if (!Flag.OPENCODE_SERVER_PASSWORD) {
      console.log("Warning: OPENCODE_SERVER_PASSWORD is not set; server is unsecured.")
    }
    const opts = yield* resolveNetworkOptions(args)
    const server = yield* Effect.promise(() => Server.listen(opts))
    console.log(`opencode server listening on http://${server.hostname}:${server.port}`)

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
})
