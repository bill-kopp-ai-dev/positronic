/** @jsxImportSource @opentui/solid */
import { useRenderer } from "@opentui/solid"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createEffect, createMemo, For, onCleanup, Show } from "solid-js"
import {
  BoxRenderable,
  CodeRenderable,
  MarkdownRenderable,
  StyledText,
  SyntaxStyle,
  TextTableRenderable,
  type Renderable,
  type TextChunk,
} from "@opentui/core"
import type { Detail } from "./api"
import { memoryDiagnostic, sanitize } from "./presentation"

export function JournalContent(props: { api: TuiPluginApi; content: string; document: boolean }) {
  const renderer = useRenderer()
  const syntax = createMemo(() => {
    const style = SyntaxStyle.fromStyles({
      default: { fg: props.api.theme.current.text },
      "markup.heading": { fg: props.api.theme.current.primary, bold: true },
      "markup.strong": { fg: props.api.theme.current.text, bold: true },
      "markup.italic": { fg: props.api.theme.current.text, italic: true },
      "markup.raw": { fg: props.api.theme.current.accent },
      "markup.link": { fg: props.api.theme.current.primary },
      "markup.quote": { fg: props.api.theme.current.textMuted },
      "punctuation.special": { fg: props.api.theme.current.textMuted },
      conceal: { fg: props.api.theme.current.textMuted },
    }, renderer.nativeScene)
    onCleanup(() => style.destroy())
    return style
  })
  return (
    <box flexDirection="column" marginTop={1} width="100%" maxWidth={props.document ? undefined : 96}>
      <Show
        when={props.document}
        fallback={
          <box
            flexDirection="column"
            width="100%"
            ref={(parent) => {
              // Construct with the full options: setting syntaxStyle after construction
              // triggers a native style refresh that reinstalls executable hyperlinks.
              createEffect(() => {
                const markdown = new MarkdownRenderable(renderer, {
                  syntaxStyle: syntax(),
                  content: sanitize(props.content),
                  conceal: true,
                  width: "100%",
                  inlineHook: (spans) => spans.map((span) => ({ ...span, link: undefined })),
                  renderBlock: (_, context) => {
                    const node = context.defaultRender()
                    if (!node) return node
                    inertMarkdown(node)
                    const wrapper = new BoxRenderable(renderer, {
                      width: "100%",
                      flexDirection: "column",
                      flexShrink: 0,
                    })
                    wrapper.add(node)
                    return wrapper
                  },
                })
                parent.add(markdown)
                onCleanup(() => {
                  parent.remove(markdown)
                  markdown.destroyRecursively()
                })
              })
            }}
          />
        }
      >
        <text fg={props.api.theme.current.textMuted}>Canonical OKF document · read only</text>
        <text>{sanitize(props.content)}</text>
      </Show>
    </box>
  )
}

export function TechnicalPanel(props: { detail: Detail }) {
  return (
    <box flexDirection="column" marginTop={1}>
      <text>Technical · read only</text>
      <text>noteId: {props.detail.summary.noteId}</text>
      <text>conceptId: {sanitize(props.detail.summary.conceptId)}</text>
      <text>revision: {props.detail.summary.documentRevision}</text>
      <text>Operational revision: {props.detail.management?.operationalRevision ?? "unavailable"}</text>
      <text>
        Type: {sanitize(props.detail.summary.type)} · status: {sanitize(props.detail.summary.status)}
      </text>
      <text>
        Generated at: {sanitize(props.detail.summary.generatedAt)} (document generation, not original event date)
      </text>
      <text>
        Sync: {props.detail.syncStatus} · index {props.detail.projectionStatus.index} · memory{" "}
        {props.detail.projectionStatus.memory}
      </text>
      <Show when={props.detail.projectionStatus.memoryDiagnostic}>
        {(diagnostic) => <text>{memoryDiagnostic(diagnostic())}</text>}
      </Show>
    </box>
  )
}

export function JournalHelp() {
  const sections = [
    [
      "Navigation",
      "1 Active · 2 Cold · 3 Protected · 4 Needs review · 5 Archived\nFilters overlap. Search covers authorized notes on the server.\nt Scope: global or registered project key/name\nj/k or ↑↓ Select · Enter Read · Tab/Shift+Tab List/detail\nn Next page · b Previous · Home First (up to 50 loaded; last 32 pages retained)\nEsc Close temporary panel, return to list, then return to origin",
    ],
    [
      "Reading and search",
      "[ Content · ] Activity · i Technical · o Canonical OKF\n↑↓ / PageUp / PageDown Scroll · click a note or tab to read\n/ Search incrementally · Enter/Esc keep the applied query · Ctrl+U Clear\nContent is read only; links are inert. Generated dates are not original event dates.",
    ],
    [
      "Actions",
      "m Choose destination and review effects · c Cool · a Reactivate\nr Flag review · R Resolve/reopen · p Protect · P Unprotect · X Archive · U Restore\nTab/Shift+Tab Focus a form field · ←→ Choose a value\nEvery change requires current rights, revisions and a reason.\nMove requires the exact MOVE <Destination> <noteId>; Needs review uses Pending Review.\nProtection/reviews overlap lifecycle. Restore commits first; reread and confirm later effects separately.\nUse /journal-add in a session to request a new note.",
    ],
    [
      "Health and recovery",
      "s Health · h/H First/next audit page in Activity\nF5 Refresh and reauthorize; uncertain commits use the existing requestId.\nHealth diagnostics are suggestions, not factual validity.\nCommitted with sync pending is a published change; inspect status before another mutation.",
    ],
  ]
  return (
    <box flexDirection="column" maxWidth={96}>
      <text>Journal Navigator · help</text>
      <For each={sections}>
        {(section) => (
          <box flexDirection="column" marginTop={1}>
            <text>{section[0]}</text>
            <text>{section[1]}</text>
          </box>
        )}
      </For>
    </box>
  )
}

// OpenTUI normally emits terminal hyperlinks for Markdown, including table cells.
// Keep the renderer's layout and highlighting while removing those link handles.
function withoutLinks(chunks: TextChunk[]) {
  return chunks.map((chunk) => ({ ...chunk, link: undefined }))
}

function inertMarkdown(node: Renderable) {
  if (node instanceof CodeRenderable) {
    node.onChunks = withoutLinks
    node.streaming = false
    node.drawUnstyledText = true
    node.initialStyledText = new StyledText([{ __isChunk: true, text: node.plainText || node.content }])
  }
  if (node instanceof TextTableRenderable)
    node.content = node.content.map((row) => row.map((cell) => (cell ? withoutLinks(cell) : cell)))
  node.getChildren().forEach(inertMarkdown)
}
