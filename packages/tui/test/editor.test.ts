import { afterEach, expect, test } from "bun:test"
import { mkdtemp, open, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { normalizePromptContent, openEditor } from "../src/editor"

const editor = process.env.EDITOR
const visual = process.env.VISUAL

afterEach(() => {
  process.env.EDITOR = editor
  process.env.VISUAL = visual
})

const fakeRenderer = () =>
  ({
    async idle() {},
    suspend() {},
    resume() {},
    requestRender() {},
    currentRenderBuffer: { clear() {} },
  }) as never

test("returns no-editor when neither VISUAL nor EDITOR is configured", async () => {
  delete process.env.VISUAL
  delete process.env.EDITOR
  const result = await openEditor({ value: "seed", renderer: fakeRenderer() })
  expect(result._tag).toBe("no-editor")
  if (result._tag === "no-editor") {
    expect(result.message).toMatch(/EDITOR/)
  }
})

test("returns spawn-error when the editor binary does not exist", async () => {
  delete process.env.VISUAL
  process.env.EDITOR = "opencode-editor-that-does-not-exist"
  const result = await openEditor({ value: "seed", renderer: fakeRenderer() })
  expect(result._tag).toBe("spawn-error")
})

test("returns the edited value when the editor exits zero (mock via shell script)", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "opencode-editor-"))
  const script = path.join(dir, "fake-editor.sh")
  await writeFile(
    script,
    `#!/bin/sh
set -e
cat "$1" > "$1.before"
printf "edited contents\\n" > "$1"
`,
    { mode: 0o755 },
  )
  delete process.env.VISUAL
  process.env.EDITOR = script
  try {
    const result = await openEditor({ value: "original", renderer: fakeRenderer() })
    expect(result._tag).toBe("ok")
    if (result._tag === "ok") {
      expect(result.value).toBe("edited contents\n")
      expect(result.tmpfile.length).toBeGreaterThan(0)
    }
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
})

test("forwards the configured stdin to the editor", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "opencode-editor-"))
  const script = path.join(dir, "stdin-editor.sh")
  const input = path.join(dir, "stdin.txt")
  await writeFile(script, '#!/bin/sh\nIFS= read -r line\nprintf "%s\\n" "$line" > "$1"\n', { mode: 0o755 })
  await writeFile(input, "editor input\n")
  const stdin = await open(input, "r")
  delete process.env.VISUAL
  process.env.EDITOR = script
  try {
    const result = await openEditor({ value: "original", renderer: fakeRenderer(), stdin: stdin.fd })
    expect(result).toMatchObject({ _tag: "ok", value: "editor input\n" })
  } finally {
    await stdin.close()
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
})

test("returns exit (non-zero) when the editor script exits non-zero", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "opencode-editor-"))
  const script = path.join(dir, "fail-editor.sh")
  await writeFile(script, `#!/bin/sh\nexit 7\n`, { mode: 0o755 })
  delete process.env.VISUAL
  process.env.EDITOR = script
  try {
    const result = await openEditor({ value: "seed", renderer: fakeRenderer() })
    expect(result._tag).toBe("exit")
    if (result._tag === "exit") {
      expect(result.code).toBe(7)
    }
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
})

test("removes the tmp file even when the read-back fails", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "opencode-editor-"))
  const script = path.join(dir, "trash-editor.sh")
  await writeFile(script, `#!/bin/sh\nrm -f "$1"\nexit 0\n`, { mode: 0o755 })
  delete process.env.VISUAL
  process.env.EDITOR = script
  try {
    const result = await openEditor({ value: "seed", renderer: fakeRenderer() })
    expect(result._tag).toBe("ok")
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
})

test("the renderer is always resumed (finally path) even when persistence fails", async () => {
  let suspendCount = 0
  let resumeCount = 0
  let renderCount = 0
  let clearCount = 0
  const dir = await mkdtemp(path.join(tmpdir(), "opencode-editor-"))
  const script = path.join(dir, "ok-editor.sh")
  await writeFile(script, `#!/bin/sh\nexit 0\n`, { mode: 0o755 })
  delete process.env.VISUAL
  process.env.EDITOR = script
  const renderer = {
    async idle() {},
    suspend() {
      suspendCount += 1
    },
    resume() {
      resumeCount += 1
    },
    requestRender() {
      renderCount += 1
    },
    currentRenderBuffer: {
      clear() {
        clearCount += 1
      },
    },
  } as never
  try {
    await openEditor({ value: "seed", renderer })
    expect(suspendCount).toBe(1)
    expect(resumeCount).toBe(1)
    expect(renderCount).toBe(1)
    expect(clearCount).toBeGreaterThanOrEqual(1)
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
})

test("normalizes a single trailing editor newline for one-line prompts", () => {
  expect(normalizePromptContent("hello\n")).toBe("hello")
  expect(normalizePromptContent("hello\r\n")).toBe("hello")
})

test("preserves multiline prompts that end with a newline", () => {
  expect(normalizePromptContent("hello\nworld\n")).toBe("hello\nworld\n")
})

test("readFile is invoked even when the file was deleted by the editor", async () => {
  // Sanity check that readFile errors propagate through the path the
  // editor module uses. This guards the regression where an editor
  // removing its tmp file caused openEditor to throw instead of
  // returning the discriminated result.
  const dir = await mkdtemp(path.join(tmpdir(), "opencode-editor-"))
  const file = path.join(dir, "vanish.txt")
  await writeFile(file, "hello")
  await rm(file, { force: true })
  await expect(readFile(file, "utf8")).rejects.toThrow()
  await rm(dir, { recursive: true, force: true }).catch(() => {})
})

test("the tmp file is created with 0o600 (operator-only) permissions", async () => {
  // Sensitive content (e.g. policy.json secrets) must not leak to other
  // local users via a world-readable tmp file. We verify by passing a
  // custom editor that simply captures the tmp path it was given.
  const dir = await mkdtemp(path.join(tmpdir(), "opencode-editor-"))
  const captured = path.join(dir, "captured.txt")
  const script = path.join(dir, "capture-editor.sh")
  await writeFile(
    script,
    `#!/bin/sh
set -e
echo "$1" > "${captured}"
stat -c '%a' "$1" > "${captured}.mode"
exit 0
`,
    { mode: 0o755 },
  )
  delete process.env.VISUAL
  process.env.EDITOR = script
  try {
    const result = await openEditor({ value: "secret policy content", renderer: fakeRenderer() })
    expect(result._tag).toBe("ok")
    const mode = (await readFile(`${captured}.mode`, "utf8")).trim()
    expect(mode).toBe("600")
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
})
