export * as UpdateController from "./update-controller"

import { join } from "node:path"
import type { KeyObject } from "node:crypto"
import { fileLock } from "./file-lock"
import { UpdateLedger } from "./update-ledger"

/** Implementations must persist the admission barrier in the session authority.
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
        if (!(await this.driver.preflight(request).catch(() => false))) {
          await this.store.transition(id, "awaiting-barrier", "finalizing-cancellation")
          return await this.finalize(request)
        }
        if (!(await this.driver.installBarrier(request))) return entry
        await this.store.transition(id, "awaiting-barrier", "admitted")
      }
      const admitted = await this.store.status(id)
      if (admitted?.state === "admitted") {
        if (!(await this.driver.requesterReleased(request))) return admitted
        await this.store.transition(id, "admitted", "releasing")
      }
      const releasing = await this.store.status(id)
      if (releasing?.state === "releasing") {
        if (!(await this.driver.drain(request))) return releasing
        await this.store.transition(id, "releasing", "drained")
      }
      const drained = await this.store.status(id)
      if (drained?.state === "drained") {
        // A prior controller may have stopped after recording drain; validate
        // the barrier and ownership again before recording a switch intent.
        if (!(await this.driver.drain(request))) return drained
        if (intents.some((intent) => intent.effect === "switch")) return await this.store.transition(id, "drained", "needs-manual-recovery")
        await this.store.intent(id, "switch")
        await this.store.transition(id, "drained", "switching")
        // A crash from here is reconciled by observation, never by resending.
        await this.driver.switchRelease(request).catch(() => undefined)
      }
      const switching = await this.store.status(id)
      if (switching?.state === "switching") {
        const observed = await this.driver.observe(request)
        if (observed === "unknown") return await this.store.transition(id, "switching", "needs-manual-recovery")
        if (observed === "previous") await this.store.transition(id, "switching", "rolling-back")
        if (observed === "candidate") await this.store.transition(id, "switching", "verifying")
      }
      const verifying = await this.store.status(id)
      if (verifying?.state === "verifying") {
        const observed = await this.driver.observe(request)
        if (observed === "unknown") return await this.store.transition(id, "verifying", "needs-manual-recovery")
        if (observed === "candidate" && await this.driver.healthy(request, "candidate")) {
          await this.store.transition(id, "verifying", "finalizing-success")
          return await this.finalize(request)
        }
        if (observed === "candidate") {
          if (intents.some((intent) => intent.effect === "restore")) return await this.store.transition(id, "verifying", "needs-manual-recovery")
          await this.store.intent(id, "restore")
        }
        await this.store.transition(id, "verifying", "rolling-back")
        if (observed === "candidate") await this.driver.restore(request).catch(() => undefined)
      }
      const rollback = await this.store.status(id)
      if (rollback?.state === "rolling-back") {
        const observed = await this.driver.observe(request)
        // Restoration may itself have run before a crash. Never resend it on
        // recovery unless the driver can prove the previous release is active.
        if (observed !== "previous") return await this.store.transition(id, "rolling-back", "needs-manual-recovery")
        if (!(await this.driver.healthy(request, "previous"))) return await this.store.transition(id, "rolling-back", "needs-manual-recovery")
        await this.store.transition(id, "rolling-back", "finalizing-rollback")
        return await this.finalize(request)
      }
      if (entry.state.startsWith("finalizing-")) return await this.finalize(request)
      return await this.store.status(id)
    } finally {
      await lock.close()
    }
  }

  private async finalize(request: UpdateLedger.Request) {
    const entry = await this.store.status(request.id)
    if (!entry) throw new Error("update request not found")
    if (entry.state === "finalizing-success") {
      await this.driver.releaseBarrier(request)
      return this.store.transition(request.id, "finalizing-success", "succeeded")
    }
    if (entry.state === "finalizing-rollback") {
      await this.driver.releaseBarrier(request)
      return this.store.transition(request.id, "finalizing-rollback", "rolled-back")
    }
    if (entry.state === "finalizing-cancellation") {
      await this.driver.releaseBarrier(request)
      return this.store.transition(request.id, "finalizing-cancellation", "cancelled")
    }
    throw new Error("update request is not finalizing")
  }
}
