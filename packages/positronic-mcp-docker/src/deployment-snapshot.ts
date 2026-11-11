export * as DeploymentSnapshot from "./deployment-snapshot"

import { constants } from "node:fs"
import { lstat, open, readdir, rename, unlink } from "node:fs/promises"
import { dirname, isAbsolute, join } from "node:path"
import { Schema } from "effect"
import { DeploymentRelease } from "./deployment-release"
import { DeploymentSchema } from "./deployment-schema"

const Name = Schema.String.check(Schema.isPattern(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/))
const RecordSchema = Schema.Struct({
  version: Schema.Literal(2),
  imageId: DeploymentSchema.Digest,
  files: Schema.Record(Name, DeploymentSchema.Digest),
  modes: Schema.Record(Name, Schema.Number),
  groups: Schema.Record(Name, Schema.Number),
  destinations: Schema.Record(Name, Schema.String),
  owner: Schema.Number,
  effectiveConfig: Schema.optional(DeploymentSchema.Digest),
  hostInventory: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
})

function validateSources(sources: Readonly<Record<string, string | undefined>>) {
  const names = [...new Set(["release.json", ...Object.keys(sources)])].sort()
  if (
    !sources["build-record.json"] ||
    !sources["compose.json"] ||
    names.includes("snapshot.json") ||
    names.some((name) => !Schema.is(Name)(name) || ["__proto__", "constructor", "prototype"].includes(name)) ||
    Object.values(sources).some((path) => path !== undefined && !isAbsolute(path))
  )
    throw new Error("invalid snapshot inventory")
  const paths = Object.values(sources).filter((path): path is string => path !== undefined)
  if (new Set(paths).size !== paths.length) throw new Error("duplicate snapshot destinations")
  return names
}

async function regular(path: string) {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW)
  try {
    if (!(await file.stat()).isFile()) throw new Error("snapshot source must be a regular file")
    return await file.readFile()
  } finally {
    await file.close()
  }
}

async function privateDirectory(directory: string) {
  const info = await lstat(directory)
  if (!info.isDirectory() || info.uid !== process.getuid!() || info.mode & 0o077)
    throw new Error("snapshot directory must be private")
}

/** Copy only explicitly configured host artifacts into a new private directory.
 * Image retention and restoration remain the host driver's responsibility. */
export async function capture(
  directory: string,
  sources: Readonly<Record<string, string | undefined>>,
  effectiveConfig?: string,
  hostInventory?: Readonly<Record<string, unknown>>,
) {
  const names = validateSources(sources)
  await privateDirectory(directory)
  if ((await readdir(directory)).length) throw new Error("snapshot directory must be empty")
  const readSource = async (path: string) => {
    const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW)
    try {
      const info = await file.stat()
      if (
        !info.isFile() ||
        info.uid !== process.getuid!() ||
        info.nlink !== 1 ||
        info.mode & 0o7022 ||
        ![process.getgid!(), ...process.getgroups!()].includes(info.gid)
      )
        throw new Error("snapshot source must be an owner-controlled regular file")
      return { bytes: await file.readFile(), mode: info.mode & 0o777, group: info.gid }
    } finally {
      await file.close()
    }
  }
  const build = await readSource(sources["build-record.json"]!)
  const inputs = await Promise.all(
    names.map((name) => {
      if (name === "build-record.json") return build
      if (name === "release.json" && sources[name] === undefined) {
        return {
          bytes: Buffer.from(JSON.stringify(DeploymentRelease.manifestFromBuildRecord(build.bytes)) + "\n"),
          mode: 0o600,
          group: process.getgid!(),
        }
      }
      return readSource(sources[name]!)
    }),
  )
  for (const [index, name] of names.entries()) {
    const file = await open(
      join(directory, name),
      constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
      0o600,
    )
    try {
      await file.writeFile(inputs[index]!.bytes)
      await file.sync()
    } finally {
      await file.close()
    }
  }
  const candidate = await DeploymentRelease.verifiedCandidate(directory)
  const files = Object.fromEntries(names.map((name, index) => [name, DeploymentRelease.digest(inputs[index]!.bytes)]))
  const modes = Object.fromEntries(names.map((name, index) => [name, inputs[index]!.mode]))
  const record = Schema.decodeUnknownSync(RecordSchema)({
    version: 2,
    imageId: candidate.imageId,
    files,
    modes,
    groups: Object.fromEntries(names.map((name, index) => [name, inputs[index]!.group])),
    owner: process.getuid!(),
    ...(effectiveConfig ? { effectiveConfig } : {}),
    ...(hostInventory ? { hostInventory } : {}),
    destinations: Object.fromEntries(
      Object.entries(sources).filter(
        ([name, path]) => name !== "release.json" && name !== "build-record.json" && path !== undefined,
      ),
    ),
  })
  const data = JSON.stringify(record)
  const file = await open(
    join(directory, "snapshot.json"),
    constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
    0o600,
  )
  try {
    await file.writeFile(data)
    await file.sync()
  } finally {
    await file.close()
  }
  const dir = await open(directory, constants.O_RDONLY | constants.O_DIRECTORY)
  try {
    await dir.sync()
  } finally {
    await dir.close()
  }
  const identity = { release: record.files["release.json"], config: DeploymentRelease.digest(data) }
  await checkSources(directory, identity, sources)
  return identity
}

