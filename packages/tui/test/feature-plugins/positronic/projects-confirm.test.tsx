/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import { testRender } from "@opentui/solid"
import { ConfirmClose } from "../../../src/feature-plugins/positronic/projects/confirm"
import type { ProjectListItem } from "../../../src/feature-plugins/positronic/projects/types"
import { api, makeItems } from "./__fixtures__"

const [openItem] = makeItems([
  {
    displayName: "Alternative Positronic",
    name: "alternative-positronic",
    projectKey: "alt-pos",
    projectRoot: "/home/bill/Projects/alternative-positronic",
    trust: "full",
    open: true,
    git: true,
    stats: { lastActivityAt: 0, entryCount: 2, fileCount: 12, dirCount: 3, sensitiveCount: 0, treeTruncated: false },
  },
]) satisfies ProjectListItem[]

test("ConfirmClose centers a safe, consequence-aware prompt for an open project", async () => {
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <ConfirmClose api={api} item={openItem} status="idle" />
      </box>
    ),
    { width: 80, height: 24 },
  )

  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("Close project?")
    expect(frame).toContain("Alternative Positronic")
    expect(frame).toContain("Files, Git history, journal, project data and")
    expect(frame).toContain("the persisted operator selection remain")
    expect(frame).toContain("[Enter / n / Esc] Cancel")
    expect(frame).toContain("[y] Close project")
  } finally {
    app.renderer.destroy()
  }
})

test("ConfirmClose surfaces the error message when status is error", async () => {
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <ConfirmClose api={api} item={openItem} status="error" errorMessage="500 Internal Server Error" />
      </box>
    ),
    { width: 80, height: 24 },
  )

  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    expect(frame).toContain("unable to close: 500 Internal Server Error")
  } finally {
    app.renderer.destroy()
  }
})

test("ConfirmClose falls back when there is no item selected", async () => {
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <ConfirmClose api={api} item={undefined} status="idle" />
      </box>
    ),
    { width: 80, height: 24 },
  )

  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    expect(frame).toContain("Select an open project to close.")
  } finally {
    app.renderer.destroy()
  }
})
