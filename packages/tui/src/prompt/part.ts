import { displaySlice, promptOffsetWidth } from "./display"
import type { PromptInfo } from "./history"

export function reconcilePromptParts(
  parts: PromptInfo["parts"],
  indexes: Map<number, number>,
  removed: Map<number, PromptInfo["parts"][number]>,
  marks: { id: number; start: number; end: number }[],
) {
  const live = new Set(marks.map((mark) => mark.id))
  for (const [id, index] of indexes) {
    const part = parts[index]
    if (!live.has(id) && part) removed.set(id, structuredClone(part))
  }
  const next = parts.filter((part) => part.type === "file" && !part.source?.text)
  const nextIndexes = new Map<number, number>()
  for (const mark of marks) {
    const index = indexes.get(mark.id)
    const part = index === undefined ? removed.get(mark.id) : parts[index]
    if (!part) continue
    removed.delete(mark.id)
    if (part.type === "agent" && part.source) {
      part.source.start = mark.start
      part.source.end = mark.end
    }
    if ((part.type === "file" || part.type === "text") && part.source?.text) {
      part.source.text.start = mark.start
      part.source.text.end = mark.end
    }
    nextIndexes.set(mark.id, next.length)
    next.push(part)
  }
  return { parts: next, indexes: nextIndexes }
}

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

export function expandSelectedPastedText(input: string, parts: readonly unknown[], selection: { start: number; end: number }) {
  const ranges = trackedPastedTextRanges(parts, input)
    .filter((range) => range.start >= selection.start && range.end <= selection.end)
    .map((range) => ({ ...range, start: range.start - selection.start, end: range.end - selection.start }))
  return expandTrackedPastedText(displaySlice(input, selection.start, selection.end), ranges)
}

export function preparePromptPayload(input: string, parts: PromptInfo["parts"], editorText?: string) {
  const text = expandTrackedPastedText(input, trackedPastedTextRanges(parts, input))
  return {
    text: editorText ? `${editorText}\n\n${text}` : text,
    files: parts.flatMap((part) => part.type === "file" ? [{ uri: part.url, mime: part.mime, name: part.filename }] : []),
    agents: parts.flatMap((part) => part.type === "agent" ? [{ name: part.name }] : []),
  }
}

export function restoreEditedMentions(input: string, parts: PromptInfo["parts"]) {
  let searchFrom = 0
  return parts.flatMap((part) => {
    const source = part.type === "agent" ? part.source : part.type === "file" ? part.source?.text : undefined
    if (!source) return [part]
    const index = input.indexOf(source.value, searchFrom)
    if (index < 0) return []
    searchFrom = index + source.value.length
    const start = promptOffsetWidth(input.slice(0, index))
    const end = start + promptOffsetWidth(source.value)
    if (part.type === "agent" && part.source) return [{ ...part, source: { ...part.source, start, end } }]
    if (part.type === "file" && part.source?.text) return [{ ...part, source: { ...part.source, text: { ...part.source.text, start, end } } }]
    return [part]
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
