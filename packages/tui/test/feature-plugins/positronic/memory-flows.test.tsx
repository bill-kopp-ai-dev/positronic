/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import { createSignal, Show, type JSX } from "solid-js"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createDefaultOpenTuiKeymap } from "@opentui/keymap/opentui"
import { testRender, useRenderer } from "@opentui/solid"
import { OpencodeKeymapProvider } from "../../../src/keymap"
import { MemoryWorkspace } from "../../../src/feature-plugins/positronic/memory/workspace"
import type { MemoryNode } from "../../../src/feature-plugins/positronic/memory/types"
import { Fixtures } from "./__fixtures__"
type PromptProps = Parameters<TuiPluginApi["ui"]["DialogPrompt"]>[0]
type ConfirmProps = Parameters<TuiPluginApi["ui"]["DialogConfirm"]>[0]
const fixture: MemoryNode = {
  id: "one",
  scope: "project",
  projectKey: "remote",
  kind: "observation",
  content: "server record",
  revision: "r1",
  createdAt: "2026-10-12T00:00:00Z",
  updatedAt: "2026-10-12T00:00:00Z",
  metadata: { source: "dream" },
}
async function until(predicate: () => boolean) {
  for (let i = 0; i < 200; i++) {
    if (predicate()) return
    await Bun.sleep(5)
  }
  throw new Error("observable condition not reached")
}
async function setup(
  options: { conflict?: boolean; offline?: boolean; scope?: string; sessionMissing?: boolean; running?: boolean } = {},
) {
  const calls: { path: string; body?: Record<string, unknown>; signal?: AbortSignal | null }[] = []
  let promptProps: PromptProps | undefined,
    confirmProps: ConfirmProps | undefined,
    revision = "r1",
    dialogs = 0
  const values = new Map<string, unknown>()
  function Harness() {
    const renderer = useRenderer(),
      [dialog, setDialog] = createSignal<(() => JSX.Element) | undefined>()
    const close = () => {
      setDialog(undefined)
      promptProps = undefined
      confirmProps = undefined
    }
    const api = {
      ...Fixtures.api,
      renderer,
      route: {
        current: {
          name: "memory",
          params: { scope: options.scope ?? (options.sessionMissing ? "session" : "project"), projectKey: "remote" },
        },
        navigate() {},
      },
      kv: { get: (key: string) => values.get(key), set: (key: string, value: unknown) => values.set(key, value) },
      ui: {
        ...Fixtures.api.ui,
        dialog: {
          get open() {
            return !!dialog()
          },
          get depth() {
            return dialog() ? 1 : 0
          },
          clear: close,
          replace: (render: () => JSX.Element) => {
            dialogs++
            setDialog(() => render)
          },
        },
        DialogPrompt: (props: PromptProps) => {
          promptProps = props
          return <text>{props.title}</text>
        },
        DialogConfirm: (props: ConfirmProps) => {
          confirmProps = props
          return <text>{props.title}</text>
        },
      },
      request: async (path: string, init?: RequestInit) => {
        const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined
        calls.push({ path, body, signal: init?.signal })
        if (options.offline) throw new Error("server offline fixture")
        if (path.endsWith("memory/node/upsert") && options.conflict) {
          revision = "r2"
          return new Response(JSON.stringify({ message: "revision changed" }), { status: 409 })
        }
        const node = {
          ...fixture,
          scope: options.scope === "global" ? "global" : fixture.scope,
          projectKey: options.scope === "global" ? undefined : "remote",
          revision,
          content: revision === "r2" ? "new server revision" : fixture.content,
        }
        const value = path.endsWith("memory/status")
          ? { backend: "sqlite", currentProjectKey: "remote", recallEnabled: false, dreamEnabled: false }
          : path.endsWith("memory/query")
            ? { items: [{ node, revision }], truncated: false, revision: "page" }
            : path.endsWith("memory/node/get")
              ? { node, revision }
              : path.endsWith("memory/explorer")
                ? { nodes: [node], edges: [], revision: "graph", truncated: false }
                : path.includes("dream/status")
                  ? {
                      running: !!options.running,
                      enabled: false,
                      sessionsConsolidated: 0,
                      workshopSignals: 0,
                      runs: [],
                      budget: { maxSessions: 20, maxInput: 12000, maxOutput: 1024, maxDuration: 300000 },
                    }
                  : path.endsWith("dream/suggestions")
                    ? {
                        items: [
                          {
                            id: "suggestion",
                            entity: "API",
                            status: "pending",
                            revision: "s1",
                            sources: [
                              {
                                ref: { context: { scope: "project", projectKey: "remote" }, id: "one" },
                                revision: "r1",
                              },
                            ],
                          },
                        ],
                      }
                    : path.endsWith("memory/suppressions/query")
                      ? {
                          items: [
                            {
                              ref: { context: { scope: "project", projectKey: "remote" }, id: "one" },
                              revision: "r1",
                              createdAt: fixture.createdAt,
                            },
                          ],
                          truncated: false,
                        }
                      : path.endsWith("dream/run")
                        ? { runID: "run" }
                        : { node, revision, auditFailed: false }
        return new Response(JSON.stringify(value))
      },
    } as unknown as TuiPluginApi
    return (
      <OpencodeKeymapProvider keymap={createDefaultOpenTuiKeymap(renderer)}>
        <MemoryWorkspace api={api} />
        <Show when={dialog()}>{(render) => render()()}</Show>
      </OpencodeKeymapProvider>
    )
  }
  const app = await testRender(() => <Harness />, { width: 120, height: 40 })
  await until(() => calls.some((call) => call.path.endsWith("memory/status")))
  await Bun.sleep(0)
  await app.renderOnce()
  return {
    app,
    calls,
    get prompt() {
      return promptProps
    },
    get prompts() {
      return dialogs
    },
    async answer(value: string | boolean) {
      await until(() => !!promptProps || !!confirmProps)
      if (typeof value === "string") promptProps?.onConfirm?.(value)
      else if (value) confirmProps?.onConfirm?.()
      else {
        promptProps?.onCancel?.()
        confirmProps?.onCancel?.()
      }
      await Bun.sleep(0)
      await app.renderOnce()
    },
    async waitTitle(title: string) {
      await until(() => !!(promptProps?.title.includes(title) || confirmProps?.title.includes(title)))
    },
  }
}
test("edit retains CAS draft on conflict and requires another review", async () => {
  const view = await setup({ conflict: true })
  view.app.mockInput.pressKey("e")
  await view.waitTitle("Edit memory")
  await view.answer("retained draft")
  await view.answer("observation")
  await view.answer("{}")
  await view.answer("[]")
  await view.answer(true)
  await view.waitTitle("Revision conflict")
  await view.answer(true)
  expect(view.calls.find((call) => call.path.endsWith("memory/node/upsert"))?.body).toMatchObject({
    content: "retained draft",
    expectedRevision: "r1",
  })
  await view.app.renderOnce()
  view.app.mockInput.pressKey("e")
  await view.waitTitle("Edit memory")
  expect(view.prompt?.value).toBe("retained draft")
  await view.answer(false)
  expect(view.calls.filter((call) => call.path.endsWith("memory/node/upsert"))).toHaveLength(1)
  view.app.renderer.destroy()
})
test("global delete cancelled at second confirmation produces no mutation", async () => {
  const view = await setup({ scope: "global" })
  view.app.mockInput.pressKey("d")
  await view.answer("one")
  await view.waitTitle("Global memory")
  await view.answer(false)
  expect(view.calls.some((call) => call.path.endsWith("memory/node/delete"))).toBeFalse()
  view.app.renderer.destroy()
})
test("restore and suggestion acceptance send contextual revision and reviewed global content", async () => {
  const view = await setup()
  view.app.mockInput.pressKey("u")
  await view.answer("one")
  await view.answer(true)
  await until(() => view.calls.some((call) => call.path.endsWith("memory/node/restore")))
  expect(view.calls.find((call) => call.path.endsWith("memory/node/restore"))?.body).toMatchObject({
    action: "restore",
    revision: "r1",
    ref: { context: { scope: "project", projectKey: "remote" }, id: "one" },
  })
  view.app.mockInput.pressKey("3")
  await until(() => view.calls.some((call) => call.path.endsWith("dream/suggestions")))
  await view.app.renderOnce()
  view.app.mockInput.pressKey("a")
  await view.answer("reviewed public API")
  await view.answer(true)
  await until(() => view.calls.some((call) => call.path.endsWith("/resolve")))
  expect(view.calls.find((call) => call.path.endsWith("/resolve"))?.body).toMatchObject({
    expectedRevision: "s1",
    acknowledgeGlobal: true,
    content: "reviewed public API",
  })
  view.app.renderer.destroy()
})
test("offline, absent session, resize, busy run and teardown cancel HTTP and polling", async () => {
  const offline = await setup({ offline: true })
  await offline.app.renderOnce()
  expect(offline.app.captureCharFrame()).toContain("offline")
  offline.app.renderer.destroy()
  const absent = await setup({ sessionMissing: true })
  expect(absent.calls.some((call) => call.path.endsWith("memory/query"))).toBeFalse()
  absent.app.renderer.destroy()
  const view = await setup({ running: true })
  view.app.mockInput.pressEnter()
  await until(() => view.calls.some((call) => call.path.endsWith("memory/explorer")))
  view.app.resize(80, 24)
  await view.app.renderOnce()
  expect(view.app.captureCharFrame()).toContain("Compact")
  view.app.mockInput.pressKey("2")
  await view.app.renderOnce()
  view.app.mockInput.pressKey("r")
  await view.app.renderOnce()
  expect(view.calls.some((call) => call.path.endsWith("dream/run"))).toBeFalse()
  expect(view.prompts).toBe(0)
  view.app.renderer.destroy()
  expect(view.calls.every((call) => call.signal?.aborted)).toBeTrue()
  const count = view.calls.length
  await Bun.sleep(2100)
  expect(view.calls).toHaveLength(count)
})
