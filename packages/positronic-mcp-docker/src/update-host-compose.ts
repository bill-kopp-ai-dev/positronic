export * as UpdateHostCompose from "./update-host-compose"

import { constants } from "node:fs"
import { open, rename, unlink } from "node:fs/promises"
import { dirname, isAbsolute, join } from "node:path"
import { Schema } from "effect"
import { DeploymentRelease } from "./deployment-release"
import { DeploymentSchema } from "./deployment-schema"
import { UpdateHostLayout } from "./update-host-layout"
import type { UpdateHostPreflight } from "./update-host-preflight"
import type { UpdateHostSystemd } from "./update-host-systemd"
import type { UpdateLedger } from "./update-ledger"

/** Install an image-only Compose change under a host-selected user unit. */
export class Switch {
  constructor(private readonly config: {
    file: string; barrierDirectory: string; services: readonly string[]; releaseServices: readonly string[]
    preflight: UpdateHostPreflight.Preflight; layout: UpdateHostLayout.Compose; lifecycle: UpdateHostSystemd.Restore
  }) {
    if (!isAbsolute(config.file) || config.file !== config.layout.file || config.barrierDirectory !== config.layout.barrierDirectory ||
      !config.releaseServices.length || new Set(config.releaseServices).size !== config.releaseServices.length ||
      config.releaseServices.some((service) => !config.services.includes(service))) throw new Error("invalid compose host configuration")
  }

  get lifecycle() { return this.config.lifecycle }
  uses(preflight: UpdateHostPreflight.Preflight, layout: UpdateHostLayout.Compose) {
    return this.config.preflight === preflight && this.config.layout === layout
  }

  async switchRelease(request: UpdateLedger.Request) {
    Schema.decodeUnknownSync(DeploymentSchema.Request)(request)
    const artifacts = await this.config.preflight.check(request)
    if (request.candidate.imageId === artifacts.previous.imageId) throw new Error("candidate and previous images must differ")
    await this.config.layout.check()
    const original = await this.read()
    const compose: unknown = JSON.parse(original.bytes.toString())
    UpdateHostLayout.validate(compose, this.config.barrierDirectory, this.config.services)
    if (!compose || typeof compose !== "object" || !("services" in compose) || !compose.services || typeof compose.services !== "object")
      throw new Error("invalid compose configuration")
    const services = compose.services as Record<string, unknown>
    for (const name of this.config.releaseServices) {
      const service = services[name]
      if (!service || typeof service !== "object" || !("image" in service) || service.image !== artifacts.previous.imageId)
        throw new Error("active compose image does not match previous release")
      service.image = request.candidate.imageId
    }
    const replacement = Buffer.from(JSON.stringify(compose, null, 2) + "\n")
    await this.config.lifecycle.restore(request, async () => {
      if (DeploymentRelease.digest((await this.read()).bytes) !== DeploymentRelease.digest(original.bytes)) throw new Error("compose changed during update")
      const temporary = join(dirname(this.config.file), `.positronic-compose-${crypto.randomUUID()}`)
      const file = await open(temporary, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600)
      try {
        try { await file.writeFile(replacement); await file.chmod(original.mode); await file.sync() } finally { await file.close() }
        await rename(temporary, this.config.file)
        const parent = await open(dirname(this.config.file), constants.O_RDONLY | constants.O_DIRECTORY)
        try { await parent.sync() } finally { await parent.close() }
      } finally { await unlink(temporary).catch((error: NodeJS.ErrnoException) => { if (error.code !== "ENOENT") throw error }) }
      await this.config.layout.check()
    })
  }

  private async read() {
    const file = await open(this.config.file, constants.O_RDONLY | constants.O_NOFOLLOW)
    try {
      const info = await file.stat()
      if (!info.isFile() || info.uid !== process.getuid!() || info.nlink !== 1) throw new Error("unsafe host compose file")
      return { bytes: await file.readFile(), mode: info.mode & 0o777 }
    } finally { await file.close() }
  }
}
