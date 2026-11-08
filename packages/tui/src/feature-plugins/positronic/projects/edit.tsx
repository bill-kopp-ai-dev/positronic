/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { TextAttributes } from "@opentui/core"
import { Match, Show, Switch } from "solid-js"
import { openEditor, type OpenEditorResult } from "../../../editor"
import type { FileResponse, ProjectSummary } from "./types"
import { Card, StatusBadge } from "./chrome"

export type EditorTarget =
  | { readonly _tag: "structured"; readonly kind: "instructions" | "policy" | "metadata" }
  | { readonly _tag: "arbitrary"; readonly relpath: string }

/**
 * The status the TUI shows in the right pane while waiting for
 * `$EDITOR` to exit.
 */
export type EditStatus =
  | { readonly _tag: "idle" }
  | { readonly _tag: "loading"; readonly tmpfile?: string }
  | { readonly _tag: "ok" }
  | { readonly _tag: "no-editor"; readonly message: string }
  // `NodeJS.Signals` (the type used by `OpenEditorResult`) is a string
  // union on the platform runtime; carrying it as `string | null`
  // erases the variant. Either is acceptable for the user-facing hint,
  // but the wider type keeps callers honest.
  | { readonly _tag: "exit"; readonly code: number | null; readonly signal: NodeJS.Signals | null }
  | { readonly _tag: "spawn-error"; readonly message: string }
  | { readonly _tag: "conflict"; readonly current: FileResponse; readonly base: string; readonly draft: string }
  | { readonly _tag: "validation-error"; readonly message: string }
  | { readonly _tag: "error"; readonly message: string }

const METADATA_FIELDS = ["displayName", "description", "operations"] as const

export function metadataPatch(original: string, draft: string) {
  const before = parseMetadata(original)
  const after = parseMetadata(draft)
  return Object.fromEntries(
    METADATA_FIELDS.flatMap((key) => {
      const wasPresent = Object.hasOwn(before, key)
      const isPresent = Object.hasOwn(after, key)
      if (wasPresent === isPresent && sameJson(before[key], after[key])) return []
      return [[key, isPresent ? after[key] : null]]
    }),
  )
}

export function mergeMetadataDraft(original: string, draft: string, current: string) {
  const merged = parseMetadata(current)
  for (const [key, value] of Object.entries(metadataPatch(original, draft))) {
    if (value === null) delete merged[key]
    else merged[key] = value
  }
  return JSON.stringify(merged, null, 2) + "\n"
}

function parseMetadata(content: string) {
  const value: unknown = JSON.parse(content)
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new Error("project.json must be a JSON object")
  return value as Record<string, unknown>
}

function sameJson(left: unknown, right: unknown) {
  return JSON.stringify(normalizeJson(left)) === JSON.stringify(normalizeJson(right))
}

function normalizeJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalizeJson)
  if (typeof value !== "object" || value === null) return value
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, normalizeJson((value as Record<string, unknown>)[key])]))
}

export type EditArbitraryProps = {
  api: TuiPluginApi
  projectKey: string
  relpath: string
  status: EditStatus
}

const EDITOR_HINTS = "Vim/Neovim: i edit · Esc normal · :help commands"
const EDITOR_ACTIONS = "Save: :wq · cancel: :cq · LazyVim: Space command menu"

/**
 * `<EditArbitrary>` renders the right-pane state for editing an
 * arbitrary file picked from the project tree. The actual
 * openEditor + PUT projectFile flow lives in the parent layout; this
 * component only renders the visible state machine. The footer text
 * comes from the parent so it can render inside the existing frame.
 */
export function EditArbitrary(props: EditArbitraryProps) {
  return (
    <box data-testid="edit-arbitrary" flexGrow={1} minHeight={0} flexDirection="column">
      <Card api={props.api} tone="info" title="Edit file">
        <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>
          {props.relpath}
        </text>
      </Card>
      <Show when={props.status._tag === "loading"}>
        <Card api={props.api} tone="muted" title="$EDITOR">
          <text fg={props.api.theme.current.text}>
            waiting for editor exit
            {props.status._tag === "loading" && props.status.tmpfile ? ` on ${props.status.tmpfile}` : ""}
          </text>
          <text fg={props.api.theme.current.textMuted}>{EDITOR_HINTS}</text>
          <text fg={props.api.theme.current.textMuted}>{EDITOR_ACTIONS}</text>
        </Card>
      </Show>
      <StatusPanel api={props.api} status={props.status} />
    </box>
  )
}

