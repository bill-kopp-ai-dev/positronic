import { Schema } from "effect"
import type { IndexApp } from "./schema"

const Hash = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/))
const Digest = Schema.String.check(Schema.isPattern(/^[a-z0-9][a-z0-9._:/-]{0,199}@sha256:[a-f0-9]{64}$/))

export const App = Schema.Struct({
  id: Schema.String,
  mcpName: Schema.String,
  version: Schema.String,
  repositoryDigest: Digest,
  platform: Schema.Literal("linux/amd64"),
  manifestSha256: Hash,
  serverJsonSha256: Hash,
})
export const Lock = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  snapshotSha256: Hash,
  apps: Schema.Array(App),
})
export type Lock = Schema.Schema.Type<typeof Lock>

/** Whitelist the evidence fields: never copy runtime config, env, or secret references. */
export function generate(snapshotSha256: string, apps: readonly IndexApp[]): Lock {
  return Schema.decodeUnknownSync(Lock)({
    schemaVersion: 1,
    snapshotSha256,
    apps: [...apps].sort((a, b) => a.id.localeCompare(b.id)).map((app) => ({
      id: app.id,
      mcpName: app.mcpName,
      version: app.version,
      repositoryDigest: app.repositoryDigest,
      platform: app.platform,
      manifestSha256: app.manifestSha256,
      serverJsonSha256: app.serverJsonSha256,
    })),
  })
}

export * as CapabilitiesLock from "./capabilities-lock"
