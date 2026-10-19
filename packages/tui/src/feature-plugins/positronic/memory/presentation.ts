import { clean } from "@positronic/memory-graphify/presentation"

/** Limit labels by terminal cells, preserving wide characters and an explicit ellipsis. */
export function clip(value: string, width: number) {
  const text = clean(value).replace(/\s+/g, " ").trim()
  if (width <= 0) return ""
  if (Bun.stringWidth(text) <= width) return text
  let result = ""
  for (const item of new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text)) {
    if (Bun.stringWidth(result + item.segment) > width - 1) break
    result += item.segment
  }
  return result + "…"
}

export function date(value: string | undefined) {
  if (!value) return "never"
  const parsed = new Date(value)
  if (!Number.isFinite(parsed.getTime())) return clean(value)
  return parsed.toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" })
}

export function duration(ms: number) {
  return ms >= 60000 ? `${Math.ceil(ms / 60000)} min` : `${Math.ceil(ms / 1000)} sec`
}
