import { Schema } from "effect"
import { RuntimePolicySchema } from "./runtime-policy-schema"

export * as RuntimeImageSchema from "./runtime-image-schema"

export const EffectiveRecipe = Schema.Struct({
  dockerfile: Schema.String,
  context: Schema.String,
  platform: RuntimePolicySchema.MaintenanceFields.platform,
  network: RuntimePolicySchema.MaintenanceFields.network,
  timeoutMs: RuntimePolicySchema.MaintenanceFields.timeoutMs,
  maxFiles: RuntimePolicySchema.MaintenanceFields.maxFiles,
  maxBytes: RuntimePolicySchema.MaintenanceFields.maxBytes,
  rejectSeverities: RuntimePolicySchema.MaintenanceFields.rejectSeverities,
  recipeSha256: Schema.String,
})
