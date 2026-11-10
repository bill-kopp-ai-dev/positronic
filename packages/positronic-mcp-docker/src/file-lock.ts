import { constants } from "node:fs"
import { mkdir, open } from "node:fs/promises"
import { dirname } from "node:path"

export class LockBusy extends Error {
  constructor(readonly device: string, readonly inode: string) {
    super("MCP inventory or execution backend is busy")
  }
}

/** Linux flock is attached to this process's open descriptor, across PID namespaces.
 * Never unlink the lock file: replacing its inode would admit a second writer.
 */
export async function fileLock(path: string, timeout = 2_500, existing = false, shared = false) {
  if (!existing) await mkdir(dirname(path), { recursive: true, mode: 0o700 })
  const handle = await open(path, constants.O_RDWR | constants.O_NOFOLLOW | (existing ? 0 : constants.O_CREAT), 0o600)
  const { dlopen } = await import("bun:ffi")
  const library = dlopen("libc.so.6", { flock: { args: ["i32", "i32"], returns: "i32" } })
  const info = await handle.stat()
  if (!info.isFile() || info.uid !== process.getuid!() || (info.mode & 0o077)) {
    await handle.close()
    library.close()
    throw new Error("MCP lock must be a private regular file owned by the operator")
  }
  const deadline = Date.now() + timeout
  while (library.symbols.flock(handle.fd, (shared ? 1 : 2) | 4) !== 0) {
    if (Date.now() >= deadline) {
      await handle.close()
      library.close()
      throw new LockBusy(String(info.dev), String(info.ino))
    }
    await Bun.sleep(25)
  }
  return {
    device: String(info.dev),
    inode: String(info.ino),
    close: async () => {
      await handle.close()
      library.close()
    },
  }
}
