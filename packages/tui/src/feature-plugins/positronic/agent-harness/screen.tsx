/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { TextAttributes, type ScrollBoxRenderable } from "@opentui/core"
import { useRenderer, useTerminalDimensions } from "@opentui/solid"
import { createMemo, For, onCleanup, onMount, Show } from "solid-js"
import { Frame } from "../projects/frame"
import { FILENAMES, type DocumentId } from "./api"
import type { createHarnessController } from "./layout"
import { DESCRIPTIONS, documentUsage } from "./presentation"
import { createHarnessReader } from "./reader"
import { HarnessPreview, HarnessTabs, RecoveryPreview } from "./tabs"

export function HarnessScreen(props: {
  api: TuiPluginApi
  state: ReturnType<typeof createHarnessController>
  select: (id: DocumentId) => void
  reader?: ReturnType<typeof createHarnessReader>
  scrollRef?: (box: ScrollBoxRenderable) => void
}) {
  const state = props.state
  const reader = props.reader ?? createHarnessReader(state)
  const renderer = useRenderer()
  onMount(() => renderer.addPostProcessFn(reader.sync))
  onCleanup(() => renderer.removePostProcessFn(reader.sync))
  const dimensions = useTerminalDimensions()
  const wide = () => dimensions().width >= 118 && dimensions().height >= 24
  const current = createMemo(() => state.entries[state.active()])
  const usage = createMemo(() => (current().document ? documentUsage(current().document!) : undefined))
  const recovery = () => state.mode() === "reconcile"
  const browse = () => state.mode() === "browse"
  const showDocument = () => browse() || state.mode() === "search" || state.busy()
  const editLabel = () =>
    state.draft() ? "e Recover draft" : current().document?.exists === false ? "e Create in editor" : "e Edit in editor"
  const viewHint = () => (reader.source() ? "v Reading" : "v Source")
  const editHint = () => (current().document?.editable ? "e Edit · " : "")
  return (
    <Frame
      api={props.api}
      title="Agent Harness"
      compact
      headerHint={state.busy() ? "Working…" : current().document?.editable ? "Global · Editable" : "Global · Read only"}
      footer={
        <box flexDirection="column" width="100%">
          <box flexDirection="row" justifyContent="space-between" width="100%">
            <text fg={usage()?.warning ? props.api.theme.current.warning : props.api.theme.current.text}>
              {state.busy() ? "Working…" : (usage()?.label ?? "Global document")}
            </text>
            <text fg={props.api.theme.current.text}>
              {showDocument() ? `${reader.source() ? "Source" : "Reading"} ${reader.progress()}%` : ""}
            </text>
          </box>
          <text fg={props.api.theme.current.text} wrapMode="word">
            {browse()
              ? dimensions().width >= 118
                ? `1–3 Tabs · ${editHint()}/ Search · n/N Matches · [ ] Sections · ${viewHint()} · R Refresh · ? Help · Esc`
                : dimensions().width >= 80
                  ? `1–3 Tabs · ${editHint()}/ Search · ${viewHint()} · R Refresh · ? Help · Esc`
                  : `1–3 Tabs · ${editHint()}/ Search · ${viewHint()}\nR Refresh · ? Help · Esc Back`
              : state.mode() === "search"
                ? "Enter/Esc Finish search · Ctrl+U Clear"
                : state.mode() === "help"
                  ? "↑↓/PgUp/PgDn Scroll help · ?/q/Esc Back"
                  : state.busy()
                    ? "Waiting for the editor or server response"
                    : "y Confirm · n/Esc Cancel"}
          </text>
        </box>
      }
    >
      <HarnessTabs
        api={props.api}
        active={state.active()}
        blocked={state.blocked()}
        wide={dimensions().width >= 100}
        select={props.select}
      />
      <box flexDirection="column" flexShrink={0} paddingX={1} paddingBottom={1}>
        <box flexDirection={dimensions().width >= 80 ? "row" : "column"} justifyContent="space-between">
          <text fg={props.api.theme.current.text} attributes={TextAttributes.BOLD}>
            {FILENAMES[state.active()]} · {DESCRIPTIONS[state.active()].label}
          </text>
          <Show when={current().document?.editable}>
            <box
              onMouseUp={() => {
                if (browse()) void state.edit()
              }}
              backgroundColor={props.api.theme.current.backgroundElement}
              paddingX={1}
            >
              <text fg={browse() ? props.api.theme.current.primary : props.api.theme.current.textMuted}>
                {editLabel()}
              </text>
            </box>
          </Show>
        </box>
        <text fg={props.api.theme.current.text}>{DESCRIPTIONS[state.active()].description}</text>
      </box>
      <Show when={state.status()}>
        <box flexShrink={0} paddingX={1} backgroundColor={props.api.theme.current.backgroundPanel}>
          <text fg={state.draft() ? props.api.theme.current.warning : props.api.theme.current.text} wrapMode="word">
            {state.status()}
          </text>
        </box>
      </Show>
      <Show when={state.draft() && !recovery() && state.mode() !== "discard"}>
        <box flexShrink={0} paddingX={1} backgroundColor={props.api.theme.current.backgroundElement}>
          <text fg={props.api.theme.current.warning} wrapMode="word">
            Draft retained · e Recover · R Inspect server · tabs locked
          </text>
        </box>
      </Show>
      <Show when={state.mode() === "search" || reader.text()}>
        <box
          flexDirection="column"
          flexShrink={0}
          paddingX={1}
          backgroundColor={props.api.theme.current.backgroundPanel}
        >
          <Show
            when={state.mode() === "search"}
            fallback={
              <text fg={props.api.theme.current.text}>
                Search: {reader.text()} · {reader.matchLabel()}
              </text>
            }
          >
            <box flexDirection="row">
              <text fg={props.api.theme.current.primary}>/ </text>
              <input
                focused
                minWidth={0}
                flexGrow={1}
                value={reader.text()}
                onInput={reader.query}
                placeholder="Search this document…"
                cursorColor={props.api.theme.current.primary}
                focusedBackgroundColor={props.api.theme.current.backgroundPanel}
              />
            </box>
            <text
              fg={
                reader.matches().length || !reader.text()
                  ? props.api.theme.current.text
                  : props.api.theme.current.warning
              }
            >
              {reader.matchLabel()}
            </text>
          </Show>
        </box>
      </Show>
      <box flexDirection="row" flexGrow={1} minHeight={0}>
        <Show when={wide() && showDocument() && reader.sections().length && !current().loading && !current().error}>
          <box
            width={28}
            flexShrink={0}
            flexDirection="column"
            paddingX={1}
            paddingTop={1}
            marginRight={2}
            backgroundColor={props.api.theme.current.backgroundPanel}
          >
            <text fg={props.api.theme.current.primary} attributes={TextAttributes.BOLD}>
              SECTIONS · [ / ]
            </text>
            <scrollbox flexGrow={1} minHeight={0} scrollX={false}>
              <For each={reader.sections()}>
                {(section) => (
                  <box
                    flexShrink={0}
                    marginTop={1}
                    paddingLeft={Math.min(2, Math.max(0, section.depth - 2))}
                    onMouseUp={() => {
                      if (browse()) reader.jump(section.id)
                    }}
                  >
                    <text
                      wrapMode="word"
                      fg={
                        reader.section() === section.id ? props.api.theme.current.primary : props.api.theme.current.text
                      }
                    >
                      {reader.section() === section.id ? "▸ " : "  "}
                      {section.heading}
                    </text>
                  </box>
                )}
              </For>
            </scrollbox>
          </box>
        </Show>
        <scrollbox
          ref={(box) => {
            reader.attach(box)
            props.scrollRef?.(box)
          }}
          flexGrow={1}
          minWidth={0}
          minHeight={0}
          scrollX={false}
          focused={browse() || recovery() || state.mode() === "help"}
          contentOptions={{ padding: 1, alignItems: "center" }}
          backgroundColor={props.api.theme.current.backgroundPanel}
        >
          <Show when={showDocument()}>
            <HarnessPreview
              api={props.api}
              reader={reader}
              document={current().document}
              loading={current().loading}
              error={current().error}
            />
          </Show>
          <Show when={state.mode() === "help"}>
            <HarnessHelp
              api={props.api}
              path={current().document?.path}
              writeLimit={current().document?.writeLimit}
              runtimeLimit={current().document?.runtimeLimit}
            />
          </Show>
          <Show when={state.mode() === "create"}>
            <box flexDirection="column" width="100%" maxWidth={96}>
              <text fg={props.api.theme.current.primary} attributes={TextAttributes.BOLD}>
                Create {FILENAMES[state.active()]}?
              </text>
              <text>
                This document does not exist yet. Confirm to open it in the editor. An empty result creates no file.
              </text>
              <text fg={props.api.theme.current.text}>y Create in editor · n/Esc Cancel</text>
            </box>
          </Show>
          <Show when={state.mode() === "discard"}>
            <box flexDirection="column" width="100%" maxWidth={96}>
              <text fg={props.api.theme.current.warning} attributes={TextAttributes.BOLD}>
                Discard draft and leave?
              </text>
              <text>
                Some changes have not been published. Confirm to discard them, or cancel to continue recovery.
              </text>
              <text>y Discard and leave · n/Esc Keep draft</text>
            </box>
          </Show>
          <Show when={recovery() && state.draft()}>
            <box flexDirection="column" width="100%" maxWidth={96}>
              <text fg={props.api.theme.current.warning} attributes={TextAttributes.BOLD}>
                Review conflict before recovery
              </text>
              <text marginBottom={1}>
                Compare the versions below. y accepts the current version as the new base and opens the draft in the
                editor for manual reconciliation. n/Esc keeps the draft.
              </text>
              <RecoveryPreview
                api={props.api}
                base={state.draft()!.base.content}
                draft={state.draft()!.value}
                current={state.pending()}
              />
            </box>
          </Show>
        </scrollbox>
      </box>
    </Frame>
  )
}

