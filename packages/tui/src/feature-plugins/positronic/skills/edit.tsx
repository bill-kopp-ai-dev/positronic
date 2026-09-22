/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { TextAttributes } from "@opentui/core"
import { Match, Show, Switch } from "solid-js"
import { openEditor, type OpenEditorResult } from "../../../editor"
import type { SkillFile } from "./types"

/**
 * The status the TUI shows in the right pane while waiting for
 * `$EDITOR` to exit (Local Skills) or for a Global update proposal to
 * be staged.
 */
export type EditStatus =
  | { readonly _tag: "idle" }
  | { readonly _tag: "loading"; readonly tmpfile?: string }
  | { readonly _tag: "ok"; readonly operation: "edit-local" | "stage-update-global" }
  | { readonly _tag: "no-editor"; readonly message: string }
  | { readonly _tag: "exit"; readonly code: number | null; readonly signal: NodeJS.Signals | null }
  | { readonly _tag: "spawn-error"; readonly message: string }
  | { readonly _tag: "conflict"; readonly current: SkillFile; readonly draft: string }
  | { readonly _tag: "validation-error"; readonly message: string }
  | { readonly _tag: "error"; readonly message: string }

export type EditSkillProps = {
  api: TuiPluginApi
  scope: "global" | "local"
  skill: SkillFile
  status: EditStatus
}

/**
 * `<EditSkill>` renders the right-pane state for editing an installed
 * skill. The actual openEditor + POST skill/edit flow lives in the
 * parent layout; this component is presentation-only.
 *
 * Two operation shapes:
 *   - `scope: "local"` — open `$EDITOR` on a tmp file seeded with
 *     `skill.content`, then `POST /experimental/positronic/skill/edit`
 *     with `expectedMtime: skill.mtime`. 409 conflicts surface a
 *     reload/diff/cancel prompt.
 *   - `scope: "global"` — open `$EDITOR` on a tmp file, then
 *     `POST /experimental/positronic/skill/edit` with
 *     `acknowledgeGlobal: true`. The destination is not overwritten;
 *     an update proposal is staged for operator approval.
 */
export function EditSkill(props: EditSkillProps) {
  const label = props.scope === "global" ? "Global Skill (stage update)" : "Local Skill (edit in place)"
  return (
    <box data-testid="edit-skill" flexGrow={1} minHeight={0} flexDirection="column">
      <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.text}>
        {label}: {props.skill.name}
      </text>
      <text fg={props.api.theme.current.textMuted}>{props.skill.path}</text>
      <Show when={props.status._tag === "loading"}>
        <text fg={props.api.theme.current.textMuted}>
          {props.status._tag === "loading" && props.status.tmpfile
            ? `(waiting for $EDITOR exit on ${props.status.tmpfile}; ctrl+c cancels)`
            : "(preparing editor...)"}
        </text>
      </Show>
      <Switch>
        <Match when={props.status._tag === "ok"}>
          <text fg={props.api.theme.current.primary}>
            {props.status._tag === "ok" && props.status.operation === "edit-local"
              ? "saved."
              : "update proposal staged. approve in /skill-workshop."}
          </text>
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

function ConflictView(props: { api: TuiPluginApi; current?: SkillFile; draft?: string }) {
  return (
    <box flexDirection="column">
      <text fg="red">the skill file changed on disk since you opened it. what would you like to do?</text>
      <text fg={props.api.theme.current.textMuted}>y reload · n keep my draft · esc cancel</text>
    </box>
  )
}

/**
 * Open `$EDITOR` on a tmp file seeded with the current SKILL.md
 * content. The function never throws: the discriminated result is
 * the source of truth. Reused by both Local (edit in place) and Global
 * (stage update) flows.
 */
export async function spawnSkillEditor(input: {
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
