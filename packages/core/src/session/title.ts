export * as SessionTitle from "./title"

import { Prompt } from "./prompt"

// Mirrors the creation defaults in session.ts and the legacy guard in
// packages/opencode/src/session/session.ts.
const defaultPattern = /^(New session - |Child session - )\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/
const maxLength = 100

export function isDefaultTitle(title: string) {
  return defaultPattern.test(title)
}

/**
 * Deterministic local title from the first eligible promoted input.
 * Only prompt text is used — never reasoning, tool output, or secrets.
 * Returns undefined when there is no eligible text, keeping the
 * identifiable creation fallback.
 */
export function suggest(prompt: Pick<Prompt, "text">): string | undefined {
  const normalized = prompt.text.replace(/\s+/g, " ").trim()
  if (!normalized) return undefined
  return normalized.length > maxLength ? `${normalized.slice(0, maxLength - 3)}...` : normalized
}
