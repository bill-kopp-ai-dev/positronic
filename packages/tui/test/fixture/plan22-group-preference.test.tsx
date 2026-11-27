/** @jsxImportSource @opentui/solid */
/**
 * Plan 22, phase 3 — preference and access to the details.
 *
 * The grouped history is an opt-in preference: the initial configuration opens
 * the detailed history, and the operator turns the grouping on. A closed group
 * never hides a failure or an action request, and the parts it holds stay
 * reachable, so the diffs, the outputs, the selection, the copy, the export and
 * the navigation by message keep their meaning. An incomplete historical
 * message follows the rendering policy of the Plan 13 in both views.
 */
import { describe, expect, test } from "bun:test"
import { testRender } from "@opentui/solid"
import { createMockMouse } from "@opentui/core/testing"
import type { ScrollBoxRenderable } from "@opentui/core"
import { createSignal } from "solid-js"
import type { AssistantMessage, Part } from "@opencode-ai/sdk/v2"
import { KVProvider, useKV } from "../../src/context/kv"
import { ThemeProvider } from "../../src/context/theme"
import { TuiConfigProvider } from "../../src/config"
import { TuiKeybind } from "../../src/config/keybind"
import { Group, groupDOMID } from "../../src/routes/session/group"
import { groupID, groupedItems, type GroupedItem } from "../../src/routes/session/grouping"
import { assistantPartStillStreaming } from "../../src/routes/session/streaming-part"
import { formatTranscript } from "../../src/util/transcript"
import { wait } from "../cli/cmd/tui/sync-fixture"
import { TestTuiContexts } from "./tui-environment"
import { createTuiResolvedConfig } from "./tui-runtime"
import { tmpdir } from "./fixture"

const SESSION = "ses_plan22_preference"
const MESSAGE = "msg_plan22_assistant"
const VISIBLE = { tool: true, reasoning: true }

function toolPart(id: string, tool = "read", failure?: string): Part {
  return {
    id,
    sessionID: SESSION,
    messageID: MESSAGE,
    type: "tool",
    callID: `call_${id}`,
    tool,
    state: failure
      ? {
          status: "error",
          input: { filePath: `${id}.md` },
          error: failure,
          metadata: {},
          time: { start: 1, end: 2 },
        }
      : {
          status: "completed",
          input: { filePath: `${id}.md` },
          output: `output of ${id}`,
          title: `${id}.md`,
          metadata: {},
          time: { start: 1, end: 2 },
        },
  }
}

function items(parts: Part[], enabled: boolean): GroupedItem[] {
  return groupedItems({
    enabled,
    sessionID: SESSION,
    messageID: MESSAGE,
    parts,
    lastPartID: parts[parts.length - 1]?.id,
    visibility: VISIBLE,
  })
}

