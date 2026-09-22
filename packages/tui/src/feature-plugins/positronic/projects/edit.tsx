/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { TextAttributes } from "@opentui/core"
import { Match, Show, Switch } from "solid-js"
import { openEditor, type OpenEditorResult } from "../../../editor"
import type { FileResponse, ProjectSummary } from "./types"

export type EditorTarget =
  | { readonly _tag: "structured"; readonly kind: "instructions" | "policy" }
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
  | { readonly _tag: "conflict"; readonly current: FileResponse; readonly draft: string }
  | { readonly _tag: "validation-error"; readonly message: string }
  | { readonly _tag: "error"; readonly message: string }

export type EditArbitraryProps = {
  api: TuiPluginApi
  projectKey: string
  relpath: string
  status: EditStatus
}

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
      <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.text}>
        Edit {props.relpath}
      </text>
      <Show when={props.status._tag === "loading"}>
        <text fg={props.api.theme.current.textMuted}>
          {props.status._tag === "loading" && props.status.tmpfile
            ? `(waiting for $EDITOR exit on ${props.status.tmpfile}; ctrl+c cancela)`
            : "(preparing editor...)"}
        </text>
      </Show>
      <Switch>
        <Match when={props.status._tag === "ok"}>
          <text fg={props.api.theme.current.primary}>saved.</text>
        </Match>
        <Match when={props.status._tag === "no-editor"}>
          <text fg="red">
            {props.status._tag === "no-editor" ? props.status.message : ""}
          </text>
        </Match>
        <Match when={props.status._tag === "exit"}>
          <text fg="red">
            {props.status._tag === "exit"
              ? `editor exited ${props.status.code ?? "?"}${props.status.signal ? ` (signal ${props.status.signal})` : ""}, no changes`
              : ""}
          </text>
        </Match>
        <Match when={props.status._tag === "spawn-error"}>
          <text fg="red">
            {props.status._tag === "spawn-error" ? `unable to start editor: ${props.status.message}` : ""}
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
          <text fg="red">
            {props.status._tag === "validation-error" ? props.status.message : ""}
          </text>
        </Match>
        <Match when={props.status._tag === "error"}>
          <text fg="red">{props.status._tag === "error" ? props.status.message : ""}</text>
        </Match>
      </Switch>
    </box>
  )
}

export type EditStructuredProps = {
  api: TuiPluginApi
  projectKey: string
  target: "instructions" | "policy"
  summary: ProjectSummary
  status: EditStatus
}

export function EditStructured(props: EditStructuredProps) {
  const label = props.target === "instructions" ? ".positronic/PROJECT.md" : ".positronic/policy.json"
  return (
    <box data-testid="edit-structured" flexGrow={1} minHeight={0} flexDirection="column">
      <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.text}>
        Edit {label}
      </text>
      <Show when={props.status._tag === "loading"}>
        <text fg={props.api.theme.current.textMuted}>
          {props.status._tag === "loading" && props.status.tmpfile
            ? `(waiting for $EDITOR exit on ${props.status.tmpfile}; ctrl+c cancela)`
            : "(preparing editor...)"}
        </text>
      </Show>
      <Switch>
        <Match when={props.status._tag === "ok"}>
          <text fg={props.api.theme.current.primary}>saved.</text>
        </Match>
        <Match when={props.status._tag === "no-editor"}>
          <text fg="red">
            {props.status._tag === "no-editor" ? props.status.message : ""}
          </text>
        </Match>
        <Match when={props.status._tag === "exit"}>
          <text fg="red">
            {props.status._tag === "exit"
              ? `editor exited ${props.status.code ?? "?"}${props.status.signal ? ` (signal ${props.status.signal})` : ""}, no changes`
              : ""}
          </text>
        </Match>
        <Match when={props.status._tag === "spawn-error"}>
          <text fg="red">
            {props.status._tag === "spawn-error" ? `unable to start editor: ${props.status.message}` : ""}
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
          <text fg="red">
            {props.status._tag === "validation-error" ? props.status.message : ""}
          </text>
        </Match>
        <Match when={props.status._tag === "error"}>
          <text fg="red">{props.status._tag === "error" ? props.status.message : ""}</text>
        </Match>
      </Switch>
    </box>
  )
}

function ConflictView(props: { api: TuiPluginApi; current?: FileResponse; draft?: string }) {
  return (
    <box flexDirection="column">
      <text fg="red">the file changed on disk since you opened it. what would you like to do?</text>
      <text fg={props.api.theme.current.textMuted}>y reload · n keep my draft · esc cancel</text>
    </box>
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
}): Promise<OpenEditorResult> {
  return openEditor({
    renderer: input.api.renderer,
    value: input.value,
    extension: input.extension,
  })
}