function HarnessHelp(props: { api: TuiPluginApi; path?: string; writeLimit?: number; runtimeLimit?: number }) {
  const sections = [
    [
      "Reading and navigation",
      "1/2/3 or click: Rules, Identity and Operator.\nv toggles Reading and Source. Reading hides HTML comments and reflows paragraphs; Source shows the full Markdown.\n[ and ] move between sections; on wide terminals, click the outline.\n↑↓/PageUp/PageDown/Home/End or the mouse wheel scroll. Positions are remembered per tab and view.",
    ],
    [
      "Search",
      "/ opens a literal, case-insensitive search in the current view. Hidden comments are only searchable in Source.\nEnter/Esc finishes input; n/N navigates matching blocks and highlights the current block. Ctrl+U clears the query while typing.",
    ],
    [
      "Editing and saving",
      "e or click Edit to open the editor configured in VISUAL/EDITOR (for example, Neovim/LazyVim), always with the full document.\nIn Neovim: :wq saves and returns; :cq cancels. :q! without a prior :w makes no changes. After :w, :q! can publish the saved draft.\nPublished changes apply on the next turn. Editing is unavailable on read-only connections.",
    ],
    [
      "Conflicts and drafts",
      "A conflict retains the draft in memory. e fetches the current version and opens the base/draft/server review. Confirm before reconciling manually in the editor.\nR refreshes the document without changing the draft base. Leaving with a draft requires confirmation to discard it. Exiting the process loses drafts held in memory.",
    ],
    [
      "Limits and details",
      `Write limit: ${props.writeLimit ?? "unavailable"} UTF-16 units; context limit: ${props.runtimeLimit ?? "unavailable"} after trim. Emojis can occupy two units. Usage reflects the full persisted content.\nThe context limit signals truncation; it does not guarantee full injection. The runtime marker adds its own overhead.\nServer path: ${props.path ?? "unavailable"}\nR refreshes the document; q/Esc returns to the previous screen. ?/q/Esc closes this help.`,
    ],
  ]
  return (
    <box flexDirection="column" width="100%" maxWidth={96}>
      <text fg={props.api.theme.current.primary} attributes={TextAttributes.BOLD}>
        Help · Agent Harness
      </text>
      <For each={sections}>
        {(section) => (
          <box flexDirection="column" marginTop={1} flexShrink={0}>
            <text fg={props.api.theme.current.primary} attributes={TextAttributes.BOLD}>
              {section[0]}
            </text>
            <text fg={props.api.theme.current.text} wrapMode="word">
              {section[1]}
            </text>
          </box>
        )}
      </For>
    </box>
  )
}
