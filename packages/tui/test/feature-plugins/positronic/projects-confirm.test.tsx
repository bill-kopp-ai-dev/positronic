/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import { testRender } from "@opentui/solid"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { ConfirmClose } from "../../../src/feature-plugins/positronic/projects/confirm"
import type { ProjectListItem } from "../../../src/feature-plugins/positronic/projects/types"

const api = {
  theme: {
    current: {
      text: "#ffffff",
      textMuted: "#888888",
      primary: "#00ffff",
      backgroundElement: "#222222",
    },
  },
} as unknown as TuiPluginApi

const openItem: ProjectListItem = {
  projectRoot: "/home/bill/Projects/alternative-positronic",
  summary: {
    name: "alternative-positronic",
    displayName: "Alternative Positronic",
    projectKey: "alt-pos",
    projectRoot: "/home/bill/Projects/alternative-positronic",
    createdAt: 0,
    trust: "full",
    open: true,
    git: true,
  },
}

test("ConfirmClose renders the [Y/n] prompt for an open project", async () => {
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
    expect(frame).toContain("Close Alternative Positronic?")
    expect(frame).toContain("[Y confirm · n/esc cancel]")
    expect(frame).toContain("[full]")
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