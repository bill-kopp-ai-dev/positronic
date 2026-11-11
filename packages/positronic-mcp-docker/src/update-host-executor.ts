export * as UpdateHostExecutor from "./update-host-executor"

import { constants } from "node:fs"
import { open, readFile, readlink, rename, unlink } from "node:fs/promises"
import { dirname, isAbsolute, join } from "node:path"
import { DeploymentRelease } from "./deployment-release"
import { DeploymentSchema } from "./deployment-schema"
import type { UpdateHostSystemd } from "./update-host-systemd"
import type { UpdateLedger } from "./update-ledger"

/**
 * The host executor is installed independently of the OCI image, so the image
 * identity alone cannot prove which executable is running. This module binds
 * the candidate manifest to the exact bytes on disk and to the process that
 * runs them, so an update only counts as applied when the running binary is
 * the candidate.
 */
export class Host {
  constructor(
    private readonly config: {
      /** Absolute path of the candidate executable artifact. */
      artifact: string
      /** Absolute path of the installed executable the unit runs. */
      installed: string
      /** Unit that runs the installed executable. */
      unit: string
      /** Directory holding the retained previous executable. */
      snapshotDirectory: string
      /** Restore target that retains the previous executable bytes. */
      retained: string
      lifecycle: UpdateHostSystemd.Restore
    },
  ) {
    if (!isAbsolute(config.artifact) || !isAbsolute(config.installed) || !isAbsolute(config.snapshotDirectory))
      throw new Error("host executor paths must be absolute")
    if (config.artifact === config.installed) throw new Error("host executor artifact and installed path must differ")
  }

  /** Origin and integrity: the artifact on disk must be the bytes the manifest names. */
  async verify(identity: DeploymentSchema.HostExecutor) {
    const bytes = await this.read(this.config.artifact)
    if (DeploymentRelease.digest(bytes) !== identity.digest) throw new Error("host executor artifact identity mismatch")
    return bytes
  }

  /** The digest of the executable currently installed, not of the candidate. */
  async installedDigest() {
    return DeploymentRelease.digest(await this.read(this.config.installed))
  }

  /**
   * Install the candidate atomically and restart the unit, so the running
   * process starts from the candidate bytes. The unit never observes a
   * partially written executable.
   */
  async switchRelease(request: UpdateLedger.Request) {
    const identity = request.candidate.hostExecutor
    if (!identity) throw new Error("executor target requires a candidate executable identity")
    const bytes = await this.verify(identity)
    await this.config.lifecycle.replace(this.config.unit, async () => {
      await this.write(bytes)
    })
  }

  /**
   * Restore the retained previous executable and restart the unit that runs
   * it. The previous bytes come from the snapshot, not from the installed
   * file, which now holds the candidate.
   */
  async restore(request: UpdateLedger.Request) {
    const retained = await this.read(join(this.config.snapshotDirectory, this.config.retained))
    await this.config.lifecycle.replace(this.config.unit, async () => {
      await this.write(retained)
    })
  }

  /**
   * Observation is about the file the unit runs, never about a restart: the
   * installed bytes must be the candidate bytes.
   */
  async observe(request: UpdateLedger.Request) {
    const identity = request.candidate.hostExecutor
    if (!identity) return "unknown" as const
    const executable = await this.config.lifecycle.execStart(this.config.unit)
    if (executable !== this.config.installed) return "unknown" as const
    const digest = await this.installedDigest()
    if (digest !== identity.digest) return "previous" as const
    return "candidate" as const
  }

  /**
   * The unit must be active and the running process must be the expected
   * executable. A restart alone proves nothing: the process is identified by
   * the binary it actually executes.
   */
  async healthy(request: UpdateLedger.Request, release: "candidate" | "previous") {
    if ((await this.config.lifecycle.activeState(this.config.unit)) !== "active") return false
    if (release === "previous") {
      const retained = await this.retainedDigest()
      if (!retained) return false
      if ((await this.installedDigest()) !== retained) return false
      return (await this.runningDigest()) === retained
    }
    const identity = request.candidate.hostExecutor
    if (!identity) return false
    if ((await this.installedDigest()) !== identity.digest) return false
    return (await this.runningDigest()) === identity.digest
  }

  /** The digest of the retained previous executable. */
  async retainedDigest() {
    const bytes = await this.read(join(this.config.snapshotDirectory, this.config.retained))
    return DeploymentRelease.digest(bytes)
  }

  /**
   * The digest of the binary the unit's process is actually executing. A
   * process still holding the replaced inode, or one that never ran the
   * installed path, cannot prove the candidate is in effect.
   */
  private async runningDigest() {
    const pid = await this.config.lifecycle.mainPID(this.config.unit)
    if (!pid) return undefined
    const executable = await readlink(`/proc/${pid}/exe`).catch(() => undefined)
    if (executable?.endsWith(" (deleted)")) return undefined
    if (executable === this.config.installed) {
      const bytes = await readFile(executable).catch(() => undefined)
      return bytes ? DeploymentRelease.digest(bytes) : undefined
    }
    const cmdline = await readFile(`/proc/${pid}/cmdline`).catch(() => undefined)
    if (!cmdline) return undefined
    if (!cmdline.toString().split("\0").includes(this.config.installed)) return undefined
    const bytes = await readFile(this.config.installed).catch(() => undefined)
    return bytes ? DeploymentRelease.digest(bytes) : undefined
  }

  private async write(bytes: Uint8Array) {
    const temporary = join(dirname(this.config.installed), `.positronic-executor-${crypto.randomUUID()}`)
    const file = await open(temporary, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o700)
    try {
      await file.writeFile(bytes)
      await file.chmod(0o700)
      await file.sync()
    } finally {
      await file.close()
    }
    try {
      await rename(temporary, this.config.installed)
      const parent = await open(dirname(this.config.installed), constants.O_RDONLY | constants.O_DIRECTORY)
      try {
        await parent.sync()
      } finally {
        await parent.close()
      }
    } finally {
      await unlink(temporary).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") throw error
      })
    }
  }

  private async read(path: string) {
    const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW)
    try {
      const info = await file.stat()
      if (!info.isFile() || info.uid !== process.getuid!() || info.nlink !== 1)
        throw new Error("host executor file must be an owner-controlled regular file")
      return await file.readFile()
    } finally {
      await file.close()
    }
  }
}
