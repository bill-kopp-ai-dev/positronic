export * as UpdateControllerRunner from "./update-controller-runner"

import { createPublicKey } from "node:crypto"
import { writeFile } from "node:fs/promises"
import { constants } from "node:fs"
import { open } from "node:fs/promises"
import { isAbsolute } from "node:path"
import { UpdateController } from "./update-controller"
import { UpdateLedger } from "./update-ledger"

/** A host process reads the durable active request rather than trusting a wake payload. */
export async function create(directory: string, publicKeyPath: string, driver: UpdateController.Driver) {
  if (!isAbsolute(directory) || !isAbsolute(publicKeyPath)) throw new Error("controller paths must be absolute")
  const file = await open(publicKeyPath, constants.O_RDONLY | constants.O_NOFOLLOW)
  const bytes = await (async () => {
    try {
      const info = await file.stat()
      if (!info.isFile() || info.uid !== process.getuid!() || (info.mode & 0o022) || info.size > 4096)
        throw new Error("controller public key must be owned and not writable by others")
      return await file.readFile()
    } finally {
      await file.close()
    }
  })()
  const key = createPublicKey(bytes)
  if (key.asymmetricKeyType !== "ed25519") throw new Error("controller key must be Ed25519")
  const ledger = new UpdateLedger.Store(directory)
  const controller = new UpdateController.Controller(directory, driver, key)
  const once = async () => {
    const entry = await ledger.active()
    if (!entry) return undefined
    return controller.run(entry.request.id)
  }
  return {
    once,
    restoreManual: (id: string, verifySnapshot: (request: UpdateLedger.Request) => Promise<void>) =>
      controller.restoreManual(id, verifySnapshot),
    reconcileManual: (id: string, verifyPrevious: (request: UpdateLedger.Request) => Promise<void>) =>
      controller.reconcileManual(id, verifyPrevious),
    async serve(intervalMs = 500) {
      if (!Number.isInteger(intervalMs) || intervalMs < 50 || intervalMs > 60_000) throw new Error("invalid controller poll interval")
      while (true) {
        const entry = await once().catch(async (error: unknown) => {
          if (!(error instanceof UpdateController.Failpoint)) throw error
          if (process.env.POSITRONIC_UPDATE_FAILPOINT_MARKER)
            await writeFile(process.env.POSITRONIC_UPDATE_FAILPOINT_MARKER, error.boundary)
          return undefined
        })
        if (!entry || ["succeeded", "rolled-back", "cancelled", "needs-manual-recovery"].includes(entry.state)) return entry
        await new Promise((resolve) => setTimeout(resolve, intervalMs))
      }
    },
  }
}
