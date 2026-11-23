/** @jsxImportSource @opentui/solid */
import { afterEach, expect, test } from "bun:test"
import { testRender } from "@opentui/solid"
import { createSignal, onMount, Show } from "solid-js"
import { MarkdownRenderable, TextRenderable, type Renderable } from "@opentui/core"
import { ArgsProvider } from "../../src/context/args"
import { ExitProvider } from "../../src/context/exit"
import { KVProvider } from "../../src/context/kv"
import { PermissionProvider } from "../../src/context/permission"
import { ProjectProvider } from "../../src/context/project"
import { SDKProvider } from "../../src/context/sdk"
import { SyncProvider, useSync } from "../../src/context/sync"
import { ThemeProvider, useTheme } from "../../src/context/theme"
import { TuiConfigProvider } from "../../src/config"
import {
  HomeSessionDestinationProvider,
  useHomeSessionDestination,
} from "../../src/routes/home/session-destination"
import { StreamingAnswer } from "../../src/routes/session/streaming-part"
import { createDialogSessionListQuery, sessionListFilter } from "../../src/component/dialog-session-list"
import { createEventSource, createFetch, directory } from "./tui-sdk"
import { TestTuiContexts } from "./tui-environment"
import { createTuiResolvedConfig } from "./tui-runtime"
import { tmpdir } from "./fixture"

const PROJECT = "/tmp/positronic-plan12-project"
const PHRASE = "fixture-span-plan12 holds **once**"
const renderers: Awaited<ReturnType<typeof testRender>>[] = []
const directories: Awaited<ReturnType<typeof tmpdir>>[] = []

afterEach(async () => {
  renderers.splice(0).forEach((app) => app.renderer.destroy())
  await Promise.all(directories.splice(0).map((entry) => entry[Symbol.asyncDispose]()))
})

async function wait(fn: () => boolean) {
  const start = Date.now()
  while (!fn()) {
    if (Date.now() - start > 2000) throw new Error("timed out waiting for the session list")
    await Bun.sleep(10)
  }
}

test("opening a project sends its directory and clearing the destination drops it", async () => {
  const state = await tmpdir()
  directories.push(state)
  await Bun.write(`${state.path}/kv.json`, "{}")
  const calls = createFetch()
  const events = createEventSource()
  let sync!: ReturnType<typeof useSync>
  let home!: NonNullable<ReturnType<typeof useHomeSessionDestination>>
  const ready = Promise.withResolvers<void>()
  function Probe() {
    sync = useSync()
    home = useHomeSessionDestination()!
    onMount(() => ready.resolve())
    return <box />
  }
  const app = await testRender(() => (
    <TestTuiContexts paths={{ state: state.path, home: state.path }}>
      <ArgsProvider>
        <KVProvider>
          <SDKProvider url="http://test" directory={directory} fetch={calls.fetch} events={events.source}>
            <PermissionProvider>
              <ProjectProvider>
                <ExitProvider exit={() => {}}>
                  <SyncProvider>
                    <HomeSessionDestinationProvider>
                      <Probe />
                    </HomeSessionDestinationProvider>
                  </SyncProvider>
                </ExitProvider>
              </ProjectProvider>
            </PermissionProvider>
          </SDKProvider>
        </KVProvider>
      </ArgsProvider>
    </TestTuiContexts>
  ))
  renderers.push(app)
  await ready.promise
  await wait(() => sync.status === "complete")
  const before = calls.session.length

  home.setDestination({ type: "directory", directory: PROJECT, subdirectory: false })
  await wait(() => calls.session.length > before && sync.session.loadedDirectory() === PROJECT)
  const opened = calls.session.at(-1)!
  expect(opened.searchParams.get("directory")).toBe(PROJECT)
  expect(opened.searchParams.get("scope")).toBe("project")
  expect(createDialogSessionListQuery({ filter: sessionListFilter(home.explicitDestination()?.type === "directory" ? PROJECT : undefined) }).directory).toBe(PROJECT)

  const marked = calls.session.length
  home.clear()
  await wait(() => calls.session.length > marked && sync.session.loadedDirectory() === undefined)
  expect(calls.session.at(-1)!.searchParams.get("directory")).toBe(directory)
  expect(calls.session.at(-1)!.searchParams.get("directory")).not.toBe(PROJECT)
  expect(createDialogSessionListQuery({ filter: sessionListFilter(undefined) }).directory).toBeUndefined()
  expect(sync.session.query().directory).toBeUndefined()
})

test("a fake model stream paints the accumulated phrase once, then markdown when it closes", async () => {
  const state = await tmpdir()
  directories.push(state)
  await Bun.write(`${state.path}/kv.json`, "{}")
  const [content, setContent] = createSignal("fixture-span")
  const [streaming, setStreaming] = createSignal(true)
  const ready = Promise.withResolvers<void>()
  function View() {
    const { theme, syntax } = useTheme()
    onMount(() => ready.resolve())
    return (
      <Show when={!streaming()} fallback={
        <StreamingAnswer content={content()} streaming={true} fg={theme.markdownText} bg={theme.background} conceal={false} syntaxStyle={syntax()} />
      }>
        <StreamingAnswer content={content()} streaming={false} fg={theme.markdownText} bg={theme.background} conceal={false} syntaxStyle={syntax()} />
      </Show>
    )
  }
  const app = await testRender(() => (
    <TestTuiContexts paths={{ state: state.path }}>
      <TuiConfigProvider config={createTuiResolvedConfig()}>
        <KVProvider>
          <ThemeProvider mode="dark">
            <View />
          </ThemeProvider>
        </KVProvider>
      </TuiConfigProvider>
    </TestTuiContexts>
  ), { width: 80, height: 8 })
  renderers.push(app)
  await ready.promise
  await app.renderOnce()
  setContent("fixture-span-plan12 holds")
  await app.renderOnce()
  setContent(PHRASE)
  await app.renderOnce()
  const frame = app.captureCharFrame()
  expect(frame.split("fixture-span").length - 1).toBe(1)
  expect(frame).toContain(PHRASE)
  expect(kinds(app.renderer.root)).toContain(TextRenderable.name)
  expect(kinds(app.renderer.root)).not.toContain(MarkdownRenderable.name)
  setStreaming(false)
  await app.renderOnce()
  const markdown = find(app.renderer.root, MarkdownRenderable)
  expect(markdown?.content).toBe(PHRASE)
  expect(markdown?.streaming).toBe(false)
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
