export * as UpdateBarrier from "./update-barrier"

import { constants } from "node:fs"
import { lstat, mkdir, open, rename, unlink } from "node:fs/promises"
import { join } from "node:path"
import { Schema } from "effect"
import { fileLock, LockBusy } from "./file-lock"

const ID = Schema.String.check(Schema.isPattern(/^[a-zA-Z0-9_-]{1,128}$/))
const Record = Schema.Struct({ version: Schema.Literal(1), id: ID })

export class Closed extends Error {}
export class Conflict extends Error {}

/** All admissions and the controller must share this exact private directory.
 * A lease must remain open until its admitted work no longer owns execution. */
export class Barrier {
  constructor(private readonly directory: string) {}

  async admit() {
    return this.guard(async () => {
      if (await this.read()) throw new Closed("update admission barrier is closed")
      return fileLock(join(this.directory, "leases.lock"), 2500, false, true)
    })
  }

  async isClosed() {
    return this.guard(async () => (await this.read()) !== undefined)
  }

  async install(raw: string) {
    const id = Schema.decodeUnknownSync(ID)(raw)
    return this.guard(async () => {
      const current = await this.read()
      if (current && current.id !== id) throw new Conflict("barrier belongs to another update")
      if (current) return
      const temporary = join(this.directory, `barrier.${crypto.randomUUID()}.tmp`)
      const handle = await open(temporary, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600)
      try {
        await handle.writeFile(JSON.stringify({ version: 1, id }))
        await handle.sync()
      } finally {
        await handle.close()
      }
      try {
        await rename(temporary, join(this.directory, "barrier.json"))
        await this.syncDirectory()
      } finally {
        await unlink(temporary).catch((error: NodeJS.ErrnoException) => {
          if (error.code !== "ENOENT") throw error
        })
      }
    })
  }

  async drained(raw: string) {
    const id = Schema.decodeUnknownSync(ID)(raw)
    return this.guard(async () => {
      if ((await this.read())?.id !== id) throw new Conflict("barrier is not owned by this update")
      const lock = await fileLock(join(this.directory, "leases.lock"), 0).catch((error: unknown) => {
        if (error instanceof LockBusy) return undefined
        throw error
      })
      if (!lock) return false
      await lock.close()
      return true
    })
  }

  /** Confirmation is conservative: no protected session or child work may remain. */
  async requesterReleased(raw: string) {
    return this.drained(raw)
  }

  async release(raw: string) {
    const id = Schema.decodeUnknownSync(ID)(raw)
    return this.guard(async () => {
      const current = await this.read()
      if (!current) return
      if (current.id !== id) throw new Conflict("barrier belongs to another update")
      await unlink(join(this.directory, "barrier.json"))
      await this.syncDirectory()
    })
  }

  private async guard<T>(run: () => Promise<T>) {
    await mkdir(this.directory, { recursive: true, mode: 0o700 })
    const info = await lstat(this.directory)
    if (!info.isDirectory() || info.uid !== process.getuid!() || (info.mode & 0o077))
      throw new Error("barrier directory must be private and owned by the operator")
    const lock = await fileLock(join(this.directory, "barrier.lock"))
    try {
      return await run()
    } finally {
      await lock.close()
    }
  }

  private async read() {
    const handle = await open(join(this.directory, "barrier.json"), constants.O_RDONLY | constants.O_NOFOLLOW).catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return undefined
        throw error
      },
    )
    if (!handle) return undefined
    try {
      const info = await handle.stat()
      if (!info.isFile() || info.uid !== process.getuid!() || (info.mode & 0o077))
        throw new Error("barrier record must be a private regular file owned by the operator")
      return Schema.decodeUnknownSync(Record)(JSON.parse(await handle.readFile("utf8")))
    } finally {
      await handle.close()
    }
  }

  private async syncDirectory() {
    const directory = await open(this.directory, constants.O_RDONLY | constants.O_DIRECTORY)
    try {
      await directory.sync()
    } finally {
      await directory.close()
    }
  }
}
