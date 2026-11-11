export * as DeploymentSnapshot from "./deployment-snapshot"

import { constants } from "node:fs"
import { lstat, open, readdir, rename, unlink } from "node:fs/promises"
import { dirname, isAbsolute, join } from "node:path"
import { Schema } from "effect"
import { DeploymentRelease } from "./deployment-release"
import { DeploymentSchema } from "./deployment-schema"

const names = ["release.json", "build-record.json", "compose.json", "settings.json", "service.unit", "host-executable"] as const
type Name = typeof names[number]
const RecordSchema = Schema.Struct({
  version: Schema.Literal(1),
  imageId: DeploymentSchema.Digest,
  files: Schema.Struct({
    "release.json": DeploymentSchema.Digest, "build-record.json": DeploymentSchema.Digest,
    "compose.json": DeploymentSchema.Digest, "settings.json": DeploymentSchema.Digest,
    "service.unit": DeploymentSchema.Digest, "host-executable": DeploymentSchema.Digest,
  }),
  modes: Schema.Struct({
    "release.json": Schema.Number, "build-record.json": Schema.Number,
    "compose.json": Schema.Number, "settings.json": Schema.Number,
    "service.unit": Schema.Number, "host-executable": Schema.Number,
  }),
})

async function regular(path: string) {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW)
  try {
    if (!(await file.stat()).isFile()) throw new Error("snapshot source must be a regular file")
    return await file.readFile()
  } finally { await file.close() }
}

async function privateDirectory(directory: string) {
  const info = await lstat(directory)
  if (!info.isDirectory() || info.uid !== process.getuid!() || (info.mode & 0o077)) throw new Error("snapshot directory must be private")
}

/** Copy only explicitly configured host artifacts into a new private directory.
 * Image retention and restoration remain the host driver's responsibility. */
export async function capture(directory: string, sources: Readonly<Record<Exclude<Name, "release.json">, string> & { "release.json"?: string }>) {
  await privateDirectory(directory)
  if ((await readdir(directory)).length) throw new Error("snapshot directory must be empty")
  const readSource = async (path: string) => {
    const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW)
    try {
      const info = await file.stat()
      if (!info.isFile()) throw new Error("snapshot source must be a regular file")
      return { bytes: await file.readFile(), mode: info.mode & 0o777 }
    } finally { await file.close() }
  }
  const build = await readSource(sources["build-record.json"])
  const inputs = await Promise.all(names.map((name) => {
    if (name === "build-record.json") return build
    if (name === "release.json" && sources[name] === undefined) {
      return { bytes: Buffer.from(JSON.stringify(DeploymentRelease.manifestFromBuildRecord(build.bytes)) + "\n"), mode: 0o600 }
    }
    return readSource(sources[name]!)
  }))
  for (const [index, name] of names.entries()) {
    const file = await open(join(directory, name), constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600)
    try { await file.writeFile(inputs[index]!.bytes); await file.sync() } finally { await file.close() }
  }
  const candidate = await DeploymentRelease.verifiedCandidate(directory)
  const files = Object.fromEntries(names.map((name, index) => [name, DeploymentRelease.digest(inputs[index]!.bytes)]))
  const modes = Object.fromEntries(names.map((name, index) => [name, inputs[index]!.mode]))
  const record = Schema.decodeUnknownSync(RecordSchema)({ version: 1, imageId: candidate.imageId, files, modes })
  const data = JSON.stringify(record)
  const file = await open(join(directory, "snapshot.json"), constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600)
  try { await file.writeFile(data); await file.sync() } finally { await file.close() }
  const dir = await open(directory, constants.O_RDONLY | constants.O_DIRECTORY)
  try { await dir.sync() } finally { await dir.close() }
  return { release: record.files["release.json"], config: DeploymentRelease.digest(data) }
}

/** Verify identities before a driver uses any retained artifact. */
export async function verify(directory: string, expected: DeploymentSchema.Previous) {
  await privateDirectory(directory)
  const data = await regular(join(directory, "snapshot.json"))
  if (DeploymentRelease.digest(data) !== expected.config) throw new Error("snapshot identity mismatch")
  const record = Schema.decodeUnknownSync(RecordSchema)(JSON.parse(data.toString()))
  if (record.files["release.json"] !== expected.release) throw new Error("snapshot release mismatch")
  for (const name of names) {
    if (DeploymentRelease.digest(await regular(join(directory, name))) !== record.files[name]) throw new Error("snapshot artifact mismatch")
  }
  const candidate = await DeploymentRelease.verifiedCandidate(directory)
  if (candidate.imageId !== record.imageId) throw new Error("snapshot image mismatch")
  return { imageId: record.imageId, files: record.files, modes: record.modes }
}

const restoreNames = ["compose.json", "settings.json", "service.unit", "host-executable"] as const

/** Restore host-configured files only after verifying the complete snapshot.
 * The caller must stop the affected services and serialize other host writers.
 * Each rename is atomic, but a crash between renames requires reconciliation. */
export async function restore(directory: string, expected: DeploymentSchema.Previous, targets: Readonly<Record<typeof restoreNames[number], string>>) {
  const paths = restoreNames.map((name) => targets[name])
  if (!paths.every(isAbsolute) || new Set(paths).size !== paths.length) throw new Error("invalid restore targets")
  const snapshot = await verify(directory, expected)
  const contents = await Promise.all(restoreNames.map(async (name) => {
    const bytes = await regular(join(directory, name))
    if (DeploymentRelease.digest(bytes) !== snapshot.files[name]) throw new Error("snapshot artifact mismatch")
    const mode = snapshot.modes[name]
    if (!Number.isInteger(mode) || mode < 0 || mode > 0o777) throw new Error("invalid snapshot mode")
    const info = await lstat(targets[name])
    if (!info.isFile() || info.uid !== process.getuid!() || info.nlink !== 1) throw new Error("unsafe restore target")
    return { name, bytes, mode }
  }))
  const staged: string[] = []
  try {
    for (const item of contents) {
      const target = targets[item.name]
      const temporary = join(dirname(target), `.positronic-restore-${crypto.randomUUID()}`)
      const file = await open(temporary, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600)
      staged.push(temporary)
      try { await file.writeFile(item.bytes); await file.chmod(item.mode); await file.sync() } finally { await file.close() }
    }
    for (const [index, item] of contents.entries()) {
      await rename(staged[index]!, targets[item.name])
      const parent = await open(dirname(targets[item.name]), constants.O_RDONLY | constants.O_DIRECTORY)
      try { await parent.sync() } finally { await parent.close() }
    }
    for (const item of contents) {
      if (DeploymentRelease.digest(await regular(targets[item.name])) !== snapshot.files[item.name]) throw new Error("restored artifact mismatch")
    }
  } finally {
    await Promise.all(staged.map((path) => unlink(path).catch((error: NodeJS.ErrnoException) => { if (error.code !== "ENOENT") throw error })))
  }
}
