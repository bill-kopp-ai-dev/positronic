/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import {
  BoxRenderable,
  CodeRenderable,
  MarkdownRenderable,
  SyntaxStyle,
  TextAttributes,
  type Renderable,
} from "@opentui/core"
import { useRenderer } from "@opentui/solid"
import { createEffect, createMemo, For, Match, onCleanup, Show, Switch } from "solid-js"
import { DOCUMENTS, FILENAMES, type DocumentId, type HarnessDocument } from "./api"
import { DESCRIPTIONS } from "./presentation"
import type { createHarnessReader } from "./reader"

export function HarnessTabs(props: {
  api: TuiPluginApi
  active: DocumentId
  blocked: boolean
  wide: boolean
  select: (id: DocumentId) => void
}) {
  return (
    <box flexDirection="row" flexShrink={0} gap={1} paddingY={1}>
      <For each={DOCUMENTS}>
        {(id, index) => (
          <box
            flexShrink={0}
            paddingX={1}
            backgroundColor={props.active === id ? props.api.theme.current.backgroundElement : undefined}
            onMouseUp={() => {
              if (!props.blocked) props.select(id)
            }}
          >
            <text
              attributes={props.active === id ? TextAttributes.BOLD : 0}
              fg={props.active === id ? props.api.theme.current.primary : props.api.theme.current.text}
            >
              {`${props.active === id ? "▸" : " "}${index() + 1} ${DESCRIPTIONS[id].label}${props.wide ? ` · ${FILENAMES[id]}` : ""}`}
            </text>
          </box>
        )}
      </For>
    </box>
  )
}

export function HarnessPreview(props: {
  api: TuiPluginApi
  reader: ReturnType<typeof createHarnessReader>
  document?: HarnessDocument
  loading?: boolean
  error?: string
}) {
  const renderer = useRenderer()
  const style = createMemo(() => {
    const result = SyntaxStyle.fromStyles({
      default: { fg: props.api.theme.current.text },
      "markup.heading": { fg: props.api.theme.current.primary, bold: true },
      "markup.strong": { fg: props.api.theme.current.text, bold: true },
      "markup.italic": { fg: props.api.theme.current.text, italic: true },
      "markup.raw": { fg: props.api.theme.current.accent },
      "markup.link": { fg: props.api.theme.current.primary },
      "markup.list": { fg: props.api.theme.current.primary },
      "markup.quote": { fg: props.api.theme.current.textMuted },
      conceal: { fg: props.api.theme.current.textMuted },
    }, renderer.nativeScene)
    onCleanup(() => result.destroy())
    return result
  })
  return (
    <Switch>
      <Match when={props.loading}>
        <text fg={props.api.theme.current.text}>Loading document…</text>
      </Match>
      <Match when={props.error}>
        <text fg={props.api.theme.current.error}>{props.error} · R Refresh</text>
      </Match>
      <Match when={props.document}>
        {(doc) => (
          <Switch>
            <Match when={!doc().exists}>
              <text>Document not created yet. {doc().editable ? "e Create in editor" : "Read only"}</text>
            </Match>
            <Match
              when={
                doc().exists &&
                (doc().content.length === 0 || (!props.reader.source() && doc().content.trim().length === 0))
              }
            >
              <text>Empty document. The agent treats it as not configured.</text>
            </Match>
            <Match when={doc().content.length > 0}>
              <box flexDirection="column" width="100%" maxWidth={props.reader.source() ? undefined : 96}>
                <Show
                  when={props.reader.source()}
                  fallback={
                    <For each={props.reader.blocks().filter((block) => block.reading)}>
                      {(block) => (
                        <box
                          flexDirection="column"
                          width="100%"
                          flexShrink={0}
                          marginBottom={1}
                          backgroundColor={
                            props.reader.selectedMatch() === block.id
                              ? props.api.theme.current.backgroundElement
                              : undefined
                          }
                          ref={(node: BoxRenderable) => onCleanup(props.reader.anchor(block.id, node))}
                        >
                          <Show
                            when={block.heading}
                            fallback={
                              <HarnessMarkdown
                                content={block.reading + (block.references ? `\n\n${block.references}` : "")}
                                syntax={style()}
                              />
                            }
                          >
                            <text fg={props.api.theme.current.primary} attributes={TextAttributes.BOLD}>
                              {block.heading}
                            </text>
                          </Show>
                        </box>
                      )}
                    </For>
                  }
                >
                  <For each={props.reader.lines()}>
                    {(line) => (
                      <box
                        width="100%"
                        flexShrink={0}
                        backgroundColor={
                          line.ids.includes(props.reader.selectedMatch() ?? -1)
                            ? props.api.theme.current.backgroundElement
                            : undefined
                        }
                        ref={(node: BoxRenderable) =>
                          line.ids.forEach((id) => onCleanup(props.reader.anchor(id, node)))
                        }
                      >
                        <text fg={props.api.theme.current.text} wrapMode="word">
                          {line.content || " "}
                        </text>
                      </box>
                    )}
                  </For>
                </Show>
                <Show when={!props.reader.source() && !props.reader.blocks().some((block) => block.reading)}>
                  <text>No visible content in Reading. v Show source and comments.</text>
                </Show>
              </box>
            </Match>
          </Switch>
        )}
      </Match>
    </Switch>
  )
}

// Keep the renderer's immediate inline styling without waiting for an async
// Tree-sitter pass to make the document readable.
function freezeMarkdown(node: Renderable) {
  if (node instanceof CodeRenderable) {
    node.filetype = undefined
    node.drawUnstyledText = true
  }
  node.getChildren().forEach(freezeMarkdown)
}

function HarnessMarkdown(props: { content: string; syntax: SyntaxStyle }) {
  const renderer = useRenderer()
  return (
    <box
      width="100%"
      flexDirection="column"
      ref={(parent) => {
        createEffect(() => {
          const markdown = new MarkdownRenderable(renderer, {
            content: props.content,
            syntaxStyle: props.syntax,
            width: "100%",
            conceal: true,
            streaming: true,
            renderBlock: (_, context) => {
              const node = context.defaultRender()
              if (!node) return node
              freezeMarkdown(node)
              const wrapper = new BoxRenderable(renderer, { width: "100%", flexDirection: "column", flexShrink: 0 })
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
  )
}

export function RecoveryPreview(props: { api: TuiPluginApi; base: string; draft: string; current?: HarnessDocument }) {
  return (
    <box flexDirection="column">
      <text fg={props.api.theme.current.primary}>ORIGINAL BASE</text>
      <text>{props.base || "(empty)"}</text>
      <text fg={props.api.theme.current.warning}>RETAINED DRAFT</text>
      <text>{props.draft || "(empty)"}</text>
      <text fg={props.api.theme.current.primary}>CURRENT SERVER VERSION</text>
      <text>
        {props.current
          ? props.current.exists
            ? props.current.content || "(empty)"
            : "(absent — confirming also recreates the file)"
          : "Unavailable — refresh before recovery"}
      </text>
    </box>
  )
}
