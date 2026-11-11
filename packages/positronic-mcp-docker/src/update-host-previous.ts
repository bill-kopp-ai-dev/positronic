export * as UpdateHostPrevious from "./update-host-previous"

import { DeploymentSnapshot as Snapshot } from "./deployment-snapshot"
import type { UpdateHostLayout } from "./update-host-layout"
import type { UpdateHostPreflight } from "./update-host-preflight"

/** Resolve the active release from host-owned artifacts and the running Engine,
 * then preserve it under an immutable snapshot and retained image reference. */
export async function capture(
  preflight: UpdateHostPreflight.Preflight,
  layout: UpdateHostLayout.Compose,
  releaseServices: readonly string[],
  sources: Parameters<typeof Snapshot.capture>[1],
) {
  await layout.check()
  const previous = await Snapshot.capture(preflight.snapshotDirectory, sources)
  const verified = await Snapshot.verify(preflight.snapshotDirectory, previous)
  const deadline = Date.now() + 120_000
  while (Date.now() < deadline) {
    const running = await layout.observe(releaseServices)
    if (!running.length || running.some((service) => !service.imageIds.length ||
      service.imageIds.some((imageId) => imageId !== verified.imageId)))
      throw new Error("running Compose release does not match the captured image")
    if (running.every((service) => service.states.length > 0 && service.states.every((state) => state.status === "running" && state.health === "healthy"))) {
      await preflight.retain(previous)
      return previous
    }
    if (running.some((service) => service.states.some((state) => state.status !== "running" || state.health === undefined || state.health === "unhealthy")))
      throw new Error("captured Compose release is stopped or has no usable healthcheck")
    await Bun.sleep(500)
  }
  throw new Error("captured Compose release did not become healthy")
}
