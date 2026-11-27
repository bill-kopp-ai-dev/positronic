/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import { testRender, useRenderer } from "@opentui/solid"
import { createDefaultOpenTuiKeymap } from "@opentui/keymap/opentui"
import { OpencodeKeymapProvider } from "../../../src/keymap"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { ProjectsLayout } from "../../../src/feature-plugins/positronic/projects/layout"
import {
  EditArbitrary,
  EditStructured,
  mergeMetadataDraft,
  metadataPatch,
  spawnEditorOnTmp,
  type EditStatus,
} from "../../../src/feature-plugins/positronic/projects/edit"
import { ConfirmEdit } from "../../../src/feature-plugins/positronic/projects/confirm"
import type { ProjectSummary } from "../../../src/feature-plugins/positronic/projects/types"
import { api, makeSummary } from "./__fixtures__"

const summary: ProjectSummary = makeSummary({
  displayName: "Alternative Positronic",
  name: "alternative-positronic",
  projectKey: "alt-pos",
  projectRoot: "/home/bill/Projects/alternative-positronic",
  trust: "default",
  open: true,
  git: true,
  stats: { lastActivityAt: 0, entryCount: 0, fileCount: 0, dirCount: 0, sensitiveCount: 0, treeTruncated: false },
})

test("ConfirmEdit renders [Y/n] for a sensitive file", async () => {
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <ConfirmEdit api={api} relpath=".env" sensitive={true} status="idle" />
      </box>
    ),
    { width: 80, height: 24 },
  )

  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    expect(frame).toContain("Edit .env?")
    expect(frame).toContain("⚠ sensitive")
    expect(frame).toContain("[Y/n]")
    expect(frame).toContain("sensitive")
  } finally {
    app.renderer.destroy()
  }
})

test("ConfirmEdit hides the (sense) marker for non-sensitive files", async () => {
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <ConfirmEdit api={api} relpath="src/main.ts" sensitive={false} status="idle" />
      </box>
    ),
    { width: 80, height: 24 },
  )

  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    expect(frame).toContain("Edit src/main.ts?")
    expect(frame).toContain("[Y/n]")
    expect(frame).not.toContain("⚠ sensitive")
  } finally {
    app.renderer.destroy()
  }
})

test("EditArbitrary shows the loading hint with the tmpfile path", async () => {
  const status: EditStatus = { _tag: "loading", tmpfile: "/tmp/12345.md" }
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <EditArbitrary api={api} projectKey="alt-pos" relpath="src/main.ts" status={status} />
      </box>
    ),
    { width: 80, height: 24 },
  )

  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    expect(frame).toContain("src/main.ts")
    expect(frame).toContain("waiting for editor exit")
    expect(frame).toContain("/tmp/12345.md")
    expect(frame).toContain("Vim/Neovim: i edit")
    expect(frame).toContain(":help commands")
    expect(frame).toContain("LazyVim: Space command menu")
    expect(frame).not.toContain("ESC cancel")
  } finally {
    app.renderer.destroy()
  }
})

test("EditArbitrary surfaces exit != 0 as red error without touching the file", async () => {
  const status: EditStatus = { _tag: "exit", code: 7, signal: null }
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <EditArbitrary api={api} projectKey="alt-pos" relpath="src/main.ts" status={status} />
      </box>
    ),
    { width: 80, height: 24 },
  )

  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    expect(frame).toContain("editor exited 7")
    expect(frame).toContain("no changes")
  } finally {
    app.renderer.destroy()
  }
})

test("EditArbitrary surfaces no-editor as red error", async () => {
  const status: EditStatus = { _tag: "no-editor", message: "no $EDITOR configured; set EDITOR=vim" }
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <EditArbitrary api={api} projectKey="alt-pos" relpath="src/main.ts" status={status} />
      </box>
    ),
    { width: 80, height: 24 },
  )

  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    expect(frame).toContain("no $EDITOR configured")
  } finally {
    app.renderer.destroy()
  }
})

test("EditArbitrary surfaces conflict as a reload/diff/cancel prompt", async () => {
  const status: EditStatus = {
    _tag: "conflict",
    current: { path: "src/main.ts", content: "remote", size: 6, mtime: 99 },
    base: "original",
    draft: "local",
  }
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <EditArbitrary api={api} projectKey="alt-pos" relpath="src/main.ts" status={status} />
      </box>
    ),
    { width: 80, height: 24 },
  )

  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    expect(frame).toContain("the file changed on disk")
    expect(frame).toMatch(/reload/i)
    expect(frame).toMatch(/keep draft/i)
  } finally {
    app.renderer.destroy()
  }
})

