/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { SyntaxStyle, TextAttributes } from "@opentui/core"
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
  | { readonly _tag: "ok"; readonly operation: "edit-local" | "stage-update-global"; readonly nextMtime?: number }
  | { readonly _tag: "no-editor"; readonly message: string }
  | { readonly _tag: "exit"; readonly code: number | null; readonly signal: NodeJS.Signals | null }
  | { readonly _tag: "spawn-error"; readonly message: string }
  | {
      readonly _tag: "conflict"
      readonly current: SkillFile
      readonly draft: string
      readonly strategy: "reload" | "keep-draft" | "initial"
    }
  | { readonly _tag: "validation-error"; readonly message: string }
  | { readonly _tag: "error"; readonly message: string }

export type EditInstalledSkillProps = {
  api: TuiPluginApi
  scope: "global" | "local"
  skill: SkillFile
  status: EditStatus
}

/**
 * `<EditInstalledSkill>` renders the right-pane state for editing an
 * installed skill. The actual `openEditor` + POST `skill/edit` flow
 * lives in the layout (the parent). This component is presentation
 * only — it does not decide whether to `acknowledgeGlobal`, it just
 * shows what is happening.
 */
export function EditInstalledSkill(props: EditInstalledSkillProps) {
  const label = props.scope === "global" ? "Global Skill (stage update)" : "Local Skill (edit in place)"
  return (
    <box data-testid="edit-skill" flexGrow={1} minHeight={0} flexDirection="column">
      <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.text}>
        {`${label}: ${props.skill.name}`}
      </text>
      <text fg={props.api.theme.current.textMuted}>{props.skill.path}</text>
      <EditStatusView api={props.api} status={props.status} />
    </box>
  )
}

function EditStatusView(props: { api: TuiPluginApi; status: EditStatus }) {
  // We must read the signal reactively here, otherwise the consumer
  // would never re-render when the status changes. The type guard
  // alone is not enough — Solid tracks property reads only inside JSX
  // expressions or signal-aware functions.
  const status = (): EditStatus => props.status
  return (
    <Show when={status()._tag !== "idle"}>
      <Switch>
        <Match when={status()._tag === "loading"}>
          <text fg={props.api.theme.current.textMuted}>
            {loadingMessage(
              status()._tag === "loading" ? (status() as { _tag: "loading"; tmpfile?: string }).tmpfile : undefined,
            )}
          </text>
        </Match>
        <Match when={status()._tag === "ok"}>
          <text fg={props.api.theme.current.primary}>
            {(status() as { _tag: "ok"; operation: "edit-local" | "stage-update-global" }).operation === "edit-local"
              ? "saved."
              : "update proposal staged. approve in /skills-navigator."}
          </text>
        </Match>
        <Match when={status()._tag === "no-editor"}>
          <text fg="red">
            {(status() as { _tag: "no-editor"; message: string }).message}
          </text>
        </Match>
        <Match when={status()._tag === "exit"}>
          <text fg="red">
            {exitText(
              status() as { _tag: "exit"; code: number | null; signal: NodeJS.Signals | null },
            )}
          </text>
        </Match>
        <Match when={status()._tag === "spawn-error"}>
          <text fg="red">
            {`unable to start editor: ${(status() as { _tag: "spawn-error"; message: string }).message}`}
          </text>
        </Match>
        <Match when={status()._tag === "conflict"}>
          <ConflictView
            api={props.api}
            current={(status() as { _tag: "conflict"; current: SkillFile; draft: string; strategy: "reload" | "keep-draft" | "initial" }).current}
            draft={(status() as { _tag: "conflict"; draft: string }).draft}
            strategy={(status() as { _tag: "conflict"; strategy: "reload" | "keep-draft" | "initial" }).strategy}
          />
        </Match>
        <Match when={status()._tag === "validation-error"}>
          <text fg="red">
            {(status() as { _tag: "validation-error"; message: string }).message}
          </text>
        </Match>
        <Match when={status()._tag === "error"}>
          <text fg="red">
            {(status() as { _tag: "error"; message: string }).message}
          </text>
        </Match>
      </Switch>
    </Show>
  )
}

function loadingMessage(tmpfile: string | undefined): string {
  if (!tmpfile) return "(preparing editor...)"
  return `(waiting for $EDITOR exit on ${tmpfile}; ctrl+c cancels)`
}

function exitText(status: { _tag: "exit"; code: number | null; signal: NodeJS.Signals | null }): string {
  const tail = status.signal ? ` (signal ${status.signal})` : ""
  return `editor exited ${status.code ?? "?"}${tail}, no changes`
}

const NEUTRAL_SYNTAX = SyntaxStyle.create()

/**
 * Side-by-side conflict view (current · draft). The actual diff lives
 * in the operator's `$EDITOR`; we just show both sides verbatim with
 * a strategy-aware hint.
 */
function ConflictView(props: {
  api: TuiPluginApi
  current?: SkillFile
  draft?: string
  strategy: "reload" | "keep-draft" | "initial"
}) {
  return (
    <box data-testid="conflict-view" flexDirection="column">
      <text attributes={TextAttributes.BOLD} fg="red">
        the skill file changed on disk since you opened it. what would you like to do?
      </text>
      <Show when={props.current}>
        {(current) => (
          <box flexDirection="column">
            <text fg={props.api.theme.current.textMuted}>
              {`current (server @ mtime ${current().mtime}):`}
            </text>
            <code
              syntaxStyle={NEUTRAL_SYNTAX}
              content={current().content}
              filetype="markdown"
            />
          </box>
        )}
      </Show>
      <Show when={props.draft}>
        {(draft) => (
          <box flexDirection="column">
            <text fg={props.api.theme.current.textMuted}>draft (your $EDITOR exit):</text>
            <code syntaxStyle={NEUTRAL_SYNTAX} content={draft()} filetype="markdown" />
          </box>
        )}
      </Show>
      <text fg={props.api.theme.current.textMuted}>
        {strategyHintText(props.strategy)}
      </text>
    </box>
  )
}

function strategyHintText(strategy: "reload" | "keep-draft" | "initial"): string {
  if (strategy === "initial") return "y reload · n keep my draft · esc cancel"
  if (strategy === "reload")
    return "(reload) y to keep the newest from server, n to keep your draft, esc to cancel"
  return "(keep-draft) y to retry with your draft and the newest mtime, esc to cancel"
}

/**
 * Open `$EDITOR` on a tmp file seeded with the current SKILL.md
 * content. The function never throws; the discriminated result is
 * the source of truth. Reused by both Local (edit in place) and Global
 * (stage update) flows.
 *
 * The `filename` is `SKILL.md` so editors like LazyVim show the right
 * extension and filetype detection picks up markdown treesitter.
 */
export async function spawnSkillEditor(input: {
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

/**
 * Back-compat re-export so the legacy `<EditSkill>` import path keeps
 * working for any test that still references it.
 * @deprecated use {@link EditInstalledSkill}.
 */
export const EditSkill = EditInstalledSkill
