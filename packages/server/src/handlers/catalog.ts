import { ModelV2 } from "@opencode-ai/core/model"
import { ProviderV2 } from "@opencode-ai/core/provider"

export function publicCatalogItem<T extends ProviderV2.Info | ModelV2.Info>(item: T): T {
  const settings = item.api.settings && Object.fromEntries(Object.entries(item.api.settings).filter(([key]) => key !== "apiKey"))
  const body = Object.fromEntries(Object.entries(item.request.body).filter(([key]) => key !== "apiKey"))
  return { ...item, api: { ...item.api, settings }, request: { ...item.request, body } }
}
