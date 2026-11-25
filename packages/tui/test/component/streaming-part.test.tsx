/** @jsxImportSource @opentui/solid */
import { afterEach, expect, test } from "bun:test"
import { testRender } from "@opentui/solid"
import { createSignal, onMount, Show } from "solid-js"
import { CodeRenderable, MarkdownRenderable, TextRenderable, type Renderable } from "@opentui/core"
import { KVProvider } from "../../src/context/kv"
import { ThemeProvider, useTheme } from "../../src/context/theme"
import { TuiConfigProvider } from "../../src/config"
import { TestTuiContexts } from "../fixture/tui-environment"
import { createTuiResolvedConfig } from "../fixture/tui-runtime"
import { tmpdir } from "../fixture/fixture"
import {
  assistantPartStillStreaming,
  StreamingAnswer,
  StreamingReasoningBody,
} from "../../src/routes/session/streaming-part"

const renderers: Awaited<ReturnType<typeof testRender>>[] = []
const directories: Awaited<ReturnType<typeof tmpdir>>[] = []

afterEach(async () => {
  renderers.splice(0).forEach((app) => app.renderer.destroy())
  await Promise.all(directories.splice(0).map((directory) => directory[Symbol.asyncDispose]()))
})

function kinds(node: Renderable, found: string[] = []) {
  found.push(node.constructor.name)
  for (const child of node.getChildren()) kinds(child, found)
  return found
}

function find<T extends Renderable>(node: Renderable, ctor: new (...args: never[]) => T): T | undefined {
  if (node instanceof ctor) return node
  for (const child of node.getChildren()) {
    const found = find(child, ctor)
    if (found) return found
  }
  return undefined
}

async function renderPart() {
  const directory = await tmpdir()
  directories.push(directory)
  await Bun.write(`${directory.path}/kv.json`, "{}")
  const [content, setContent] = createSignal("Pos")
  const [streaming, setStreaming] = createSignal(true)
  const [body, setBody] = createSignal<"answer" | "reasoning">("answer")
  const ready = Promise.withResolvers<void>()
  function View() {
    const { theme, syntax } = useTheme()
    onMount(() => ready.resolve())
    return (
      <Show
        when={body() === "answer"}
        fallback={
          <StreamingReasoningBody
            content={content()}
            streaming={streaming()}
            fg={theme.textMuted}
            conceal={false}
            syntaxStyle={syntax()}
          />
        }
      >
        <StreamingAnswer
          content={content()}
          streaming={streaming()}
          fg={theme.markdownText}
          bg={theme.background}
          conceal={false}
          syntaxStyle={syntax()}
        />
      </Show>
    )
  }
  const app = await testRender(
    () => (
      <TestTuiContexts paths={{ state: directory.path }}>
        <TuiConfigProvider config={createTuiResolvedConfig()}>
          <KVProvider>
            <ThemeProvider mode="dark">
              <View />
            </ThemeProvider>
          </KVProvider>
        </TuiConfigProvider>
      </TestTuiContexts>
    ),
    { width: 80, height: 12 },
  )
  renderers.push(app)
  await ready.promise
  await app.renderOnce()
  return { app, setContent, setStreaming, setBody }
}

test("an open text part grows across two deltas without repeating the span", async () => {
  const view = await renderPart()
  view.setContent("Positronic")
  await view.app.renderOnce()
  view.setContent("Positronic answers **cleanly**")
  await view.app.renderOnce()
  const frame = view.app.captureCharFrame()
  expect(frame.split("Positronic").length - 1).toBe(1)
  expect(frame).toContain("Positronic answers **cleanly**")
  const tree = kinds(view.app.renderer.root)
  expect(tree).toContain(TextRenderable.name)
  expect(tree).not.toContain(MarkdownRenderable.name)
})

test("closing the text part renders the final phrase as markdown", async () => {
  const view = await renderPart()
  view.setContent("Positronic answers **cleanly**")
  view.setStreaming(false)
  await view.app.renderOnce()
  const markdown = find(view.app.renderer.root, MarkdownRenderable)
  expect(markdown?.content).toBe("Positronic answers **cleanly**")
  expect(markdown?.streaming).toBe(false)
  expect(find(view.app.renderer.root, CodeRenderable)).toBeDefined()
})

test("a closed text part followed by a tool renders markdown while the message is open", async () => {
  const message = { time: {} }
  expect(assistantPartStillStreaming(message, true)).toBe(true)
  expect(assistantPartStillStreaming(message, true, { type: "idle" })).toBe(false)
  expect(assistantPartStillStreaming(message, true, { type: "busy" })).toBe(true)
  expect(assistantPartStillStreaming(message, false)).toBe(false)
  expect(assistantPartStillStreaming({ time: { completed: 1 } }, true)).toBe(false)

  const view = await renderPart()
  view.setContent("Positronic answers **cleanly**")
  view.setStreaming(assistantPartStillStreaming(message, false))
  await view.app.renderOnce()
  const markdown = find(view.app.renderer.root, MarkdownRenderable)
  expect(markdown?.content).toBe("Positronic answers **cleanly**")
  expect(markdown?.streaming).toBe(false)
})

test("open reasoning grows as plain text and closes as markdown code", async () => {
  const view = await renderPart()
  view.setBody("reasoning")
  view.setContent("Checking")
  await view.app.renderOnce()
  view.setContent("Checking the live span")
  await view.app.renderOnce()
  const open = view.app.captureCharFrame()
  expect(open.split("Checking").length - 1).toBe(1)
  expect(open).toContain("Checking the live span")
  expect(kinds(view.app.renderer.root)).toContain(TextRenderable.name)
  expect(kinds(view.app.renderer.root)).not.toContain(CodeRenderable.name)

  view.setStreaming(false)
  await view.app.renderOnce()
  const code = find(view.app.renderer.root, CodeRenderable)
  expect(code?.content).toBe("Checking the live span")
  expect(code?.filetype).toBe("markdown")
  expect(code?.streaming).toBe(false)
})
