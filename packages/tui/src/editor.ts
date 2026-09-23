import type { CliRenderer } from "@opentui/core"
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { spawn } from "node:child_process"
import type { Stream } from "node:stream"
import { resolveZedDbPath, resolveZedSelection } from "./editor-zed"

type EditorStdio = "inherit" | "pipe" | "ignore" | number | Stream

export type OpenEditorInput = {
  value: string
  renderer: CliRenderer
  cwd?: string
  stdin?: EditorStdio
  /**
   * Optional extension override (default `md`). Used when editing a
   * `policy.json` or any other file the caller wants the editor to
   * syntax-highlight. Does not change the protocol — only the tmp
   * file name.
   */
  extension?: string
  /**
   * Optional display name for the temporary file. Only the basename is
   * used, so callers can expose a useful name without controlling its
   * private temporary directory.
   */
  filename?: string
}

export type OpenEditorResult =
  | { readonly _tag: "ok"; readonly value: string; readonly tmpfile: string }
  | { readonly _tag: "no-editor"; readonly message: string }
  | { readonly _tag: "exit"; readonly code: number | null; readonly signal: NodeJS.Signals | null }
  | { readonly _tag: "spawn-error"; readonly cause: Error }

export function normalizePromptContent(content: string) {
  if (content.endsWith("\r\n")) {
    const body = content.slice(0, -2)
    return !body.includes("\n") && !body.includes("\r") ? body : content
  }

  if (content.endsWith("\n")) {
    const body = content.slice(0, -1)
    return !body.includes("\n") && !body.includes("\r") ? body : content
  }

  return content
}

/**
 * Open an external editor (`$VISUAL` || `$EDITOR`) on a tmp file seeded
 * with `value`. The result is a discriminated union: callers MUST
 * handle `no-editor` (missing env var), `exit` (non-zero exit / SIGINT)
 * and `spawn-error` (the editor binary does not exist). On `ok` the
 * returned `value` is the file contents; on every other branch the
 * renderer is already resumed and the tmp file already removed.
 *
 * The renderer is always suspended, cleared, and resumed in `finally`,
 * even when the persistence step (not part of this function) fails.
 */
export async function openEditor(input: OpenEditorInput): Promise<OpenEditorResult> {
  const editor = process.env.VISUAL || process.env.EDITOR
  if (!editor) {
    return {
      _tag: "no-editor",
      message: "no $EDITOR configured; set EDITOR=vim",
    } satisfies OpenEditorResult
  }
  const extension = normalizeExtension(input.extension)
  const directory = await mkdtemp(path.join(os.tmpdir(), "opencode-editor-")).catch((cause: unknown) => cause)
  if (typeof directory !== "string") {
    return {
      _tag: "spawn-error",
      cause: directory instanceof Error ? directory : new Error(String(directory)),
    } satisfies OpenEditorResult
  }
  const file = path.join(directory, normalizeFilename(input.filename, extension))
  // Restrict the tmp file to the operator so other local users cannot
  // read the draft (the file may be a sensitive `policy.json`).
  try {
    await writeFile(file, input.value, { mode: 0o600 })
  } catch (cause) {
    await rm(directory, { recursive: true, force: true }).catch(() => {})
    return {
      _tag: "spawn-error",
      cause: cause instanceof Error ? cause : new Error(String(cause)),
    } satisfies OpenEditorResult
  }
  // Let any in-flight frame finish before handing the terminal to the
  // external editor. This is especially important for plugin call sites,
  // which do not have a separate renderer lifecycle boundary to await.
  await input.renderer.idle().catch(() => {})
  input.renderer.suspend()
  input.renderer.currentRenderBuffer.clear()
  try {
    const exit = await new Promise<{ code: number | null; signal: NodeJS.Signals | null }>(
      (resolve, reject) => {
        const parts = editor.split(" ")
        // The suspended renderer has released its stdin listener and raw
        // mode, so a terminal editor must inherit that stream while it owns
        // the TTY. Connecting fd 0 to /dev/null leaves Vim/Neovim unable to
        // read input or terminal capability responses.
        const child = spawn(parts[0]!, [...parts.slice(1), file], {
          cwd: input.cwd && existsSync(input.cwd) ? input.cwd : process.cwd(),
          stdio: [input.stdin ?? "inherit", "inherit", "inherit"],
          env: editorEnvironment(),
          shell: process.platform === "win32",
        })
        child.on("error", reject)
        child.on("exit", (code, signal) => {
          resolve({ code, signal })
        })
      },
    ).catch((cause: unknown) => {
      return { __spawnError: cause instanceof Error ? cause : new Error(String(cause)) }
    })
    if ("__spawnError" in exit) {
      return { _tag: "spawn-error", cause: exit.__spawnError } satisfies OpenEditorResult
    }
    // A non-zero exit (e.g. SIGINT from Ctrl+C inside Vim, or `:cq`)
    // is reported back to the caller as `exit` so the UI can show the
    // proper reason — but the tmp file is still cleaned up in `finally`.
    if (exit.code !== 0) {
      return {
        _tag: "exit",
        code: exit.code,
        signal: exit.signal,
      } satisfies OpenEditorResult
    }
    // The editor might delete the tmp file (e.g. `:!rm $FILE` in
    // vim); in that case there is nothing to read back, so we report
    // an empty edit rather than throwing.
    const value = await readFile(file, "utf8").catch(() => "")
    return { _tag: "ok", value, tmpfile: file } satisfies OpenEditorResult
  } finally {
    await rm(directory, { recursive: true, force: true }).catch(() => {})
    input.renderer.currentRenderBuffer.clear()
    input.renderer.resume()
    input.renderer.requestRender()
  }
}