describe("plan 22 phase 3 — preference and access to the details", () => {
  test("the initial configuration opens the detailed history", async () => {
    await using tmp = await tmpdir()
    await Bun.write(`${tmp.path}/kv.json`, "{}")
    let grouped: (() => boolean) | undefined
    let store: ReturnType<typeof useKV> | undefined

    function Preference() {
      const kv = useKV()
      const [signal] = kv.signal("grouped_history", false)
      grouped = signal
      store = kv
      return <text>{signal() ? "grouped" : "detailed"}</text>
    }

    const app = await testRender(
      () => (
        <TestTuiContexts paths={{ state: tmp.path }}>
          <TuiConfigProvider config={createTuiResolvedConfig()}>
            <KVProvider>
              <ThemeProvider mode="dark">
                <Preference />
              </ThemeProvider>
            </KVProvider>
          </TuiConfigProvider>
        </TestTuiContexts>
      ),
      { width: 40, height: 4 },
    )

    try {
      await wait(() => grouped !== undefined)
      await app.renderOnce()
      expect(grouped?.()).toBe(false)
      expect(app.captureCharFrame()).toContain("detailed")

      // The preference is the only switch of the view: the operator turns the
      // grouping on and the history becomes grouped.
      store?.set("grouped_history", true)
      await app.renderOnce()
      expect(grouped?.()).toBe(true)
      expect(app.captureCharFrame()).toContain("grouped")
    } finally {
      app.renderer.destroy()
    }
  })

  test("the grouped view holds the very parts the detailed view renders", () => {
    const parts = [toolPart("prt_a"), toolPart("prt_b"), toolPart("prt_c")]

    const detailed = items(parts, false)
    expect(detailed.every((item) => item.kind === "part")).toBe(true)

    const grouped = items(parts, true)
    expect(grouped).toHaveLength(1)
    const group = grouped[0].kind === "group" ? grouped[0].group : undefined
    expect(group?.parts.map((part) => part.id)).toEqual(parts.map((part) => part.id))
    // The group holds the very parts of the message, so whatever the detailed
    // view shows of them, the open group shows as well.
    expect(group?.parts[0]).toBe(parts[0])
    expect(group?.parts[2]).toBe(parts[2])
  })

  test("the preference is exposed to the operator as a bindable command", () => {
    expect(TuiKeybind.CommandMap.session_toggle_grouped).toBe("session.toggle.grouped")
    expect(TuiKeybind.Definitions.session_toggle_grouped.default).toBe("none")
    expect(TuiKeybind.Keybinds.parse({ session_toggle_grouped: "ctrl+g" }).session_toggle_grouped).toBe("ctrl+g")
    expect(TuiKeybind.unknownKeys({ session_toggle_grouped: "ctrl+g" })).toEqual([])
  })

  test("the closed group shows the failure of a tool", async () => {
    await using tmp = await tmpdir()
    await Bun.write(`${tmp.path}/kv.json`, "{}")
    const view = await renderGroup(
      tmp.path,
      [toolPart("prt_a"), toolPart("prt_b", "bash", "command failed with exit 1")],
    )

    try {
      const frame = view.app.captureCharFrame()
      expect(frame).toContain("2 tool calls")
      expect(frame).toContain("1 failed")
      expect(frame).toContain("bash: command failed with exit 1")
    } finally {
      view.app.renderer.destroy()
    }
  })

  test("the closed group shows the action request of a tool", async () => {
    await using tmp = await tmpdir()
    await Bun.write(`${tmp.path}/kv.json`, "{}")
    const view = await renderGroup(tmp.path, [toolPart("prt_a"), toolPart("prt_b", "write")], ["call_prt_b"])

    try {
      const frame = view.app.captureCharFrame()
      expect(frame).toContain("permission required")
      expect(frame).toContain("write awaiting permission")
    } finally {
      view.app.renderer.destroy()
    }
  })

  test("the closed group keeps the outputs out of the view until it opens", async () => {
    await using tmp = await tmpdir()
    await Bun.write(`${tmp.path}/kv.json`, "{}")
    const view = await renderGroup(tmp.path, [toolPart("prt_a"), toolPart("prt_b")])

    try {
      expect(view.app.captureCharFrame()).not.toContain("detail prt_a")

      view.toggle()
      await view.app.renderOnce()
      await view.app.renderOnce()

      expect(view.expanded()).toBe(true)
      const frame = view.app.captureCharFrame()
      expect(frame).toContain("detail prt_a")
      expect(frame).toContain("detail prt_b")
    } finally {
      view.app.renderer.destroy()
    }
  })

  test("a selection in the transcript keeps the group closed", async () => {
    await using tmp = await tmpdir()
    await Bun.write(`${tmp.path}/kv.json`, "{}")
    const view = await renderGroup(tmp.path, [toolPart("prt_a"), toolPart("prt_b")])

    try {
      const header = view.scroll()!.findDescendantById(groupDOMID(view.group.id))!
      expect(header).toBeDefined()
      const label = header.getChildren()[0]

      // The operator drags the label of the group: the selection stays and the
      // group is not opened by the click.
      const mouse = createMockMouse(view.app.renderer)
      await mouse.drag(label.screenX, label.screenY, label.screenX + 6, label.screenY)
      await view.app.renderOnce()

      expect(view.app.renderer.getSelection()?.getSelectedText()).toBeTruthy()
      expect(view.expanded()).toBe(false)
    } finally {
      view.app.renderer.destroy()
    }
  })

  test("the export keeps the content of the same window", () => {
    const parts = [
      toolPart("prt_a"),
      toolPart("prt_b", "bash", "command failed with exit 1"),
    ]
    const info: AssistantMessage = {
      id: MESSAGE,
      sessionID: SESSION,
      role: "assistant",
      parentID: "msg_plan22_user",
      time: { created: 1, completed: 2 },
      modelID: "fixture-mini",
      providerID: "openai",
      mode: "build",
      agent: "build",
      path: { cwd: "/tmp/opencode", root: "/tmp/opencode" },
      cost: 0,
      tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
    }

    const transcript = formatTranscript(
      { id: SESSION, title: "session", time: { created: 1, updated: 2 } },
      [{ info, parts }],
      { thinking: true, toolDetails: true, assistantMetadata: true },
    )

    expect(transcript).toContain("**Tool: read**")
    expect(transcript).toContain("prt_a.md")
    expect(transcript).toContain("output of prt_a")
    expect(transcript).toContain("**Tool: bash**")
    expect(transcript).toContain("command failed with exit 1")

    // The grouping does not change what the export extracts: the parts of the
    // group are the parts of the message.
    const group = items(parts, true)[0]
    expect(group.kind === "group" ? group.group.parts : []).toEqual(parts)
  })

  test("the navigation by message keeps the boundary of the messages", () => {
    // The navigation looks for the boxes that carry the id of a message. The
    // group only adds its own prefixed id, so it cannot shadow a message.
    expect(groupDOMID(groupID(SESSION, MESSAGE, "prt_a"))).toBe("group_ses_plan22_preference_msg_plan22_assistant_prt_a")
    expect(groupDOMID(groupID(SESSION, MESSAGE, "prt_a"))).not.toBe(MESSAGE)
  })

  test("an incomplete historical message keeps the rendering policy of the plan 13", () => {
    const message = { time: {} }
    const parts = [toolPart("prt_a"), toolPart("prt_b")]

    const detailed = items(parts, false)
    const grouped = items(parts, true)

    // Both views mark the same part as the last one of the message, and that
    // flag is the input of the policy.
    expect(detailed.at(-1)?.last).toBe(true)
    expect(grouped.at(-1)?.last).toBe(true)

    // An incomplete message of an idle session is painted as markdown.
    expect(assistantPartStillStreaming(message, detailed.at(-1)!.last, { type: "idle" })).toBe(false)
    expect(assistantPartStillStreaming(message, grouped.at(-1)!.last, { type: "idle" })).toBe(false)

    // While the session is busy the streaming protection is preserved.
    expect(assistantPartStillStreaming(message, detailed.at(-1)!.last, { type: "busy" })).toBe(true)
    expect(assistantPartStillStreaming(message, grouped.at(-1)!.last, { type: "busy" })).toBe(true)
  })
})