test("metadata conflict retry preserves concurrent fields while applying only the draft delta", () => {
  const base = JSON.stringify({
    schemaVersion: 1,
    displayName: "Original",
    createdAt: 1,
    operations: { schemaVersion: 1, image: { dockerfile: "Dockerfile", context: "." } },
  })
  const draft = JSON.stringify({
    schemaVersion: 1,
    displayName: "Draft title",
    createdAt: 1,
    operations: { image: { dockerfile: "Dockerfile", context: "." }, schemaVersion: 1 },
  })
  const current = JSON.stringify({
    schemaVersion: 1,
    displayName: "Original",
    createdAt: 1,
    description: "concurrent description",
    operations: { schemaVersion: 1, image: { dockerfile: "Containerfile", context: "src" } },
  })

  expect(metadataPatch(base, draft)).toEqual({ displayName: "Draft title" })
  expect(JSON.parse(mergeMetadataDraft(base, draft, current))).toEqual({
    schemaVersion: 1,
    displayName: "Draft title",
    createdAt: 1,
    description: "concurrent description",
    operations: { schemaVersion: 1, image: { dockerfile: "Containerfile", context: "src" } },
  })
})

test("EditStructured targets .positronic/PROJECT.md when kind=instructions", async () => {
  const status: EditStatus = { _tag: "ok" }
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <EditStructured
          api={api}
          projectKey="alt-pos"
          target="instructions"
          summary={summary}
          status={status}
        />
      </box>
    ),
    { width: 80, height: 24 },
  )

  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    // Card title + path: the visual hierarchy uses an uppercase title
    // and keeps the relpath on its own line.
    expect(frame).toContain("EDIT CAPSULE")
    expect(frame).toContain(".positronic/PROJECT.md")
    expect(frame).toContain("saved.")
  } finally {
    app.renderer.destroy()
  }
})

test("EditStructured targets .positronic/policy.json when kind=policy", async () => {
  const status: EditStatus = { _tag: "loading", tmpfile: "/tmp/12345.json" }
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <EditStructured
          api={api}
          projectKey="alt-pos"
          target="policy"
          summary={summary}
          status={status}
        />
      </box>
    ),
    { width: 80, height: 24 },
  )

  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    expect(frame).toContain(".positronic/policy.json")
    // Structured edit loading hint carries the same English phrasing.
    expect(frame).toContain("waiting for editor exit")
    expect(frame).toContain("/tmp/12345.json")
  } finally {
    app.renderer.destroy()
  }
})