function normalizeExtension(extension: string | undefined): string {
  if (!extension) return "md"
  const trimmed = extension.replace(/^\.+/, "").trim()
  return trimmed.length > 0 ? trimmed : "md"
}

function normalizeFilename(filename: string | undefined, extension: string): string {
  if (!filename) return `draft.${extension}`
  const basename = path.basename(filename.trim())
  if (!basename || basename === "." || basename === "..") return `draft.${extension}`
  return basename
}

function editorEnvironment(): NodeJS.ProcessEnv {
  return {
    ...process.env,
    ...(process.env.POSITRONIC_EDITOR_XDG_DATA_HOME
      ? { XDG_DATA_HOME: process.env.POSITRONIC_EDITOR_XDG_DATA_HOME }
      : {}),
    ...(process.env.POSITRONIC_EDITOR_XDG_CONFIG_HOME
      ? { XDG_CONFIG_HOME: process.env.POSITRONIC_EDITOR_XDG_CONFIG_HOME }
      : {}),
    ...(process.env.POSITRONIC_EDITOR_XDG_STATE_HOME
      ? { XDG_STATE_HOME: process.env.POSITRONIC_EDITOR_XDG_STATE_HOME }
      : {}),
    ...(process.env.POSITRONIC_EDITOR_XDG_CACHE_HOME
      ? { XDG_CACHE_HOME: process.env.POSITRONIC_EDITOR_XDG_CACHE_HOME }
      : {}),
  }
}

/** @deprecated — use {@link openEditor} and handle the discriminated result. */
export async function openEditorLegacy(input: { value: string; renderer: CliRenderer; cwd?: string; stdin?: EditorStdio }) {
  const result = await openEditor(input)
  if (result._tag !== "ok") return undefined
  return result.value
}

export function discoverEditorConnection(directory: string) {
  const root = path.join(os.homedir(), ".claude", "ide")
  const contains = (parent: string) => {
    const resolved = path.resolve(parent)
    const relative = path.relative(resolved, path.resolve(directory))
    return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative)) ? resolved.length : 0
  }
  try {
    return readdirSync(root)
      .filter((entry) => entry.endsWith(".lock"))
      .flatMap((entry) => {
        const file = path.join(root, entry)
        const port = Number.parseInt(path.basename(file, ".lock"), 10)
        if (!Number.isInteger(port) || port <= 0 || port > 65535) return []
        try {
          const value = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>
          if (value.transport !== undefined && value.transport !== "ws") return []
          const folders = Array.isArray(value.workspaceFolders)
            ? value.workspaceFolders.filter((item): item is string => typeof item === "string")
            : []
          const score = Math.max(0, ...folders.map(contains))
          if (!score) return []
          return [
            {
              url: `ws://127.0.0.1:${port}`,
              authToken: typeof value.authToken === "string" ? value.authToken : undefined,
              source: `lock:${port}`,
              score,
              mtime: statSync(file).mtimeMs,
            },
          ]
        } catch {
          return []
        }
      })
      .sort((left, right) => right.score - left.score || right.mtime - left.mtime)
      .map(({ url, authToken, source }) => ({ url, authToken, source }))[0]
  } catch {
    return undefined
  }
}

export const editorIntegration = {
  connection: discoverEditorConnection,
  selection: (directory: string) => resolveZedSelection(resolveZedDbPath() ?? "", directory),
}
