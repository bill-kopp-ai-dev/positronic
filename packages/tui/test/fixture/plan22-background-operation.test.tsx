/** @jsxImportSource @opentui/solid */
/**
 * Plan 22, phase 4 — calls with work in the background.
 *
 * A call of `bash` or `task` can return a handle while the process or the
 * child keeps running. The state of the call and the state of the operation
 * it started are two things: the history shows the call that finished, the
 * work that did not, and the handle that reaches it.
 */
import { describe, expect, test } from "bun:test"
import { testRender } from "@opentui/solid"
import type { ScrollBoxRenderable } from "@opentui/core"
import { createSignal } from "solid-js"
import type { Part } from "@opencode-ai/sdk/v2"
import { adaptV2Message } from "../../src/context/sync"
import { KVProvider } from "../../src/context/kv"
import { ThemeProvider } from "../../src/context/theme"
import { TuiConfigProvider } from "../../src/config"
import { Group } from "../../src/routes/session/group"
import { groupID } from "../../src/routes/session/grouping"
import { OperationNote } from "../../src/routes/session/operation-note"
import { operationOf, operationStates } from "../../src/util/operation"
import { wait } from "../cli/cmd/tui/sync-fixture"
import { TestTuiContexts } from "./tui-environment"
import { createTuiResolvedConfig } from "./tui-runtime"
import { tmpdir } from "./fixture"

// The theme renders its children only once it is ready, so the fixture waits
// for a child to be mounted before it reads the frame.
function Probe(props: { onMount: () => void }) {
  props.onMount()
  return null
}

const SESSION = "ses_plan22_operation"
const MESSAGE = "msg_plan22_assistant"
const SHELL_HANDLE = "job_plan22_shell"
const DELEGATION_HANDLE = "del_plan22_child"

function v2Tool(id: string, name: string, structured: Record<string, unknown>): Record<string, unknown> {
  return {
    type: "tool",
    id,
    name,
    time: { created: 1, ran: 1, completed: 2 },
    state: {
      status: "completed",
      input: { command: "sleep 60", description: "keep going" },
      content: [{ type: "text", text: "the call returned" }],
      structured,
    },
  }
}

function v2Parts(tools: Record<string, unknown>[]): Part[] {
  const adapted = adaptV2Message(SESSION, {
    type: "assistant",
    id: MESSAGE,
    time: { created: 1, completed: 2 },
    content: tools,
  })
  if (!adapted) throw new Error("the V2 message was not adapted")
  return adapted.parts
}

function legacySubagent(): Part {
  return {
    id: "prt_plan22_task",
    sessionID: SESSION,
    messageID: MESSAGE,
    type: "tool",
    callID: "call_prt_plan22_task",
    tool: "task",
    state: {
      status: "completed",
      input: { description: "keep going" },
      output: "Background task started",
      title: "keep going",
      metadata: { background: true, jobId: "ses_plan22_child", sessionId: "ses_plan22_child" },
      time: { start: 1, end: 2 },
    },
  }
}

