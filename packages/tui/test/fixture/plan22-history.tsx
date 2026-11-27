/** @jsxImportSource @opentui/solid */
/**
 * Plan 22, phase 5 — shared history view for the verification and the
 * comparison of the two views.
 *
 * The view renders one assistant message the way the session route renders
 * it: the detailed history renders every part on its own and the grouped
 * history collapses the contiguous runs of tools and reasoning. The switch
 * between them is the preference of the operator, read from the store the
 * route reads it from, so the view changes with the preference and not by a
 * flag of the fixture.
 */
import { createMemo, createSignal, For, Match, Switch } from "solid-js"
import { testRender } from "@opentui/solid"
import type { ScrollBoxRenderable } from "@opentui/core"
import type { Part, SessionStatus } from "@opencode-ai/sdk/v2"
import { KVProvider, useKV } from "../../src/context/kv"
import { ThemeProvider } from "../../src/context/theme"
import { TuiConfigProvider } from "../../src/config"
import { Group } from "../../src/routes/session/group"
import { groupedItems, type GroupedItem } from "../../src/routes/session/grouping"
import { adaptV2Message } from "../../src/context/sync"
import { operationStates } from "../../src/util/operation"
import { wait } from "../cli/cmd/tui/sync-fixture"
import { TestTuiContexts } from "./tui-environment"
import { createTuiResolvedConfig } from "./tui-runtime"

export const SESSION = "ses_plan22_view"
export const MESSAGE = "msg_plan22_view"

export const VISIBILITY = { tool: true, reasoning: true }

/** A legacy tool part of the detailed history. */
export function toolPart(
  id: string,
  tool = "read",
  input: { failure?: string; output?: string; metadata?: Record<string, unknown> } = {},
): Part {
  return {
    id,
    sessionID: SESSION,
    messageID: MESSAGE,
    type: "tool",
    callID: `call_${id}`,
    tool,
    state: input.failure
      ? {
          status: "error",
          input: { filePath: `${id}.md` },
          error: input.failure,
          metadata: input.metadata ?? {},
          time: { start: 1, end: 2 },
        }
      : {
          status: "completed",
          input: { filePath: `${id}.md` },
          output: input.output ?? `output of ${id}`,
          title: `${id}.md`,
          metadata: input.metadata ?? {},
          time: { start: 1, end: 2 },
        },
  }
}

/** A legacy reasoning part of the detailed history. */
export function reasoningPart(id: string): Part {
  return {
    id,
    sessionID: SESSION,
    messageID: MESSAGE,
    type: "reasoning",
    text: `thought of ${id}`,
    time: { start: 1, end: 2 },
  }
}

/** The parts a V2 assistant message reports, adapted by the real adapter. */
export function v2Parts(tools: Record<string, unknown>[]): Part[] {
  const adapted = adaptV2Message(SESSION, {
    type: "assistant",
    id: MESSAGE,
    time: { created: 1, completed: 2 },
    content: tools,
  })
  if (!adapted) throw new Error("the V2 message was not adapted")
  return adapted.parts
}

/** The items of a message in the view in effect. */
export function itemsOf(parts: Part[], grouped: boolean, revertPartID?: string): GroupedItem[] {
  return groupedItems({
    enabled: grouped,
    sessionID: SESSION,
    messageID: MESSAGE,
    parts,
    lastPartID: parts.at(-1)?.id,
    revertPartID,
    visibility: VISIBILITY,
  })
}

/** The frame of the view as one line, so a wrapped row still reads whole. */
export function normalize(frame: string) {
  return frame.replace(/\s+/g, " ").trim()
}

export type HistoryView = {
  app: Awaited<ReturnType<typeof testRender>>
  /** The rows the view produced: one per item it rendered. */
  rows: () => number
  frame: () => string
  normalized: () => string
  expanded: () => boolean
  toggle: () => void
  scroll: () => ScrollBoxRenderable | undefined
  /** The store the preference lives in. */
  kv: () => ReturnType<typeof useKV>
}

/**
 * Renders one assistant message in the view the preference asks for.
 *
 * The parts of the message are rendered as one row each, the way the route
 * renders them, and the group renders the very same rows when it opens.
 */
export async function renderHistory(input: {
  state: string
  parts: Part[]
  grouped?: boolean
  width?: number
  height?: number
  pendingCallIDs?: string[]
  childStatus?: (sessionID: string) => SessionStatus | undefined
}): Promise<HistoryView> {
  const width = input.width ?? 70
  const height = input.height ?? 20
  const [expanded, setExpanded] = createSignal(false)
  let scroll: ScrollBoxRenderable | undefined
  let store: ReturnType<typeof useKV> | undefined
  const operations = operationStates({
    parts: input.parts,
    childStatus: input.childStatus ?? (() => undefined),
  })

  function History() {
    const kv = useKV()
    store = kv
    const [grouped] = kv.signal("grouped_history", input.grouped ?? false)
    const items = createMemo(() => itemsOf(input.parts, grouped()))

    return (
      <scrollbox ref={(value: ScrollBoxRenderable) => (scroll = value)} height={height} width={width}>
        <For each={items()}>
          {(item) => (
            <Switch>
              <Match when={item.kind === "part" ? item : undefined}>
                {(part) => (
                  <box height={1}>
                    <text>{`detail ${part().part.id}`}</text>
                  </box>
                )}
              </Match>
              <Match when={item.kind === "group" ? item : undefined}>
                {(group) => (
                  <Group
                    group={group().group}
                    expanded={expanded()}
                    onToggle={() => setExpanded((value) => !value)}
                    lastPartID={group().group.lastPartID}
                    scroll={() => scroll}
                    pendingCallIDs={input.pendingCallIDs}
                    operations={operations}
                    render={(part) => (
                      <box height={1}>
                        <text>{`detail ${part.id}`}</text>
                      </box>
                    )}
                  />
                )}
              </Match>
            </Switch>
          )}
        </For>
      </scrollbox>
    )
  }

  const app = await testRender(
    () => (
      <TestTuiContexts paths={{ state: input.state }}>
        <TuiConfigProvider config={createTuiResolvedConfig()}>
          <KVProvider>
            <ThemeProvider mode="dark">
              <History />
            </ThemeProvider>
          </KVProvider>
        </TuiConfigProvider>
      </TestTuiContexts>
    ),
    { width, height },
  )

  await wait(() => scroll !== undefined)
  await app.renderOnce()
  await app.renderOnce()

  return {
    app,
    rows: () => scroll?.getChildren().length ?? 0,
    frame: () => app.captureCharFrame(),
    normalized: () => normalize(app.captureCharFrame()),
    expanded,
    toggle: () => setExpanded((value) => !value),
    scroll: () => scroll,
    kv: () => store!,
  }
}
