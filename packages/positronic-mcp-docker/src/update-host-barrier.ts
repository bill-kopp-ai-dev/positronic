export * as UpdateHostBarrier from "./update-host-barrier"

import { isAbsolute } from "node:path"
import { UpdateBarrier } from "./update-barrier"
import type { UpdateController } from "./update-controller"

/** Bind a host driver's barrier operations to the same directory as sessions.
 * The conservative requester confirmation waits for every protected lease. */
export function bind(directory: string, driver: Omit<UpdateController.Driver, "installBarrier" | "requesterReleased" | "drain" | "releaseBarrier">): UpdateController.Driver {
  if (!isAbsolute(directory)) throw new Error("update barrier directory must be absolute")
  const barrier = new UpdateBarrier.Barrier(directory)
  return {
    preflight: (request) => driver.preflight(request),
    switchRelease: (request) => driver.switchRelease(request),
    observe: (request) => driver.observe(request),
    healthy: (request, release) => driver.healthy(request, release),
    restore: (request) => driver.restore(request),
    installBarrier: async (request) => { await barrier.install(request.id); return true },
    requesterReleased: (request) => barrier.requesterReleased(request.id),
    drain: (request) => barrier.drained(request.id),
    releaseBarrier: (request) => barrier.release(request.id),
  }
}
