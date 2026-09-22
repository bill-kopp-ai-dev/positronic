/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import { testRender } from "@opentui/solid"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { ProjectTree, buildRows } from "../../../src/feature-plugins/positronic/projects/tree"
import type { TreeNode } from "../../../src/feature-plugins/positronic/projects/types"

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

const baseNodes: TreeNode[] = [
  { path: ".", type: "dir", size: 0, mtime: 0, sensitive: false },
  { path: "src", type: "dir", size: 0, mtime: 0, sensitive: false },
  { path: "src/main.ts", type: "file", size: 128, mtime: 1, sensitive: false },
  { path: "src/util.ts", type: "file", size: 64, mtime: 1, sensitive: false },
  { path: "README.md", type: "file", size: 32, mtime: 1, sensitive: false },
  { path: "secret.env", type: "file", size: 12, mtime: 1, sensitive: true },
]

test("buildRows flattens an expanded directory", () => {
  const expanded = new Map<string, boolean>([["src", true]])
  const rows = buildRows(baseNodes, expanded, 3)
  expect(rows.map((row) => row.path)).toEqual(["src", "src/main.ts", "src/util.ts", "README.md", "secret.env"])
})

test("buildRows hides children of a collapsed directory", () => {
  const expanded = new Map<string, boolean>()
  const rows = buildRows(baseNodes, expanded, 3)
  expect(rows.map((row) => row.path)).toEqual(["src", "README.md", "secret.env"])
})

test("ProjectTree renders the file tree with open/close markers and sensitive flag", async () => {
  let toggleCalls: string[] = []
  let refreshCalls = 0
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <ProjectTree
          api={api}
          nodes={baseNodes}
          expanded={new Map([["src", true]])}
          selectedPath="src/main.ts"
          truncated={false}
          showHidden={false}
          showIgnored={false}
          depth={3}
          onSelect={() => {}}
          onToggle={(path) => toggleCalls.push(path)}
          onToggleHidden={() => {}}
          onToggleIgnored={() => {}}
          onRefresh={() => (refreshCalls += 1)}
          onBack={() => {}}
        />
      </box>
    ),
    { width: 80, height: 24 },
  )

  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("- src")
    expect(frame).toContain("README.md")
    expect(frame).toContain("secret.env")
    expect(frame).toContain("(sense)")
  } finally {
    app.renderer.destroy()
  }
})

test("ProjectTree shows the expected directory markers regardless of capture quirks", async () => {
  // Some renderers strip the trailing space after `+ ` / `- `, so the
  // snapshot above is the canonical truth; this case only checks the
  // visible substrings that downstream assertions rely on.
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <ProjectTree
          api={api}
          nodes={baseNodes}
          expanded={new Map([["src", true]])}
          selectedPath="."
          truncated={false}
          showHidden={false}
          showIgnored={false}
          depth={3}
          onSelect={() => {}}
          onToggle={() => {}}
          onToggleHidden={() => {}}
          onToggleIgnored={() => {}}
          onRefresh={() => {}}
          onBack={() => {}}
        />
      </box>
    ),
    { width: 80, height: 24 },
  )

  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    expect(frame).toContain("- src")
    expect(frame).toContain("README.md")
  } finally {
    app.renderer.destroy()
  }
})

test("ProjectTree marks rows whose snapshot changed", async () => {
  const previous = new Map<string, { size: number; mtime: number }>([
    ["README.md", { size: 10, mtime: 1 }],
  ])
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <ProjectTree
          api={api}
          nodes={baseNodes}
          previous={previous}
          expanded={new Map()}
          selectedPath="."
          truncated={false}
          showHidden={false}
          showIgnored={false}
          depth={3}
          onSelect={() => {}}
          onToggle={() => {}}
          onToggleHidden={() => {}}
          onToggleIgnored={() => {}}
          onRefresh={() => {}}
          onBack={() => {}}
        />
      </box>
    ),
    { width: 80, height: 24 },
  )

  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("README.md *")
  } finally {
    app.renderer.destroy()
  }
})

test("ProjectTree renders the truncation hint when truncated is true", async () => {
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <ProjectTree
          api={api}
          nodes={baseNodes}
          expanded={new Map()}
          selectedPath="."
          truncated={true}
          showHidden={false}
          showIgnored={false}
          depth={2}
          onSelect={() => {}}
          onToggle={() => {}}
          onToggleHidden={() => {}}
          onToggleIgnored={() => {}}
          onRefresh={() => {}}
          onBack={() => {}}
        />
      </box>
    ),
    { width: 80, height: 24 },
  )

  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    expect(frame).toMatchSnapshot()
    expect(frame).toContain("(truncated at depth 2")
  } finally {
    app.renderer.destroy()
  }
})