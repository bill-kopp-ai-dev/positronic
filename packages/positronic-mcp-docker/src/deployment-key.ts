export * as DeploymentKey from "./deployment-key"

import { generateKeyPairSync } from "node:crypto"
import { constants } from "node:fs"
import { lstat, open, realpath, unlink } from "node:fs/promises"
import { isAbsolute, join, normalize } from "node:path"

/** Provision a new authority only in an explicitly selected private host directory. */
export async function provision(directory: string) {
  if (!isAbsolute(directory) || normalize(directory) !== directory) throw new Error("key directory must be canonical and absolute")
  const info = await lstat(directory)
  if (!info.isDirectory() || info.uid !== process.getuid!() || (info.mode & 0o077)) throw new Error("key directory must be private and owned")
  if (await realpath(directory) !== directory) throw new Error("key directory must not traverse symlinks")
  const keys = generateKeyPairSync("ed25519")
  const privateKey = keys.privateKey.export({ type: "pkcs8", format: "pem" })
  const publicKey = keys.publicKey.export({ type: "spki", format: "pem" })
  const files = [join(directory, "deployment-private.pem"), join(directory, "deployment-public.pem")]
  const created: string[] = []
  try {
    for (const [index, path] of files.entries()) {
      const file = await open(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600)
      created.push(path)
      try { await file.writeFile(index === 0 ? privateKey : publicKey); await file.sync() } finally { await file.close() }
    }
    const parent = await open(directory, constants.O_RDONLY | constants.O_DIRECTORY)
    try { await parent.sync() } finally { await parent.close() }
    return { privateKey: files[0]!, publicKey: files[1]! }
  } catch (error) {
    await Promise.all(created.map((path) => unlink(path)))
    throw error
  }
}