export type EditStructuredProps = {
  api: TuiPluginApi
  projectKey: string
  target: "instructions" | "policy" | "metadata"
  summary: ProjectSummary
  status: EditStatus
}

export function EditStructured(props: EditStructuredProps) {
  const label =
    props.target === "instructions"
      ? ".positronic/PROJECT.md"
      : props.target === "metadata"
        ? ".positronic/project.json"
        : ".positronic/policy.json"
  return (
    <box data-testid="edit-structured" flexGrow={1} minHeight={0} flexDirection="column">
      <Card api={props.api} tone="info" title="Edit capsule">
        <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.primary}>
          {label}
        </text>
      </Card>
      <Show when={props.status._tag === "loading"}>
        <Card api={props.api} tone="muted" title="$EDITOR">
          <text fg={props.api.theme.current.text}>
            waiting for editor exit
            {props.status._tag === "loading" && props.status.tmpfile ? ` on ${props.status.tmpfile}` : ""}
          </text>
          <text fg={props.api.theme.current.textMuted}>{EDITOR_HINTS}</text>
          <text fg={props.api.theme.current.textMuted}>{EDITOR_ACTIONS}</text>
        </Card>
      </Show>
      <StatusPanel api={props.api} status={props.status} />
    </box>
  )
}

function StatusPanel(props: { api: TuiPluginApi; status: EditStatus }) {
  return (
    <Switch>
      <Match when={props.status._tag === "ok"}>
        <StatusBadge api={props.api} kind="saved" label="saved." />
      </Match>
      <Match when={props.status._tag === "no-editor"}>
        <StatusBadge api={props.api} kind="error" label="no $EDITOR configured" />
        <text fg={props.api.theme.current.error ?? "red"}>
          {props.status._tag === "no-editor" ? props.status.message : ""}
        </text>
      </Match>
      <Match when={props.status._tag === "exit"}>
        <StatusBadge api={props.api} kind="error" label="editor exited non-zero" />
        <text fg={props.api.theme.current.error ?? "red"}>
          {props.status._tag === "exit"
            ? `editor exited ${props.status.code ?? "?"}${props.status.signal ? ` (signal ${props.status.signal})` : ""}, no changes`
            : ""}
        </text>
      </Match>
      <Match when={props.status._tag === "spawn-error"}>
        <StatusBadge api={props.api} kind="error" label="unable to start editor" />
        <text fg={props.api.theme.current.error ?? "red"}>
          {props.status._tag === "spawn-error" ? props.status.message : ""}
        </text>
      </Match>
      <Match when={props.status._tag === "conflict"}>
        <ConflictView
          api={props.api}
          current={props.status._tag === "conflict" ? props.status.current : undefined}
          draft={props.status._tag === "conflict" ? props.status.draft : undefined}
        />
      </Match>
      <Match when={props.status._tag === "validation-error"}>
        <StatusBadge api={props.api} kind="warn" label="validation failed" />
        <text fg={props.api.theme.current.warning ?? props.api.theme.current.error ?? "red"}>
          {props.status._tag === "validation-error" ? props.status.message : ""}
        </text>
      </Match>
      <Match when={props.status._tag === "error"}>
        <StatusBadge api={props.api} kind="error" label="edit failed" />
        <text fg={props.api.theme.current.error ?? "red"}>
          {props.status._tag === "error" ? props.status.message : ""}
        </text>
      </Match>
    </Switch>
  )
}

function ConflictView(props: { api: TuiPluginApi; current?: FileResponse; draft?: string }) {
  return (
    <Card api={props.api} tone="danger" title="Conflict on disk">
      <text fg={props.api.theme.current.error ?? "red"}>
        the file changed on disk since you opened it. what would you like to do?
      </text>
      <text fg={props.api.theme.current.textMuted}>y reload current · n keep draft · esc cancel</text>
    </Card>
  )
}

/**
 * Open `$EDITOR` on a tmp file seeded with `value`. The tmp file uses
 * the caller-provided `extension` so editors syntax-highlight the
 * content. The function never throws: the discriminated result is
 * the source of truth.
 */
export async function spawnEditorOnTmp(input: {
  api: TuiPluginApi
  value: string
  extension: string
  filename: string
}): Promise<OpenEditorResult> {
  return openEditor({
    renderer: input.api.renderer,
    value: input.value,
    extension: input.extension,
    filename: input.filename,
  })
}
