import type { Part } from "@opencode-ai/sdk/v2"

/** The kinds of assistant content the grouped history can collapse. */
export type GroupKind = "tool" | "reasoning"

/**
 * Identity of a group: the session, the message and the part that starts it.
 * The identity is stable while the window moves, so an expanded group keeps
 * its state when the page changes and comes back.
 */
export function groupID(sessionID: string, messageID: string, firstPartID: string) {
  return `${sessionID}/${messageID}/${firstPartID}`
}

export type SessionGroup = {
  id: string
  kind: GroupKind
  sessionID: string
  messageID: string
  firstPartID: string
  lastPartID: string
  parts: Part[]
}

export type GroupedItem =
  | { kind: "part"; part: Part }
  | { kind: "group"; group: SessionGroup }

/**
 * Which kinds may be collapsed, given the visibility preferences in effect.
 * A tool is only collapsible when tool details are visible and a thought only
 * when reasoning is shown, so a preference never loses its meaning.
 */
export type GroupVisibility = {
  tool: boolean
  reasoning: boolean
}

/**
 * Groups the contiguous tool and reasoning runs of one assistant message.
 *
 * A group ends at the limits of the message: text, a compaction divider, the
 * part a revert points at, any other part kind and the change between tools
 * and reasoning. A run of a single part is not a group, and a message that
 * carries a compaction divider or summarises a compaction is never grouped.
 */
export function groupParts(input: {
  sessionID: string
  messageID: string
  parts: Part[]
  revertPartID?: string
  summary?: boolean
  visibility: GroupVisibility
}): GroupedItem[] {
  if (input.summary || input.parts.some((part) => part.type === "compaction")) {
    return input.parts.map((part) => ({ kind: "part", part }) as GroupedItem)
  }

  const items: GroupedItem[] = []
  let run: { kind: GroupKind; parts: Part[] } | undefined
  let reverted = false

  const flush = () => {
    if (!run) return
    const first = run.parts[0]
    const last = run.parts[run.parts.length - 1]
    if (run.parts.length > 1) {
      items.push({
        kind: "group",
        group: {
          id: groupID(input.sessionID, input.messageID, first.id),
          kind: run.kind,
          sessionID: input.sessionID,
          messageID: input.messageID,
          firstPartID: first.id,
          lastPartID: last.id,
          parts: run.parts,
        },
      })
    } else {
      items.push({ kind: "part", part: first })
    }
    run = undefined
  }

  for (const part of input.parts) {
    // Content after the revert limit belongs to the undone region and is not
    // grouped; it renders as it does today.
    if (reverted) {
      items.push({ kind: "part", part })
      continue
    }
    if (input.revertPartID && part.id === input.revertPartID) {
      flush()
      items.push({ kind: "part", part })
      reverted = true
      continue
    }
    const kind = groupKind(part, input.visibility)
    if (!kind) {
      flush()
      items.push({ kind: "part", part })
      continue
    }
    if (run && run.kind !== kind) flush()
    if (!run) run = { kind, parts: [] }
    run.parts.push(part)
  }
  flush()

  return items
}

function groupKind(part: Part, visibility: GroupVisibility): GroupKind | undefined {
  if (part.type === "tool") return visibility.tool ? "tool" : undefined
  if (part.type === "reasoning") return visibility.reasoning ? "reasoning" : undefined
  return undefined
}

/** The label of the closed group. */
export function groupSummary(group: SessionGroup) {
  if (group.kind === "reasoning") return `${group.parts.length} thoughts`
  const names = [
    ...new Set(
      group.parts.flatMap((part) => (part.type === "tool" ? [part.tool] : [])),
    ),
  ]
  return `${group.parts.length} tool calls · ${names.join(", ")}`
}
