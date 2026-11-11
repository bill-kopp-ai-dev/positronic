export * as UpdateHostPreflight from "./update-host-preflight"

import { isAbsolute } from "node:path"
import { join } from "node:path"
import { lstat } from "node:fs/promises"
import { DeploymentRelease } from "./deployment-release"
import { DeploymentSnapshot } from "./deployment-snapshot"
import type { DeploymentSchema } from "./deployment-schema"
import { fileLock } from "./file-lock"
import type { UpdateLedger } from "./update-ledger"

/** Paths and the retained image reference are host configuration, never request fields. */
export class Preflight {
  constructor(private readonly config: {
    candidateDirectory: string
    snapshotDirectory: string
    docker: string
    socket: string
    retainedImage: string
    lockDirectory: string
  }) {
    if (![config.candidateDirectory, config.snapshotDirectory, config.docker, config.socket, config.lockDirectory].every(isAbsolute))
      throw new Error("host deployment paths must be absolute")
    if (!/^positronic-update-retained\/[a-z0-9][a-z0-9._-]{0,63}:[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,127}$/.test(config.retainedImage))
      throw new Error("invalid retained image reference")
  }

  get snapshotDirectory() { return this.config.snapshotDirectory }

  /** Preserve one already-present immutable image under a host-owned reference. */
  async retain(previous: DeploymentSchema.Previous) {
    const info = await lstat(this.config.lockDirectory)
    if (!info.isDirectory() || info.uid !== process.getuid!() || (info.mode & 0o077)) throw new Error("host lock directory must be private")
    const lock = await fileLock(join(this.config.lockDirectory, "image-retention.lock"))
    try {
      const imageId = (await DeploymentSnapshot.verify(this.config.snapshotDirectory, previous)).imageId
      await this.verifyImage(imageId, await DeploymentRelease.verifiedManifest(this.config.snapshotDirectory))
      const references = await this.docker(["image", "ls", "--filter", `reference=${this.config.retainedImage}`, "--format", "{{.Repository}}:{{.Tag}}"])
      if (references.split("\n").includes(this.config.retainedImage)) {
        if (await this.image(this.config.retainedImage) !== imageId) throw new Error("retained image reference already used")
        return
      }
      await this.docker(["image", "tag", imageId, this.config.retainedImage])
      if (await this.image(this.config.retainedImage) !== imageId) throw new Error("retained image identity mismatch")
    } finally { await lock.close() }
  }

  /** Read-only: an absent, changed or inaccessible artifact blocks the cut. */
  async check(request: UpdateLedger.Request) {
    const manifest = await DeploymentRelease.verifiedManifest(this.config.candidateDirectory)
    const candidate = DeploymentRelease.candidate(manifest)
    if (candidate.imageId !== request.candidate.imageId || candidate.buildRecord !== request.candidate.buildRecord || candidate.version !== request.candidate.version)
      throw new Error("candidate identity mismatch")
    if (JSON.stringify(candidate.hostExecutor) !== JSON.stringify(request.candidate.hostExecutor))
      throw new Error("candidate host executor identity mismatch")
    // The executor target replaces the host executable, not the Compose image.
    if (request.target !== "executor") {
      await this.verifyImage(candidate.imageId, manifest)
      return { candidate, previous: await this.previous(request.previous) }
    }
    return { candidate, previous: await DeploymentSnapshot.verify(this.config.snapshotDirectory, request.previous) }
  }

  /** Rollback depends on the previous image even if the candidate disappeared. */
  async previous(identity: DeploymentSchema.Previous) {
    const previous = await DeploymentSnapshot.verify(this.config.snapshotDirectory, identity)
    if (await this.image(this.config.retainedImage) !== previous.imageId) throw new Error("previous image unavailable or changed")
    await this.verifyImage(this.config.retainedImage, await DeploymentRelease.verifiedManifest(this.config.snapshotDirectory))
    return previous
  }

  /** Call only after the host lifecycle has stopped the affected services. */
  async restoreFiles(identity: DeploymentSchema.Previous, targets: Parameters<typeof DeploymentSnapshot.restore>[2]) {
    await this.previous(identity)
    await DeploymentSnapshot.restore(this.config.snapshotDirectory, identity, targets)
  }

  private async verifyImage(reference: string, manifest: DeploymentRelease.Manifest) {
    if (await this.image(reference) !== manifest.imageId) throw new Error("deployment image identity mismatch")
    const labels: unknown = JSON.parse(await this.docker(["image", "inspect", "--format", "{{json .Config.Labels}}", reference]))
    if (!labels || typeof labels !== "object" || !("org.opencontainers.image.version" in labels) ||
      labels["org.opencontainers.image.version"] !== manifest.version ||
      !("org.opencontainers.image.revision" in labels) || labels["org.opencontainers.image.revision"] !== manifest.sourceCommit ||
      !("io.positronic.source-tree" in labels) || labels["io.positronic.source-tree"] !== manifest.sourceTree)
      throw new Error("deployment image labels mismatch")
  }

  private async image(reference: string) {
    return this.docker(["image", "inspect", "--format", "{{.Id}}", reference])
  }

  private async docker(args: string[]) {
    const env: NodeJS.ProcessEnv = { ...process.env, DOCKER_HOST: `unix://${this.config.socket}` }
    delete env.DOCKER_CONTEXT
    const child = Bun.spawn([this.config.docker, "--host", `unix://${this.config.socket}`, ...args], {
      env, stdin: "ignore", stdout: "pipe", stderr: "ignore",
    })
    const [exit, output] = await Promise.all([child.exited, new Response(child.stdout).text()])
    if (exit !== 0) throw new Error("deployment image inspection failed")
    return output.trim()
  }
}
