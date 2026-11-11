export * as UpdateController from "./update-controller"

import { join } from "node:path"
import type { KeyObject } from "node:crypto"
import { fileLock } from "./file-lock"
import { UpdateLedger } from "./update-ledger"

/** Raised when a test failpoint stops the controller at a named boundary. */
export class Failpoint extends Error {
  constructor(readonly boundary: string) {
    super(`failpoint ${boundary}`)
  }
}

/**
 * Implementations must persist the admission barrier in the session authority.
 * Barrier installation and release must be idempotent and scoped to request.id;
 * drain must confirm that the barrier still belongs to this request. Every
 * observation is authoritative; an ambiguous observation must be "unknown".
 */
export interface Driver {
  preflight(request: UpdateLedger.Request): Promise<boolean>
  installBarrier(request: UpdateLedger.Request): Promise<boolean>
  /** True only after the requesting session and its protected effects have stopped. */
  requesterReleased(request: UpdateLedger.Request): Promise<boolean>
  drain(request: UpdateLedger.Request): Promise<boolean>
  switchRelease(request: UpdateLedger.Request): Promise<void>
  observe(request: UpdateLedger.Request): Promise<"candidate" | "previous" | "unknown">
  healthy(request: UpdateLedger.Request, release: "candidate" | "previous"): Promise<boolean>
  restore(request: UpdateLedger.Request): Promise<void>
  releaseBarrier(request: UpdateLedger.Request): Promise<void>
}

/** Host-side state machine. This is not a deployment entrypoint: it requires a
 * session-authority barrier and a host-owned driver before it can be used. */
export class Controller {
  private readonly store: UpdateLedger.Store

  constructor(private readonly directory: string, private readonly driver: Driver, private readonly authorizationKey?: KeyObject) {
    this.store = new UpdateLedger.Store(directory)
  }

  /** One operator-directed restoration, never retried after an uncertain result. */
  async restoreManual(id: string, verifySnapshot: (request: UpdateLedger.Request) => Promise<void>) {
    const lock = await fileLock(join(this.directory, "controller.lock"))
    try {
      const entry = await this.store.status(id)
      if (!entry || entry.state !== "needs-manual-recovery" || (await this.store.active())?.request.id !== id)
        throw new Error("update is not awaiting manual recovery")
      if (this.authorizationKey) this.store.verifyAuthorization(entry, this.authorizationKey)
      if (entry.acceptedClaim && !this.authorizationKey) throw new Error("deployment authorization key required")
      if (!(await this.driver.drain(entry.request))) throw new Error("update still has active leases")
      await verifySnapshot(entry.request)
      const intents = await this.store.intents(id)
      if (intents.some((intent) => intent.effect === "manual-reconcile"))
        throw new Error("manual reconciliation already recorded")
      if (intents.some((intent) => intent.effect === "restore" || intent.effect === "manual-restore"))
        throw new Error("restore intent already recorded; inspect and restore manually without replay")
      await this.store.intent(id, "manual-restore")
      await this.driver.restore(entry.request)
      return await this.store.status(id)
    } finally {
      await lock.close()
    }
  }

  /** Explicit host-operator action. Never replays a switch or restore. */
  async reconcileManual(id: string, verifyPrevious: (request: UpdateLedger.Request) => Promise<void>) {
    const lock = await fileLock(join(this.directory, "controller.lock"))
    try {
      const entry = await this.store.status(id)
      if (!entry || entry.state !== "needs-manual-recovery" || (await this.store.active())?.request.id !== id)
        throw new Error("update is not awaiting manual recovery")
      if (this.authorizationKey) this.store.verifyAuthorization(entry, this.authorizationKey)
      if (entry.acceptedClaim && !this.authorizationKey) throw new Error("deployment authorization key required")
      if (!(await this.driver.drain(entry.request))) throw new Error("update still has active leases")
      await verifyPrevious(entry.request)
      if (await this.driver.observe(entry.request) !== "previous" || !(await this.driver.healthy(entry.request, "previous")))
        throw new Error("previous release is not healthy and active")
      const intents = await this.store.intents(id)
      if (!intents.some((intent) => intent.effect === "manual-reconcile")) await this.store.intent(id, "manual-reconcile")
      await this.store.finalizeManualRecovery(id)
      return await this.finalize(entry.request)
    } finally {
      await lock.close()
    }
  }

