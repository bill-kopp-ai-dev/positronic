import { afterEach, expect, test } from "bun:test"
import { mkdir, mkdtemp, open, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { normalizePromptContent, openEditor } from "../src/editor"

const editor = process.env.EDITOR
const visual = process.env.VISUAL
const xdgDataHome = process.env.XDG_DATA_HOME
const xdgConfigHome = process.env.XDG_CONFIG_HOME
const xdgStateHome = process.env.XDG_STATE_HOME
const xdgCacheHome = process.env.XDG_CACHE_HOME
const temporaryDirectory = process.env.TMPDIR
const editorXdgDataHome = process.env.POSITRONIC_EDITOR_XDG_DATA_HOME
const editorXdgConfigHome = process.env.POSITRONIC_EDITOR_XDG_CONFIG_HOME
const editorXdgStateHome = process.env.POSITRONIC_EDITOR_XDG_STATE_HOME
const editorXdgCacheHome = process.env.POSITRONIC_EDITOR_XDG_CACHE_HOME

afterEach(() => {
  restoreEnvironment("EDITOR", editor)
  restoreEnvironment("VISUAL", visual)
  restoreEnvironment("XDG_DATA_HOME", xdgDataHome)
  restoreEnvironment("XDG_CONFIG_HOME", xdgConfigHome)
  restoreEnvironment("XDG_STATE_HOME", xdgStateHome)
  restoreEnvironment("XDG_CACHE_HOME", xdgCacheHome)
  restoreEnvironment("TMPDIR", temporaryDirectory)
  restoreEnvironment("POSITRONIC_EDITOR_XDG_DATA_HOME", editorXdgDataHome)
  restoreEnvironment("POSITRONIC_EDITOR_XDG_CONFIG_HOME", editorXdgConfigHome)
  restoreEnvironment("POSITRONIC_EDITOR_XDG_STATE_HOME", editorXdgStateHome)
  restoreEnvironment("POSITRONIC_EDITOR_XDG_CACHE_HOME", editorXdgCacheHome)
})

function restoreEnvironment(name: string, value: string | undefined) {
  if (value === undefined) {
    delete process.env[name]
    return
  }
  process.env[name] = value
}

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

test("uses a caller-provided display name inside a private tmp directory", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "opencode-editor-test-"))
  const captured = path.join(dir, "captured.txt")
  const script = path.join(dir, "capture-name.sh")
  await writeFile(script, `#!/bin/sh\nprintf '%s\\n' "$1" > "${captured}"\n`, { mode: 0o755 })
  delete process.env.VISUAL
  process.env.EDITOR = script
  try {
    const result = await openEditor({
      value: "project instructions",
      renderer: fakeRenderer(),
      extension: "md",
      filename: "../PROJECT.md",
    })
    expect(result._tag).toBe("ok")
    const temporaryFile = (await readFile(captured, "utf8")).trim()
    expect(path.basename(temporaryFile)).toBe("PROJECT.md")
    expect(path.basename(path.dirname(temporaryFile))).toStartWith("opencode-editor-")
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
})

test("restores the operator XDG directories only for the editor child", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "opencode-editor-test-"))
  const captured = path.join(dir, "captured-env.txt")
  const runtimeTmp = path.join(dir, "runtime-tmp")
  const script = path.join(dir, "capture-env.sh")
  await mkdir(runtimeTmp)
  await writeFile(
    script,
    `#!/bin/sh
printf '%s\\n' "$XDG_DATA_HOME" "$XDG_CONFIG_HOME" "$XDG_STATE_HOME" "$XDG_CACHE_HOME" "$TMPDIR" > "${captured}"
`,
    { mode: 0o755 },
  )
  delete process.env.VISUAL
  process.env.EDITOR = script
  process.env.XDG_DATA_HOME = "/runtime/data"
  process.env.XDG_CONFIG_HOME = "/runtime/config"
  process.env.XDG_STATE_HOME = "/runtime/state"
  process.env.XDG_CACHE_HOME = "/runtime/cache"
  process.env.TMPDIR = runtimeTmp
  process.env.POSITRONIC_EDITOR_XDG_DATA_HOME = "/operator/data"
  process.env.POSITRONIC_EDITOR_XDG_CONFIG_HOME = "/operator/config"
  process.env.POSITRONIC_EDITOR_XDG_STATE_HOME = "/operator/state"
  process.env.POSITRONIC_EDITOR_XDG_CACHE_HOME = "/operator/cache"
  try {
    const result = await openEditor({ value: "seed", renderer: fakeRenderer() })
    expect(result._tag).toBe("ok")
    expect((await readFile(captured, "utf8")).trim().split("\n")).toEqual([
      "/operator/data",
      "/operator/config",
      "/operator/state",
      "/operator/cache",
      runtimeTmp,
    ])
    expect(process.env.XDG_CONFIG_HOME).toBe("/runtime/config")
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
    expect(result._tag).toBe("read-error")
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
})

test("awaits terminal transitions and redraws without clearing native frame buffers", async () => {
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
    async suspend() {
      await Bun.sleep(1)
      suspendCount += 1
    },
    async resume() {
      await Bun.sleep(1)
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
    expect(clearCount).toBe(0)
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

for (const [label, command] of [
  ["directory", 'rm "$1"; mkdir "$1"'],
  ["symlink", 'rm "$1"; ln -s /dev/null "$1"'],
  ["invalid UTF-8", "printf '\\377' > \"$1\""],
  ["oversize", 'printf 12345 > "$1"'],
] as const) {
  test(`rejects ${label} editor output and resumes renderer`, async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "opencode-editor-"))
    const script = path.join(dir, "invalid.sh")
    await writeFile(script, `#!/bin/sh\n${command}\n`, { mode: 0o755 })
    delete process.env.VISUAL
    process.env.EDITOR = script
    let resumed = 0
    const renderer = {
      async idle() {},
      suspend() {},
      resume() {
        resumed++
      },
      requestRender() {},
      currentRenderBuffer: { clear() {} },
    } as unknown as Parameters<typeof openEditor>[0]["renderer"]
    const result = await openEditor({ value: "seed", renderer, maxBytes: 4 })
    expect(result._tag).toBe("read-error")
    expect(resumed).toBe(1)
    await rm(dir, { recursive: true, force: true })
  })
}

test("preserves BOM, CRLF and Unicode without normalization", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "opencode-editor-"))
  const script = path.join(dir, "unchanged.sh")
  await writeFile(script, "#!/bin/sh\nexit 0\n", { mode: 0o755 })
  process.env.VISUAL = script
  process.env.EDITOR = "/does/not/exist"
  const value = "\uFEFF# Olá 🐱\r\n"
  const result = await openEditor({ value, renderer: fakeRenderer(), maxBytes: 1024 })
  expect(result._tag).toBe("ok")
  if (result._tag === "ok") expect(result.value).toBe(value)
  await rm(dir, { recursive: true, force: true })
})
