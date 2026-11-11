export * as UpdateHostExecutorDriver from "./update-host-executor-driver"

import { UpdateHostBarrier } from "./update-host-barrier"
import type { UpdateController } from "./update-controller"
import type { UpdateHostExecutor } from "./update-host-executor"
import type { UpdateHostPreflight } from "./update-host-preflight"
import type { UpdateLedger } from "./update-ledger"

/**
 * The executor target replaces the host executable instead of the Compose
 * image. The barrier, the drain and the release of the barrier are identical;
 * only the effects and the observation differ from the image target.
 */
export function compose(
  barrierDirectory: string,
  host: UpdateHostExecutor.Host,
  preflight: UpdateHostPreflight.Preflight,
  checkInventory: (request: UpdateLedger.Request) => Promise<void>,
): UpdateController.Driver {
  return UpdateHostBarrier.bind(barrierDirectory, {
    preflight: async (request) => {
      await checkInventory(request)
      // The candidate identity, its origin and the retained image are checked
      // before any executable byte is replaced.
      await preflight.check(request)
      const identity = request.candidate.hostExecutor
      if (!identity) throw new Error("executor target requires a candidate executable identity")
      await host.verify(identity)
      return true
    },
    switchRelease: (request) => host.switchRelease(request),
    restore: (request) => host.restore(request),
    observe: (request) => host.observe(request),
    healthy: (request, release) => host.healthy(request, release),
  })
}