  async run(id: string) {
    const lock = await fileLock(join(this.directory, "controller.lock"))
    try {
      const entry = await this.store.status(id)
      if (!entry) throw new Error("update request not found")
      if (this.authorizationKey) this.store.verifyAuthorization(entry, this.authorizationKey)
      if (entry.acceptedClaim && !this.authorizationKey) throw new Error("deployment authorization key required")
      const request = entry.request
      if (["succeeded", "rolled-back", "cancelled"].includes(entry.state)) return entry
      if (entry.state === "needs-manual-recovery") return entry
      const intents = await this.store.intents(id)
      if (entry.state === "awaiting-barrier") {
        // Preflight is read-only. A rejected or unobservable preflight cannot
        // authorize a switch, including when a prior attempt installed the
        // barrier before recording admission.
        if (await this.failpoint("before-preflight", request)) return entry
        if (!(await this.driver.preflight(request).catch(() => false))) {
          await this.store.transition(id, "awaiting-barrier", "finalizing-cancellation")
          return await this.finalize(request)
        }
        if (await this.failpoint("after-preflight", request)) return entry
        if (!(await this.driver.installBarrier(request))) return entry
        if (await this.failpoint("before-transition-admitted", request)) return entry
        await this.store.transition(id, "awaiting-barrier", "admitted")
        if (await this.failpoint("after-transition-admitted", request)) return await this.store.status(id)
      }
      const admitted = await this.store.status(id)
      if (admitted?.state === "admitted") {
        if (!(await this.driver.requesterReleased(request))) return admitted
        if (await this.failpoint("before-transition-releasing", request)) return admitted
        await this.store.transition(id, "admitted", "releasing")
        if (await this.failpoint("after-transition-releasing", request)) return await this.store.status(id)
      }
      const releasing = await this.store.status(id)
      if (releasing?.state === "releasing") {
        if (!(await this.driver.drain(request))) return releasing
        if (await this.failpoint("before-transition-drained", request)) return releasing
        await this.store.transition(id, "releasing", "drained")
        if (await this.failpoint("after-transition-drained", request)) return await this.store.status(id)
      }
      const drained = await this.store.status(id)
      if (drained?.state === "drained") {
        // A prior controller may have stopped after recording drain; validate
        // the barrier and ownership again before recording a switch intent.
        if (!(await this.driver.drain(request))) return drained
        if (intents.some((intent) => intent.effect === "switch")) return await this.store.transition(id, "drained", "needs-manual-recovery")
        if (await this.failpoint("before-intent-switch", request)) return drained
        await this.store.intent(id, "switch")
        if (await this.failpoint("after-intent-switch", request)) return await this.store.status(id)
        await this.store.transition(id, "drained", "switching")
        if (await this.failpoint("after-transition-switching", request)) return await this.store.status(id)
        // A crash from here is reconciled by observation, never by resending.
        await this.driver.switchRelease(request).catch(() => undefined)
      }
      const switching = await this.store.status(id)
      if (switching?.state === "switching") {
        const observed = await this.driver.observe(request)
        if (observed === "unknown") return await this.store.transition(id, "switching", "needs-manual-recovery")
        if (observed === "previous") {
          if (await this.failpoint("before-transition-rolling-back", request)) return switching
          await this.store.transition(id, "switching", "rolling-back")
        }
        if (observed === "candidate") {
          if (await this.failpoint("before-transition-verifying", request)) return switching
          await this.store.transition(id, "switching", "verifying")
        }
      }
      const verifying = await this.store.status(id)
      if (verifying?.state === "verifying") {
        const observed = await this.driver.observe(request)
        if (observed === "unknown") return await this.store.transition(id, "verifying", "needs-manual-recovery")
        if (observed === "candidate" && await this.driver.healthy(request, "candidate")) {
          if (await this.failpoint("before-transition-finalizing-success", request)) return verifying
          await this.store.transition(id, "verifying", "finalizing-success")
          return await this.finalize(request)
        }
        if (observed === "candidate") {
          if (intents.some((intent) => intent.effect === "restore")) return await this.store.transition(id, "verifying", "needs-manual-recovery")
          if (await this.failpoint("before-intent-restore", request)) return verifying
          await this.store.intent(id, "restore")
          if (await this.failpoint("after-intent-restore", request)) return await this.store.status(id)
        }
        if (await this.failpoint("before-transition-rolling-back", request)) return verifying
        await this.store.transition(id, "verifying", "rolling-back")
        if (await this.failpoint("after-transition-rolling-back", request)) return await this.store.status(id)
        if (observed === "candidate") await this.driver.restore(request).catch(() => undefined)
      }
      const rollback = await this.store.status(id)
      if (rollback?.state === "rolling-back") {
        const observed = await this.driver.observe(request)
        // Restoration may itself have run before a crash. Never resend it on
        // recovery unless the driver can prove the previous release is active.
        if (observed !== "previous") return await this.store.transition(id, "rolling-back", "needs-manual-recovery")
        if (!(await this.driver.healthy(request, "previous"))) return await this.store.transition(id, "rolling-back", "needs-manual-recovery")
        if (await this.failpoint("before-transition-finalizing-rollback", request)) return rollback
        await this.store.transition(id, "rolling-back", "finalizing-rollback")
        return await this.finalize(request)
      }
      if (entry.state.startsWith("finalizing-")) {
        return await this.finalize(request)
      }
      return await this.store.status(id)
    } finally {
      await lock.close()
    }
  }