/** Verify identities before a driver uses any retained artifact. */
export async function verify(directory: string, expected: DeploymentSchema.Previous) {
  await privateDirectory(directory)
  const data = await regular(join(directory, "snapshot.json"))
  if (DeploymentRelease.digest(data) !== expected.config) throw new Error("snapshot identity mismatch")
  const value: unknown = JSON.parse(data.toString())
  if (typeof value === "object" && value !== null && "version" in value && value.version === 1)
    throw new Error("legacy snapshot requires explicit recapture with a complete host inventory")
  const record = Schema.decodeUnknownSync(RecordSchema)(value)
  if (record.files["release.json"] !== expected.release) throw new Error("snapshot release mismatch")
  const names = validateSources({ ...record.destinations, "build-record.json": join(directory, "build-record.json") })
  const fileNames = Object.keys(record.files).sort()
  if (
    record.owner !== process.getuid!() ||
    !fileNames.includes("release.json") ||
    !fileNames.includes("build-record.json") ||
    Object.values(record.modes).some((mode) => !Number.isInteger(mode) || mode < 0 || mode > 0o777) ||
    JSON.stringify(Object.keys(record.modes).sort()) !== JSON.stringify(fileNames) ||
    JSON.stringify(Object.keys(record.groups).sort()) !== JSON.stringify(fileNames) ||
    Object.values(record.groups).some((group) => !Number.isInteger(group) || group < 0) ||
    JSON.stringify(names) !== JSON.stringify(fileNames)
  )
    throw new Error("snapshot inventory mismatch")
  for (const name of fileNames) {
    if (DeploymentRelease.digest(await regular(join(directory, name))) !== record.files[name])
      throw new Error("snapshot artifact mismatch")
  }
  const candidate = await DeploymentRelease.verifiedCandidate(directory)
  if (candidate.imageId !== record.imageId) throw new Error("snapshot image mismatch")
  return {
    imageId: record.imageId,
    files: record.files,
    modes: record.modes,
    groups: record.groups,
    destinations: record.destinations,
    effectiveConfig: record.effectiveConfig,
    hostInventory: record.hostInventory,
  }
}

/** Confirm every input still matches the captured bytes and permissions. */
export async function checkSources(
  directory: string,
  expected: DeploymentSchema.Previous,
  sources: Readonly<Record<string, string | undefined>>,
) {
  const snapshot = await verify(directory, expected)
  for (const [name, path] of Object.entries(sources)) {
    if (path === undefined) continue
    const info = await lstat(path)
    if (
      !info.isFile() ||
      info.uid !== process.getuid!() ||
      info.nlink !== 1 ||
      (info.mode & 0o777) !== snapshot.modes[name] ||
      info.gid !== snapshot.groups[name] ||
      DeploymentRelease.digest(await regular(path)) !== snapshot.files[name]
    )
      throw new Error("snapshot source changed during capture")
  }
}

/** Restore host-configured files only after verifying the complete snapshot.
 * The caller must stop the affected services and serialize other host writers.
 * Each rename is atomic, but a crash between renames requires reconciliation.
 * checkpoint can persist progress after each durable rename; its failure stops restoration. */
export async function restore(
  directory: string,
  expected: DeploymentSchema.Previous,
  targets: Readonly<Record<string, string>>,
  checkpoint?: (id: string) => Promise<void>,
) {
  const restoreNames = Object.keys(targets).sort()
  const paths = restoreNames.map((name) => targets[name])
  if (!paths.every(isAbsolute) || new Set(paths).size !== paths.length) throw new Error("invalid restore targets")
  const snapshot = await verify(directory, expected)
  if (
    JSON.stringify(restoreNames) !== JSON.stringify(Object.keys(snapshot.destinations).sort()) ||
    restoreNames.some((name) => targets[name] !== snapshot.destinations[name])
  )
    throw new Error("snapshot restore inventory mismatch")
  const contents = await Promise.all(
    restoreNames.map(async (name) => {
      const bytes = await regular(join(directory, name))
      if (DeploymentRelease.digest(bytes) !== snapshot.files[name]) throw new Error("snapshot artifact mismatch")
      const mode = snapshot.modes[name]
      if (!Number.isInteger(mode) || mode < 0 || mode > 0o777) throw new Error("invalid snapshot mode")
      const info = await lstat(targets[name])
      if (!info.isFile() || info.uid !== process.getuid!() || info.nlink !== 1) throw new Error("unsafe restore target")
      return { name, bytes, mode, group: snapshot.groups[name] }
    }),
  )
  const staged: string[] = []
  try {
    for (const item of contents) {
      const target = targets[item.name]
      const temporary = join(dirname(target), `.positronic-restore-${crypto.randomUUID()}`)
      const file = await open(
        temporary,
        constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
        0o600,
      )
      staged.push(temporary)
      try {
        await file.writeFile(item.bytes)
        await file.chown(process.getuid!(), item.group)
        await file.chmod(item.mode)
        await file.sync()
      } finally {
        await file.close()
      }
    }
    for (const [index, item] of contents.entries()) {
      await rename(staged[index]!, targets[item.name])
      const parent = await open(dirname(targets[item.name]), constants.O_RDONLY | constants.O_DIRECTORY)
      try {
        await parent.sync()
      } finally {
        await parent.close()
      }
      await checkpoint?.(item.name)
    }
    for (const item of contents) {
      if (DeploymentRelease.digest(await regular(targets[item.name])) !== snapshot.files[item.name])
        throw new Error("restored artifact mismatch")
    }
  } finally {
    await Promise.all(
      staged.map((path) =>
        unlink(path).catch((error: NodeJS.ErrnoException) => {
          if (error.code !== "ENOENT") throw error
        }),
      ),
    )
  }
}
