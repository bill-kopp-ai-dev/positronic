import path from "path"
import { define } from "./internal"
import { Effect } from "effect"
import { FSUtil } from "../fs-util"
import { Global } from "../global"
import { ProviderV2 } from "../provider"

/** Copy keys already stored in the v1 auth file onto catalog providers. */
export const LegacyAuthPlugin = define({
  id: "legacy-auth",
  effect: Effect.fn(function* (ctx) {
    const fs = yield* FSUtil.Service
    const file = path.join(Global.Path.data, "auth.json")

    yield* ctx.catalog.transform(
      Effect.fn(function* (catalog) {
        const raw = yield* fs.readJson(file).pipe(Effect.catch(() => Effect.succeed(undefined)))
        if (!raw || typeof raw !== "object") return
        for (const [id, value] of Object.entries(raw)) {
          const key = secret(value)
          if (!key) continue
          const providerID = ProviderV2.ID.make(id)
          if (!catalog.provider.get(providerID)) continue
          catalog.provider.update(providerID, (provider) => {
            if (typeof provider.request.body.apiKey === "string") return
            provider.request.body.apiKey = key
          })
        }
      }),
    )
  }),
})

function secret(value: unknown) {
  if (!value || typeof value !== "object") return
  const record = value as Record<string, unknown>
  if ((record.type === "api" || record.type === "wellknown") && typeof record.key === "string" && record.key.length > 0)
    return record.key
  if (record.type === "oauth" && typeof record.access === "string" && record.access.length > 0) return record.access
}