  /**
   * A failpoint stops the controller at a named boundary so the durable state
   * and the host effects can be inspected. It is enabled only when the
   * controller was started for a test and the boundary names the request. The
   * request filter is optional: without it the boundary applies to the single
   * active request, which is what an independent controller observes.
   *
   * The controller dies at the boundary instead of returning, because a
   * controller that keeps running would advance past the boundary and hide the
   * very state the boundary exists to expose.
   */
  private async failpoint(name: string, request: UpdateLedger.Request): Promise<boolean> {
    if (process.env.NODE_ENV !== "test" || process.env.POSITRONIC_UPDATE_FAILPOINT !== name) return false
    const scoped = process.env.POSITRONIC_UPDATE_FAILPOINT_REQUEST
    if (scoped && scoped !== request.id) return false
    throw new Failpoint(name)
  }

  private async finalize(request: UpdateLedger.Request) {
    const entry = await this.store.status(request.id)
    if (!entry) throw new Error("update request not found")
    if (await this.failpoint("before-finalize", request)) return entry
    if (entry.state === "finalizing-success") {
      await this.driver.releaseBarrier(request)
      if (await this.failpoint("before-transition-succeeded", request)) return entry
      return this.store.transition(request.id, "finalizing-success", "succeeded")
    }
    if (entry.state === "finalizing-rollback") {
      await this.driver.releaseBarrier(request)
      if (await this.failpoint("before-transition-rolled-back", request)) return entry
      return this.store.transition(request.id, "finalizing-rollback", "rolled-back")
    }
    if (entry.state === "finalizing-cancellation") {
      await this.driver.releaseBarrier(request)
      if (await this.failpoint("before-transition-cancelled", request)) return entry
      return this.store.transition(request.id, "finalizing-cancellation", "cancelled")
    }
    throw new Error("update request is not finalizing")
  }
}
