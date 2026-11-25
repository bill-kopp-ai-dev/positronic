/** @jsxImportSource @opentui/solid */
import { Show } from "solid-js"
import type { RGBA, SyntaxStyle } from "@opentui/core"

// OpenTUI 0.4.5 rebuilds a styled buffer and re-highlights incomplete markdown
// on every content change. Plain text while the part is still growing avoids
// that path. Markdown or code runs once, with streaming off, after the part closes.
export function assistantPartStillStreaming(
  message: { time: { completed?: number } },
  last: boolean,
  status?: { type?: string },
) {
  return message.time.completed === undefined && last && status?.type !== "idle"
}

export function StreamingAnswer(props: {
  content: string
  streaming: boolean
  fg: RGBA
  bg: RGBA
  conceal: boolean
  syntaxStyle: SyntaxStyle
}) {
  return (
    <Show
      when={props.streaming}
      fallback={
        <markdown
          syntaxStyle={props.syntaxStyle}
          streaming={false}
          internalBlockMode="top-level"
          content={props.content}
          tableOptions={{ style: "grid" }}
          conceal={props.conceal}
          fg={props.fg}
          bg={props.bg}
        />
      }
    >
      <text fg={props.fg} wrapMode="word">
        {props.content}
      </text>
    </Show>
  )
}

export function StreamingReasoningBody(props: {
  content: string
  streaming: boolean
  fg: RGBA
  conceal: boolean
  syntaxStyle: SyntaxStyle
}) {
  return (
    <Show
      when={props.streaming}
      fallback={
        <code
          filetype="markdown"
          drawUnstyledText={false}
          streaming={false}
          syntaxStyle={props.syntaxStyle}
          content={props.content}
          conceal={props.conceal}
          fg={props.fg}
        />
      }
    >
      <text fg={props.fg} wrapMode="word">
        {props.content}
      </text>
    </Show>
  )
}
