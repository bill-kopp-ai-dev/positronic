import { displaySlice } from "./display"

export function stripPromptPartIDs<Part extends { id: string; messageID: string; sessionID: string }>(part: Part) {
  const { id: _id, messageID: _messageID, sessionID: _sessionID, ...rest } = part
  return rest
}

export function expandPastedTextPlaceholders(text: string, parts: readonly unknown[]) {
  return parts.reduce<string>((result, part) => {
    if (!isPastedTextPart(part)) return result
    return result.replace(part.source.text.value, part.text)
  }, text)
}

function isPastedTextPart(part: unknown): part is { type: "text"; text: string; source: { text: { value: string } } } {
  if (!part || typeof part !== "object" || !("type" in part) || part.type !== "text") return false
  if (!("text" in part) || typeof part.text !== "string" || !("source" in part)) return false
  const source = part.source
  if (!source || typeof source !== "object" || !("text" in source)) return false
  const text = source.text
  return Boolean(text && typeof text === "object" && "value" in text && typeof text.value === "string")
}

export function pastedTextPart(content: string, marker: string, start: number, end: number) {
  return {
    type: "text" as const,
    text: content,
    source: {
      text: {
        start,
        end,
        value: marker,
      },
    },
  }
}

// A pasted part keeps the marker in the input and the pasted content in the
// part. The extmark sync keeps `source.text.start/end` on the live range of
// that marker, so the expansion follows the marker the operator typed and
// edited instead of the position it had when the paste happened.
export function trackedPastedTextRanges(parts: readonly unknown[], input: string) {
  return parts.flatMap((part) => {
    if (!isTrackedTextPart(part)) return []
    if (part.source.text.end <= part.source.text.start || displaySlice(input, part.source.text.start, part.source.text.end) !== part.source.text.value) return []
    return [{ start: part.source.text.start, end: part.source.text.end, text: part.text }]
  })
}

function isTrackedTextPart(
  part: unknown,
): part is { type: "text"; text: string; source: { text: { start: number; end: number; value: string } } } {
  if (!part || typeof part !== "object" || !("type" in part) || part.type !== "text") return false
  if (!("text" in part) || typeof part.text !== "string" || !("source" in part)) return false
  const source = part.source
  if (!source || typeof source !== "object" || !("text" in source)) return false
  const text = source.text
  if (!text || typeof text !== "object") return false
  if (!("start" in text) || !("end" in text) || !("value" in text)) return false
  return typeof text.start === "number" && typeof text.end === "number" && typeof text.value === "string"
}

export function expandTrackedPastedText(text: string, ranges: { start: number; end: number; text: string }[]) {
  return ranges
    .filter((part) => part.end > part.start)
    .sort((a, b) => b.start - a.start)
    .reduce((result, part) => displaySlice(result, 0, part.start) + part.text + displaySlice(result, part.end), text)
}
