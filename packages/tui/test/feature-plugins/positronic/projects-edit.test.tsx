/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import { testRender } from "@opentui/solid"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import {
  EditArbitrary,
  EditStructured,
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
    expect(frame).toMatch(/keep my draft/i)
  } finally {
    app.renderer.destroy()
  }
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
    // Card title + path: the redesign splits the label and the relpath
    // across two lines of the "Edit capsule" card.
    expect(frame).toContain("Edit capsule")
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
