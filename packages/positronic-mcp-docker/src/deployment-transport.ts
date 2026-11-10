export * as DeploymentTransport from "./deployment-transport"

import type { KeyObject } from "node:crypto"
import { DeploymentAuthorization } from "./deployment-authorization"
import { DeploymentSchema } from "./deployment-schema"
import { UpdateLedger } from "./update-ledger"

export class DeploymentError extends Error {
  constructor(readonly code: "deployment-unavailable" | "deployment-invalid-request" | "deployment-not-found") {
    super(code)
  }
}

/** Wake only signals the independent controller; it must not perform a cut in the executor. */
export class Service {
  private readonly store: UpdateLedger.Store

  constructor(directory: string, private readonly key: KeyObject, private readonly wake: () => Promise<void>) {
    this.store = new UpdateLedger.Store(directory)
  }

  async execute(action: "submit" | "status" | "reconcile", raw: unknown) {
    if (action === "submit") {
      const entry = await this.store.submitAuthorized(raw, this.key)
      await this.wake()
      return this.store.deploymentStatus(entry.request.id)
    }
    const accepted = DeploymentAuthorization.check(this.key, action, raw, DeploymentSchema.Lookup)
    const input = accepted.input as typeof DeploymentSchema.Lookup.Type
    const entry = await this.store.status(input.requestId)
    if (!entry) throw new DeploymentError("deployment-not-found")
    this.store.verifyAuthorization(entry, this.key)
    if (entry.request.sessionID !== input.sessionID || entry.request.target !== input.target)
      throw new DeploymentAuthorization.DeploymentDenied("deployment-denied")
    if (action === "reconcile") await this.wake()
    return this.store.deploymentStatus(input.requestId)
  }
}
