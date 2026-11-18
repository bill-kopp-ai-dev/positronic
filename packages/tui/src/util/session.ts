export function isDefaultTitle(title: string) {
  return /^(New session - |Child session - )\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(title)
}

const titleMaxLength = 100

/**
 * Local, deterministic suggestion shown when renaming a session that still has
 * its creation-default title. Read-only: nothing is written until the operator
 * confirms the rename. Mirrors the core SessionTitle.suggest normalization.
 */
export function suggestTitle(text: string): string | undefined {
  const normalized = text.replace(/\s+/g, " ").trim()
  if (!normalized) return undefined
  return normalized.length > titleMaxLength ? `${normalized.slice(0, titleMaxLength - 3)}...` : normalized
}