// Renders a group inside a scrollbox, with the detail of every part rendered
// as a row, so the fixture can observe what the group shows and what it holds.
async function renderGroup(state: string, parts: Part[], pendingCallIDs?: string[]) {
  const [expanded, setExpanded] = createSignal(false)
  let scroll: ScrollBoxRenderable | undefined
  const group = {
    id: groupID(SESSION, MESSAGE, parts[0].id),
    kind: "tool" as const,
    sessionID: SESSION,
    messageID: MESSAGE,
    firstPartID: parts[0].id,
    lastPartID: parts[parts.length - 1].id,
    parts,
  }

  const app = await testRender(
    () => (
      <TestTuiContexts paths={{ state }}>
        <TuiConfigProvider config={createTuiResolvedConfig()}>
          <KVProvider>
            <ThemeProvider mode="dark">
              <scrollbox ref={(value: ScrollBoxRenderable) => (scroll = value)} height={8} width={70}>
                <Group
                  group={group}
                  expanded={expanded()}
                  onToggle={() => setExpanded((value) => !value)}
                  lastPartID={group.lastPartID}
                  scroll={() => scroll}
                  pendingCallIDs={pendingCallIDs}
                  render={(part) => (
                    <box height={1}>
                      <text>{`detail ${part.id}`}</text>
                    </box>
                  )}
                />
              </scrollbox>
            </ThemeProvider>
          </KVProvider>
        </TuiConfigProvider>
      </TestTuiContexts>
    ),
    { width: 70, height: 8 },
  )

  await wait(() => scroll !== undefined)
  await app.renderOnce()
  await app.renderOnce()

  return {
    app,
    group,
    expanded,
    scroll: () => scroll,
    toggle: () => setExpanded((value) => !value),
  }
}
