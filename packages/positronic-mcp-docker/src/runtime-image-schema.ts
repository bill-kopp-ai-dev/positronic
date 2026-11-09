import { Schema } from "effect"
import { RuntimePolicySchema } from "./runtime-policy-schema"

export * as RuntimeImageSchema from "./runtime-image-schema"

export const JobID = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/))
export const Digest = Schema.String.check(Schema.isPattern(/^sha256:[a-f0-9]{64}$/))
export const LocalBases = RuntimePolicySchema.MaintenanceFields.localBases
export const ManifestMediaType = Schema.Literals([
  "application/vnd.oci.image.manifest.v1+json",
  "application/vnd.docker.distribution.manifest.v2+json",
])
export const ImageName = Schema.String.check(
  Schema.isPattern(/^docker\.io\/positronic-build\/[a-f0-9]{64}:[a-f0-9]{64}$/),
)
export const LocalReference = Schema.String.check(
  Schema.isPattern(/^docker\.io\/positronic-build\/[a-f0-9]{64}:[a-f0-9]{64}@sha256:[a-f0-9]{64}$/),
)
export const IdentityFields = {
  imageName: Schema.optional(ImageName),
  configDigest: Schema.optional(Digest),
  manifestDigest: Schema.optional(Digest),
  manifestMediaType: Schema.optional(ManifestMediaType),
  localReference: Schema.optional(LocalReference),
  imageResolution: Schema.optional(Schema.Literals(["pending", "verified", "unverified", "legacy", "not-applicable"])),
}
export const LocalBase = Schema.Struct({
  jobId: JobID,
  imageId: Digest,
  imageName: ImageName,
  configDigest: Digest,
  manifestDigest: Digest,
  manifestMediaType: ManifestMediaType,
  localReference: LocalReference,
  platform: RuntimePolicySchema.MaintenanceFields.platform,
  scanSha256: JobID,
  sbomSha256: JobID,
  gate: RuntimePolicySchema.MaintenanceFields.rejectSeverities,
})
export const Removal = Schema.Struct({
  state: Schema.Literals(["pending", "completed", "uncertain"]),
  imageId: Digest,
  imageName: Schema.optional(ImageName),
  manifestDigest: Schema.optional(Digest),
  removed: Schema.optional(Digest),
  referenceRemoved: Schema.Boolean,
  contentRemoved: Schema.Boolean,
})

export const EffectiveRecipe = Schema.Struct({
  dockerfile: Schema.String,
  context: Schema.String,
  platform: RuntimePolicySchema.MaintenanceFields.platform,
  network: RuntimePolicySchema.MaintenanceFields.network,
  timeoutMs: RuntimePolicySchema.MaintenanceFields.timeoutMs,
  maxFiles: RuntimePolicySchema.MaintenanceFields.maxFiles,
  maxBytes: RuntimePolicySchema.MaintenanceFields.maxBytes,
  rejectSeverities: RuntimePolicySchema.MaintenanceFields.rejectSeverities,
  localBases: Schema.optional(LocalBases),
  recipeSha256: Schema.String,
})
