import { Schema } from "effect"

const PositiveInteger = Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(1), Schema.isLessThanOrEqualTo(Number.MAX_SAFE_INTEGER))
export const Profile = Schema.Struct({
  memoryMiB: Schema.optional(PositiveInteger),
  cpus: Schema.optional(Schema.Number.check(Schema.isGreaterThan(0), Schema.isLessThanOrEqualTo(1024))),
  cpuShares: Schema.optional(Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(2), Schema.isLessThanOrEqualTo(262144))),
  pidsLimit: Schema.optional(PositiveInteger),
  readOnly: Schema.optional(Schema.Boolean),
})
export type Profile = Schema.Schema.Type<typeof Profile>

export function argumentsFor(profile?: Profile): string[] {
  if (!profile) return []
  Schema.decodeUnknownSync(Profile)(profile)
  return [
    ...(profile.memoryMiB ? ["--memory", `${profile.memoryMiB}m`, "--memory-swap", `${profile.memoryMiB}m`] : []),
    ...(profile.cpus ? ["--cpus", String(profile.cpus)] : []),
    ...(profile.cpuShares ? ["--cpu-shares", String(profile.cpuShares)] : []),
    ...(profile.pidsLimit ? ["--pids-limit", String(profile.pidsLimit)] : []),
    ...(profile.readOnly ? ["--read-only"] : []),
  ]
}

export * as ContainerResources from "./container-resources"
