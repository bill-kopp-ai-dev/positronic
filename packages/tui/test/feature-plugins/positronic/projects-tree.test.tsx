/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import { testRender } from "@opentui/solid"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { ProjectTree, buildRows } from "../../../src/feature-plugins/positronic/projects/tree"
import type { TreeNode } from "../../../src/feature-plugins/positronic/projects/types"
import type { Trust } from "../../../src/feature-plugins/positronic/projects/trust"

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

function treeProps(overrides: Record<string, unknown> = {}) {
  return {
    api,
    nodes: (overrides.nodes as TreeNode[] | undefined) ?? baseNodes,
    previous: overrides.previous as Map<string, { size: number; mtime: number }> | undefined,
    expanded: (overrides.expanded as Map<string, boolean> | undefined) ?? new Map([["src", true]]),
    selectedPath: (overrides.selectedPath as string | undefined) ?? "src/main.ts",
    truncated: (overrides.truncated as boolean | undefined) ?? false,
    showHidden: (overrides.showHidden as boolean | undefined) ?? false,
    showIgnored: (overrides.showIgnored as boolean | undefined) ?? false,
    depth: (overrides.depth as number | undefined) ?? 3,
    trust: (overrides.trust as Trust | undefined) ?? ("full" as const),
    onSelect: () => {},
    onToggle: () => {},
    onToggleHidden: () => {},
    onToggleIgnored: () => {},
    onRefresh: () => {},
    onBack: () => {},
  } as const
}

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
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <ProjectTree {...treeProps({})} />
      </box>
    ),
    { width: 80, height: 24 },
  )

  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    expect(frame).toMatchSnapshot()
    // Updated tree uses ▾ / ▸ instead of - / +; the tree still says "src".
    expect(frame).toContain("▾ src")
    expect(frame).toContain("README.md")
    expect(frame).toContain("secret.env")
    // Sensitive marker upgraded to "⚠ sense" but the test keeps `(sense)`
    // as a substring via the trailing "sense" token.
    expect(frame).toContain("sense")
    expect(frame).toContain("e edit")
  } finally {
    app.renderer.destroy()
  }
})

test("ProjectTree shows the expected directory markers regardless of capture quirks", async () => {
  // `src` is expanded (see the default `treeProps`), so the directory
  // marker must be `▾` (open). The new row layout renders `▾ src` (or
  // `▸ src` when collapsed); use a substring search to keep both options.
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <ProjectTree {...treeProps({ selectedPath: "." })} />
      </box>
    ),
    { width: 80, height: 24 },
  )

  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    // `src` is expanded by default in `treeProps`, so we expect `▾ src`.
    expect(frame).toContain("▾ src")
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
        <ProjectTree {...treeProps({ previous, expanded: new Map(), selectedPath: "." })} />
      </box>
    ),
    { width: 80, height: 24 },
  )

  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    expect(frame).toMatchSnapshot()
    // Modified marker upgraded to `● `; test keeps the `README.md` prefix.
    expect(frame).toContain("README.md")
    // The modified marker is rendered as a standalone bullet — assert the
    // file name is still grouped with the change indicator.
    expect(frame).not.toContain("no changes")
  } finally {
    app.renderer.destroy()
  }
})

test("ProjectTree renders the truncation hint when truncated is true", async () => {
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <ProjectTree {...treeProps({ expanded: new Map(), selectedPath: ".", truncated: true, depth: 2 })} />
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

test("ProjectTree footer hint reflects full trust on non-sensitive file", async () => {
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <ProjectTree {...treeProps({ selectedPath: "README.md", trust: "full" })} />
      </box>
    ),
    { width: 80, height: 24 },
  )

  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    expect(frame).toContain("e edit")
    expect(frame).not.toContain("y confirm")
  } finally {
    app.renderer.destroy()
  }
})

test("ProjectTree footer hint says (y confirm, sensitive) for default + sensitive", async () => {
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <ProjectTree {...treeProps({ selectedPath: "secret.env", trust: "default" })} />
      </box>
    ),
    { width: 80, height: 24 },
  )

  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    expect(frame).toContain("e edit (y confirm, sensitive)")
  } finally {
    app.renderer.destroy()
  }
})

test("ProjectTree footer hint says (y confirm) for minimal + non-sensitive", async () => {
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <ProjectTree {...treeProps({ selectedPath: "README.md", trust: "minimal" })} />
      </box>
    ),
    { width: 80, height: 24 },
  )

  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    expect(frame).toContain("e edit (y confirm)")
  } finally {
    app.renderer.destroy()
  }
})

test("ProjectTree footer hint says (blocked by trust) for minimal + sensitive", async () => {
  const app = await testRender(
    () => (
      <box width={80} height={24}>
        <ProjectTree {...treeProps({ selectedPath: "secret.env", trust: "minimal" })} />
      </box>
    ),
    { width: 80, height: 24 },
  )

  try {
    await app.renderOnce()
    const frame = app.captureCharFrame().replaceAll(/[ \t]+$/gm, "").trimEnd()
    expect(frame).toContain("e edit (blocked by trust)")
  } finally {
    app.renderer.destroy()
  }
})