describe("plan 22 phase 4 — calls with work in the background", () => {
  test("the projection carries the handle of the operation into the history", () => {
    const parts = v2Parts([
      v2Tool("prt_plan22_bash", "bash", {
        id: SHELL_HANDLE,
        state: "running",
        deadlineAt: 1893456000000,
      }),
    ])

    const operation = operationOf(parts[0])
    expect(operation?.handle).toBe(SHELL_HANDLE)
    expect(operation?.kind).toBe("shell")
    expect(operation?.state).toBe("running")
  })

  test("the closed group shows the state of the call and the handle of the operation", async () => {
    await using tmp = await tmpdir()
    await Bun.write(`${tmp.path}/kv.json`, "{}")
    const parts = v2Parts([
      v2Tool("prt_plan22_bash", "bash", { id: SHELL_HANDLE, state: "running", deadlineAt: 1893456000000 }),
    ])
    const view = await renderGroup(tmp.path, parts)

    try {
      const frame = view.app.captureCharFrame()
      // The call finished and the work it started went on: the two states are
      // told apart, and the handle stays in the closed group.
      expect(frame).toContain("1 still running")
      expect(frame).toContain("call completed")
      expect(frame).toContain(SHELL_HANDLE)
      expect(frame).toContain("still running")
    } finally {
      view.app.renderer.destroy()
    }
  })

  test("the detailed history shows the state of the call and the handle", async () => {
    await using tmp = await tmpdir()
    await Bun.write(`${tmp.path}/kv.json`, "{}")
    const parts = v2Parts([
      v2Tool("prt_plan22_bash", "bash", { id: SHELL_HANDLE, state: "running", deadlineAt: 1893456000000 }),
    ])
    const states = operationStates({ parts, childStatus: () => undefined })
    const state = states.get("prt_plan22_bash")!
    let mounted = false

    const app = await testRender(
      () => (
        <TestTuiContexts paths={{ state: tmp.path }}>
          <TuiConfigProvider config={createTuiResolvedConfig()}>
            <KVProvider>
              <ThemeProvider mode="dark">
                <Probe onMount={() => (mounted = true)} />
                <OperationNote state={state} callStatus="completed" />
              </ThemeProvider>
            </KVProvider>
          </TuiConfigProvider>
        </TestTuiContexts>
      ),
      { width: 70, height: 4 },
    )

    try {
      await wait(() => mounted)
      await app.renderOnce()
      const frame = app.captureCharFrame()
      expect(frame).toContain("call completed")
      expect(frame).toContain(SHELL_HANDLE)
      expect(frame).toContain("still running")
    } finally {
      app.renderer.destroy()
    }
  })

  test("the closed group names the child session of a delegation", async () => {
    await using tmp = await tmpdir()
    await Bun.write(`${tmp.path}/kv.json`, "{}")
    const parts = v2Parts([
      v2Tool("prt_plan22_task", "task", {
        id: DELEGATION_HANDLE,
        childID: "ses_plan22_delegated",
        state: "started",
      }),
    ])
    const view = await renderGroup(tmp.path, parts)

    try {
      const frame = view.app.captureCharFrame()
      expect(frame).toContain("1 still running")
      expect(frame).toContain(DELEGATION_HANDLE)
      expect(frame).toContain("ses_plan22_delegated")
    } finally {
      view.app.renderer.destroy()
    }
  })

  test("an operation that finished is not reported as running", async () => {
    await using tmp = await tmpdir()
    await Bun.write(`${tmp.path}/kv.json`, "{}")
    const parts = v2Parts([
      v2Tool("prt_plan22_task", "task", {
        id: DELEGATION_HANDLE,
        childID: "ses_plan22_delegated",
        state: "terminal",
      }),
    ])
    const view = await renderGroup(tmp.path, parts)

    try {
      const frame = view.app.captureCharFrame()
      expect(frame).not.toContain("still running")
    } finally {
      view.app.renderer.destroy()
    }
  })

  test("the legacy background subagent is observed through its child session", () => {
    const part = legacySubagent()

    const busy = operationStates({
      parts: [part],
      childStatus: (sessionID) => (sessionID === "ses_plan22_child" ? { type: "busy" } : undefined),
    })
    expect(busy.get("prt_plan22_task")?.active).toBe(true)
    expect(busy.get("prt_plan22_task")?.operation.handle).toBe("ses_plan22_child")

    const idle = operationStates({
      parts: [part],
      childStatus: (sessionID) => (sessionID === "ses_plan22_child" ? { type: "idle" } : undefined),
    })
    expect(idle.get("prt_plan22_task")?.active).toBe(false)
  })

  test("both views tell the call and the operation apart", () => {
    const parts = v2Parts([
      v2Tool("prt_plan22_bash", "bash", { id: SHELL_HANDLE, state: "running", deadlineAt: 1893456000000 }),
    ])
    const states = operationStates({ parts, childStatus: () => undefined })
    const state = states.get("prt_plan22_bash")!

    // The same operation, in the group and in the detailed history.
    expect(state.operation.handle).toBe(SHELL_HANDLE)
    expect(state.active).toBe(true)
    expect(operationOf(parts[0])?.handle).toBe(state.operation.handle)
  })
})

// Renders a group inside a scrollbox, with the operations of its parts, so the
// fixture can observe what the closed group shows about the work in flight.
async function renderGroup(state: string, parts: Part[]) {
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
  const operations = operationStates({ parts, childStatus: () => undefined })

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
                  operations={operations}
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
