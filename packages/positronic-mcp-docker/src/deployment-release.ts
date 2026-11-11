export * as DeploymentRelease from "./deployment-release"

import { createHash } from "node:crypto"
import { constants } from "node:fs"
import { open, readFile } from "node:fs/promises"
import { join } from "node:path"
import { Schema } from "effect"
import { DeploymentSchema } from "./deployment-schema"

const strict = { parseOptions: { onExcessProperty: "error" as const } }

/** Canonical description of one deployed release. */
export const Manifest = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  version: Schema.String.check(Schema.isMinLength(1)),
  imageId: DeploymentSchema.Digest,
  buildRecord: DeploymentSchema.Digest,
  sourceCommit: Schema.String.check(Schema.isMinLength(1)),
  sourceTree: Schema.String.check(Schema.isMinLength(1)),
  hostExecutor: Schema.optional(DeploymentSchema.HostExecutor),
}).annotate(strict)

export type Manifest = typeof Manifest.Type

const BuildRecord = Schema.Struct({
  imageId: DeploymentSchema.Digest,
  commit: Schema.String.check(Schema.isMinLength(1)),
  sourceTree: Schema.String.check(Schema.isMinLength(1)),
  arguments: Schema.Struct({ POSITRONIC_VERSION: Schema.String.check(Schema.isMinLength(1)) }),
  hostExecutor: Schema.optional(DeploymentSchema.HostExecutor),
})

export const digest = (data: Uint8Array | string) =>
  `sha256:${createHash("sha256").update(data).digest("hex")}`

export const fileDigest = (path: string) => readFile(path).then((data) => digest(data))

/** Historical builds have a record but may predate release.json. The host must
 * still compare the resulting image identity with the Engine before use. */
export function manifestFromBuildRecord(bytes: Uint8Array) {
  const record = Schema.decodeUnknownSync(BuildRecord)(JSON.parse(Buffer.from(bytes).toString()))
  return Schema.decodeUnknownSync(Manifest)({
    schemaVersion: 1, version: record.arguments.POSITRONIC_VERSION, imageId: record.imageId,
    buildRecord: digest(bytes), sourceCommit: record.commit, sourceTree: record.sourceTree,
    ...(record.hostExecutor ? { hostExecutor: record.hostExecutor } : {}),
  })
}

/**
 * Identity of the candidate release, derived from the artifacts the canonical
 * build produced. The caller supplies the digest of the build record and the
 * image identity it observed; no filesystem path crosses this boundary.
 */
export const candidate = (input: {
  readonly imageId: string
  readonly buildRecord: string
  readonly version: string
  readonly hostExecutor?: DeploymentSchema.HostExecutor
}): DeploymentSchema.Candidate => ({
  imageId: input.imageId,
  buildRecord: input.buildRecord,
  version: input.version,
  ...(input.hostExecutor ? { hostExecutor: input.hostExecutor } : {}),
})

/**
 * Identity of the release and configuration that must survive a failed cut so
 * the driver can restore them. Both are digests of immutable artifacts.
 */
export const previous = (input: {
  readonly release: string
  readonly config: string
}): DeploymentSchema.Previous => ({
  release: input.release,
  config: input.config,
})

/** Reads the release manifest of a deployment directory. */
export const read = async (directory: string) =>
  Schema.decodeUnknownPromise(Manifest)(JSON.parse(await readFile(join(directory, "release.json"), "utf8")))

/** Validate the manifest against the exact canonical build record bytes before use. */
export async function verifiedManifest(directory: string) {
  const readRegular = async (name: string) => {
    const file = await open(join(directory, name), constants.O_RDONLY | constants.O_NOFOLLOW)
    try {
      if (!(await file.stat()).isFile()) throw new Error("deployment artifact is not a regular file")
      return await file.readFile()
    } finally {
      await file.close()
    }
  }
  const manifest = Schema.decodeUnknownSync(Manifest)(JSON.parse((await readRegular("release.json")).toString()))
  const bytes = await readRegular("build-record.json")
  const expected = manifestFromBuildRecord(bytes)
  if (
    expected.buildRecord !== manifest.buildRecord ||
    expected.imageId !== manifest.imageId ||
    expected.sourceCommit !== manifest.sourceCommit ||
    expected.sourceTree !== manifest.sourceTree ||
    expected.version !== manifest.version ||
    JSON.stringify(expected.hostExecutor) !== JSON.stringify(manifest.hostExecutor)
  ) throw new Error("deployment release artifact mismatch")
  return manifest
}

export async function verifiedCandidate(directory: string) {
  return candidate(await verifiedManifest(directory))
}
