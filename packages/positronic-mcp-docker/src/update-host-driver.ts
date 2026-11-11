export * as UpdateHostDriver from "./update-host-driver"

import type { UpdateController } from "./update-controller"
import { UpdateHostBarrier } from "./update-host-barrier"
import { UpdateHostPreflight } from "./update-host-preflight"
import { DeploymentSnapshot } from "./deployment-snapshot"
import type { UpdateHostLayout } from "./update-host-layout"
import type { UpdateHostCompose } from "./update-host-compose"
import type { UpdateHostSystemd } from "./update-host-systemd"

type Effects = Omit<
  UpdateController.Driver,
  "installBarrier" | "requesterReleased" | "drain" | "releaseBarrier" | "restore"
> & {
  /** Stop the affected services before invoking restoreFiles, then observe/restart them. */
  restore(request: Parameters<UpdateController.Driver["restore"]>[0], restoreFiles: () => Promise<void>): Promise<void>
}

/** Bind the concrete systemd lifecycle to both switch and rollback. */
export function compose(
  barrierDirectory: string,
  preflight: UpdateHostPreflight.Preflight,
  layout: UpdateHostLayout.Compose,
  targets: Parameters<typeof DeploymentSnapshot.restore>[2],
  switcher: UpdateHostCompose.Switch,
  lifecycle: UpdateHostSystemd.Restore,
  observer: Pick<UpdateController.Driver, "preflight" | "observe" | "healthy">,
  checkInventory?: (request: Parameters<UpdateController.Driver["restore"]>[0]) => Promise<void>,
) {
  if (switcher.lifecycle !== lifecycle || !switcher.uses(preflight, layout) || targets["compose.json"] !== layout.file)
    throw new Error("switch and restore host configuration mismatch")
  return bind(barrierDirectory, preflight, layout, targets, {
    preflight: (request) => observer.preflight(request),
    switchRelease: (request) => switcher.switchRelease(request),
    restore: async (request, restoreFiles) => {
      await checkInventory?.(request)
      await lifecycle.restore(request, restoreFiles)
    },
    observe: (request) => observer.observe(request),
    healthy: (request, release) => observer.healthy(request, release),
  })
}

/** Composes the host-owned artifact check and session barrier with deployment effects. */
export function bind(
  barrierDirectory: string,
  preflight: UpdateHostPreflight.Preflight,
  layout: UpdateHostLayout.Compose,
  targets: Parameters<typeof DeploymentSnapshot.restore>[2],
  effects: Effects,
): UpdateController.Driver {
  if (barrierDirectory !== layout.barrierDirectory) throw new Error("host barrier directory mismatch")
  return UpdateHostBarrier.bind(barrierDirectory, {
    preflight: async (request) => {
      await preflight.check(request)
      await DeploymentSnapshot.checkSources(preflight.snapshotDirectory, request.previous, targets)
      await layout.check()
      return effects.preflight(request)
    },
    switchRelease: async (request) => {
      await preflight.check(request)
      await DeploymentSnapshot.checkSources(preflight.snapshotDirectory, request.previous, targets)
      await layout.check()
      if (!(await effects.preflight(request))) throw new Error("effective deployment preflight failed")
      await effects.switchRelease(request)
    },
    restore: async (request) => {
      await preflight.previous(request.previous)
      let attempted = false
      let restored = false
      await effects.restore(request, async () => {
        if (attempted) throw new Error("restore already attempted")
        attempted = true
        await preflight.restoreFiles(request.previous, targets)
        restored = true
      })
      if (!restored) throw new Error("restore files was not invoked")
    },
    observe: (request) => effects.observe(request),
    healthy: (request, release) => effects.healthy(request, release),
  })
}
