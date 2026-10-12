import type { MemoryNode, MemoryEdge } from "./types"
import { clean } from "@positronic/memory-graphify/presentation"
export interface DiagramLayout {
  readonly lines: readonly string[]
  readonly cells: readonly { x: number; y: number; text: string }[]
  readonly visibleIDs: readonly string[]
  readonly compact: boolean
  readonly truncated: boolean
  readonly supplemental: boolean
}
function label(value: string, width: number) {
  let result = ""
  for (const character of clean(value).replace(/\s+/g, " ")) {
    if (Bun.stringWidth(result + character) > width) break
    result += character
  }
  return result + " ".repeat(Math.max(0, width - Bun.stringWidth(result)))
}
export function layout(
  nodes: readonly MemoryNode[],
  edges: readonly MemoryEdge[],
  center: string,
  width: number,
  height: number,
  ascii = false,
  selectedID?: string,
): DiagramLayout {
  const central = nodes.find((node) => node.id === center)
  if (
    !central ||
    nodes.some(
      (node) =>
        node.scope !== central.scope || node.projectKey !== central.projectKey || node.sessionID !== central.sessionID,
    ) ||
    new Set(nodes.map((node) => node.id)).size !== nodes.length ||
    width < 95 ||
    height < 8
  )
    return { lines: [], cells: [], visibleIDs: [], compact: true, truncated: false, supplemental: false }
  const rows = Math.min(7, Math.floor((height - 3) / 3))
  const incoming = edges
    .filter((edge) => edge.targetID === center && edge.sourceID !== center)
    .toSorted((a, b) => `${a.relation}:${a.sourceID}`.localeCompare(`${b.relation}:${b.sourceID}`))
  const outgoing = edges
    .filter((edge) => edge.sourceID === center && edge.targetID !== center)
    .toSorted((a, b) => `${a.relation}:${a.targetID}`.localeCompare(`${b.relation}:${b.targetID}`))
  const cell = Math.floor((width - 26) / 3)
  const visibleIDs = [center]
  const lines: string[] = []
  const box = (id?: string) =>
    id
      ? `[${label((id === selectedID ? "▶ " : "") + (nodes.find((node) => node.id === id)?.content ?? id), cell)}]`
      : " ".repeat(cell + 2)
  const count = Math.max(1, Math.min(rows, Math.max(incoming.length, outgoing.length)))
  const vertical = ascii ? "|" : "│"
  const horizontal = ascii ? "-" : "─"
  lines.push(" ".repeat(cell + 7) + (ascii ? "+" : "┌") + horizontal.repeat(cell) + (ascii ? "+" : "┐"))
  for (let row = 0; row < count; row++) {
    const left = incoming[row],
      right = outgoing[row]
    if (left) visibleIDs.push(left.sourceID)
    if (right) visibleIDs.push(right.targetID)
    lines.push(
      `${box(left?.sourceID)}${left ? (ascii ? " --> " : " ──▶ ") : "     "}${vertical}${label(row === 0 ? (center === selectedID ? "▶ " : "") + central.content : "", cell)}${vertical}${right ? (ascii ? " --> " : " ──▶ ") : "     "}${box(right?.targetID)}`,
    )
    lines.push(
      `${label(left?.relation ?? "", cell + 7)}${vertical}${" ".repeat(cell)}${vertical}${label(right?.relation ?? "", cell + 7)}`,
    )
    lines.push(" ".repeat(cell + 7) + vertical + " ".repeat(cell) + vertical)
  }
  lines.push(" ".repeat(cell + 7) + (ascii ? "+" : "└") + horizontal.repeat(cell) + (ascii ? "+" : "┘"))
  return {
    lines,
    cells: lines.map((text, y) => ({ x: 0, y, text })),
    visibleIDs: [...new Set(visibleIDs)],
    compact: false,
    truncated: incoming.length > rows || outgoing.length > rows,
    supplemental:
      edges.some((edge) => edge.sourceID === edge.targetID || (edge.sourceID !== center && edge.targetID !== center)) ||
      incoming.some((edge) => outgoing.some((other) => other.targetID === edge.sourceID)),
  }
}
