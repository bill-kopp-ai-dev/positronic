export * as UpdateAdmission from "./update-admission"

import { isAbsolute } from "node:path"
import { Effect, Layer } from "effect"
import { SessionAdmission } from "@opencode-ai/core/session/admission"
import { UpdateBarrier } from "@positronic/mcp-docker/update-barrier"

/** The caller supplies the same host-owned absolute directory to every participant. */
export function layer(directory: string) {
  if (!isAbsolute(directory)) throw new Error("update barrier directory must be absolute")
  const barrier = new UpdateBarrier.Barrier(directory)
  return Layer.succeed(SessionAdmission.Service, SessionAdmission.Service.of({
    acquire: () => Effect.tryPromise({
      try: async () => {
        const lease = await barrier.admit()
        let closing: Promise<void> | undefined
        return { release: Effect.promise(() => closing ??= lease.close()) }
      },
      catch: () => new SessionAdmission.Closed({ reason: "update admission unavailable or closed" }),
    }),
    closed: Effect.promise(() => barrier.isClosed()),
  }))
}