test("Projects Navigator retries a metadata CAS conflict from the draft and preserves concurrent settings", async () => {
  const editor = `/tmp/positronic-project-editor-${crypto.randomUUID()}.sh`
  await Bun.write(editor, `#!/bin/sh\nsed -i 's/"displayName": "Original title"/"displayName": "Draft title"/' "$1"\n`)
  const previousEditor = process.env.EDITOR
  const previousVisual = process.env.VISUAL
  delete process.env.VISUAL
  process.env.EDITOR = `/bin/sh ${editor}`
  const project = makeSummary({
    name: "p6-conflict-fixture",
    displayName: "Original title",
    projectKey: "p6-conflict-fixture-key",
    projectRoot: "/tmp/p6-conflict-fixture",
    trust: "full",
    open: false,
    git: false,
  })
  const original = {
    schemaVersion: 1,
    displayName: "Original title",
    createdAt: 1,
    operations: { schemaVersion: 1, image: { dockerfile: "Dockerfile", context: "." } },
  }
  let current = JSON.stringify(original, null, 2) + "\n"
  let currentMtime = 1
  const metadataWrites: { metadata: Record<string, unknown>; expectedMtime: number }[] = []
  const fileResponse = () => ({
    path: ".positronic/project.json",
    content: current,
    size: Buffer.byteLength(current),
    mtime: currentMtime,
  })

  function Harness() {
    const renderer = useRenderer()
    const keymap = createDefaultOpenTuiKeymap(renderer)
    const local = {
      ...api,
      renderer,
      route: { current: { name: "projects" }, navigate() {} },
      request: async (path: string, init?: RequestInit) => {
        const url = new URL(path, "http://positronic.local")
        if (url.pathname === "/experimental/positronic/projects")
          return Response.json({ items: [{ summary: project, projectRoot: project.projectRoot }] })
        if (url.pathname.endsWith("/tree"))
          return Response.json({ nodes: [], truncated: false, projectRoot: project.projectRoot, depth: 3 })
        if (url.pathname.includes("/journal"))
          return Response.json({ entries: [], header: { displayName: project.displayName } })
        if (url.pathname.endsWith("/capabilities"))
          return Response.json({
            project: { name: project.name, projectKey: project.projectKey, registered: true },
            observedAt: "now",
            vcs: { state: "unconfigured", observedAt: "now", repositories: [], projectDiagnostics: [], truncated: false },
            images: { state: "unconfigured", observedAt: "now", recipes: [], truncated: false },
            sessionAuthorization: "rechecked-at-tool-call",
          })
        if (url.pathname.endsWith("/file")) return Response.json(fileResponse())
        if (url.pathname.endsWith("/metadata") && init?.method === "POST") {
          const input = JSON.parse(String(init.body)) as { metadata: Record<string, unknown>; expectedMtime: number }
          metadataWrites.push(input)
          if (metadataWrites.length === 1) {
            current = JSON.stringify({
              ...original,
              description: "concurrent description",
              operations: { schemaVersion: 1, image: { dockerfile: "Containerfile", context: "src" } },
            }, null, 2) + "\n"
            currentMtime = 2
            return Response.json({ message: "conflict" }, { status: 409 })
          }
          current = JSON.stringify({ ...JSON.parse(current), ...input.metadata }, null, 2) + "\n"
          currentMtime = 3
          return Response.json(fileResponse())
        }
        return new Response(null, { status: 204 })
      },
    } as unknown as TuiPluginApi
    return (
      <OpencodeKeymapProvider keymap={keymap}>
        <ProjectsLayout api={local} />
      </OpencodeKeymapProvider>
    )
  }

  const app = await testRender(() => <Harness />, { width: 140, height: 45 })
  await app.renderer.setupTerminal()
  try {
    for (let index = 0; index < 3; index++) {
      await Bun.sleep(10)
      await app.renderOnce()
    }
    app.mockInput.pressKey("l")
    await Bun.sleep(20)
    await app.renderOnce()
    app.mockInput.pressKey("4")
    await Bun.sleep(20)
    await app.renderOnce()
    app.mockInput.pressKey("e")
    for (let index = 0; index < 20 && metadataWrites.length === 0; index++) {
      await Bun.sleep(10)
      await app.renderOnce()
    }
    expect(metadataWrites).toHaveLength(1)
    expect(app.captureCharFrame()).toContain("CONFLICT ON DISK")

    app.mockInput.pressKey("n")
    for (let index = 0; index < 12 && metadataWrites.length < 2; index++) {
      await Bun.sleep(10)
      await app.renderOnce()
    }

    expect(metadataWrites).toHaveLength(2)
    expect(metadataWrites[0]).toEqual({ metadata: { displayName: "Draft title" }, expectedMtime: 1 })
    expect(metadataWrites[1]).toEqual({ metadata: { displayName: "Draft title" }, expectedMtime: 2 })
    expect(JSON.parse(current)).toMatchObject({
      displayName: "Draft title",
      description: "concurrent description",
      operations: { image: { dockerfile: "Containerfile", context: "src" } },
    })
  } finally {
    if (previousEditor === undefined) delete process.env.EDITOR
    else process.env.EDITOR = previousEditor
    if (previousVisual === undefined) delete process.env.VISUAL
    else process.env.VISUAL = previousVisual
    await Bun.file(editor).delete()
    app.renderer.destroy()
  }
})

test("spawnEditorOnTmp returns no-editor when the env var is missing", async () => {
  const originalEditor = process.env.EDITOR
  const originalVisual = process.env.VISUAL
  delete process.env.EDITOR
  delete process.env.VISUAL
  try {
    const result = await spawnEditorOnTmp({
      api: api as TuiPluginApi,
      value: "seed",
      extension: "md",
      filename: "PROJECT.md",
    })
    expect(result._tag).toBe("no-editor")
  } finally {
    process.env.EDITOR = originalEditor
    process.env.VISUAL = originalVisual
  }
})
