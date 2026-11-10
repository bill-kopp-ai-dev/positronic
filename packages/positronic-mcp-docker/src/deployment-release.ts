export * as DeploymentRelease from "./deployment-release"

import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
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
}).annotate(strict)

export type Manifest = typeof Manifest.Type

export const digest = (data: Uint8Array | string) =>
  `sha256:${createHash("sha256").update(data).digest("hex")}`

export const fileDigest = (path: string) => readFile(path).then((data) => digest(data))

/**
 * Identity of the candidate release, derived from the artifacts the canonical
 * build produced. The caller supplies the digest of the build record and the
 * image identity it observed; no filesystem path crosses this boundary.
 */
export const candidate = (input: {
  readonly imageId: string
  readonly buildRecord: string
  readonly version: string
}): DeploymentSchema.Candidate => ({
  imageId: input.imageId,
  buildRecord: input.buildRecord,
  version: input.version,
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
