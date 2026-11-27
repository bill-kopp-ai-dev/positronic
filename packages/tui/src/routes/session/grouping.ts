import type { Part, ToolPart } from "@opencode-ai/sdk/v2"
import { errorMessage } from "../../util/error"
import type { OperationState } from "../../util/operation"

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
  | { kind: "part"; part: Part; last: boolean }
  | { kind: "group"; group: SessionGroup; last: boolean }

/** A tool of the group that failed, with the error it reported. */
export type GroupFailure = {
  part: Part
  tool: string
  error: string
}

/** A tool of the group whose call finished while the work it started went on. */
export type GroupOperation = {
  part: ToolPart
  tool: string
  state: OperationState
}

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
  lastPartID?: string
  revertPartID?: string
  summary?: boolean
  visibility: GroupVisibility
}): GroupedItem[] {
  const isLast = (part: Part) => part.id === input.lastPartID

  if (input.summary || input.parts.some((part) => part.type === "compaction")) {
    return input.parts.map((part) => ({ kind: "part", part, last: isLast(part) }) as GroupedItem)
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
        last: isLast(last),
      })
    } else {
      items.push({ kind: "part", part: first, last: isLast(first) })
    }
    run = undefined
  }

  for (const part of input.parts) {
    // Content after the revert limit belongs to the undone region and is not
    // grouped; it renders as it does today.
    if (reverted) {
      items.push({ kind: "part", part, last: isLast(part) })
      continue
    }
    if (input.revertPartID && part.id === input.revertPartID) {
      flush()
      items.push({ kind: "part", part, last: isLast(part) })
      reverted = true
      continue
    }
    const kind = groupKind(part, input.visibility)
    if (!kind) {
      flush()
      items.push({ kind: "part", part, last: isLast(part) })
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

/**
 * The items of an assistant message: the detailed history while the grouped
 * history is off, the groups when it is on.
 *
 * Both views mark the same part as the last one of the message. That flag is
 * what tells the renderers whether the message is still open, so the grouped
 * view cannot change the policy of an incomplete historical message.
 */
export function groupedItems(input: {
  enabled: boolean
  sessionID: string
  messageID: string
  parts: Part[]
  lastPartID?: string
  revertPartID?: string
  summary?: boolean
  visibility: GroupVisibility
}): GroupedItem[] {
  if (!input.enabled) {
    return input.parts.map(
      (part) => ({ kind: "part", part, last: part.id === input.lastPartID }) as GroupedItem,
    )
  }
  return groupParts(input)
}

/** The tools of the group that failed, with the error they reported. */
export function groupFailures(group: SessionGroup): GroupFailure[] {
  return group.parts.flatMap((part) =>
    part.type === "tool" && part.state.status === "error"
      ? [{ part, tool: part.tool, error: errorMessage(part.state.error) }]
      : [],
  )
}

/**
 * The tools of the group whose call finished while the operation it started
 * went on. The closed group names them, so the work that outlived the call
 * is never hidden behind the summary.
 */
export function groupOperations(
  group: SessionGroup,
  operations: ReadonlyMap<string, OperationState>,
): GroupOperation[] {
  return group.parts.flatMap((part) => {
    if (part.type !== "tool") return []
    const state = operations.get(part.id)
    if (!state?.active) return []
    return [{ part, tool: part.tool, state }]
  })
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
