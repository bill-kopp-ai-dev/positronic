/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { SyntaxStyle } from "@opentui/core"
import { For, Match, Switch } from "solid-js"
import { DOCUMENTS, FILENAMES, type DocumentId, type HarnessDocument } from "./api"

const syntax = SyntaxStyle.create()
export function HarnessTabs(props: {
  api: TuiPluginApi
  active: DocumentId
  blocked: boolean
  select: (id: DocumentId) => void
}) {
  return (
    <box flexDirection="row" flexShrink={0} gap={1}>
      <For each={DOCUMENTS}>
        {(id, index) => (
          <box
            onMouseUp={() => {
              if (!props.blocked) props.select(id)
            }}
          >
            <text fg={props.active === id ? props.api.theme.current.primary : props.api.theme.current.textMuted}>
              {`${props.active === id ? "▸" : " "}${index() + 1} ${FILENAMES[id]}`}
            </text>
          </box>
        )}
      </For>
    </box>
  )
}
export function HarnessPreview(props: {
  api: TuiPluginApi
  document?: HarnessDocument
  loading?: boolean
  error?: string
}) {
  return (
    <Switch>
      <Match when={props.loading}>
        <text>Loading document…</text>
      </Match>
      <Match when={props.error}>
        <text fg={props.api.theme.current.error}>{props.error} · R refresh</text>
      </Match>
      <Match when={props.document}>
        {(doc) => (
          <Switch>
            <Match when={!doc().exists}>
              <text>Not configured — file absent. e create</text>
            </Match>
            <Match when={doc().exists && doc().content.length === 0}>
              <text>Empty file — runtime uses “not configured”</text>
            </Match>
            <Match when={doc().content.length > 0}>
              <code conceal={false} syntaxStyle={syntax} filetype="markdown" content={doc().content} />
            </Match>
          </Switch>
        )}
      </Match>
    </Switch>
  )
}
export function RecoveryPreview(props: { base: string; draft: string; current?: HarnessDocument }) {
  return (
    <box flexDirection="column">
      <text>ORIGINAL BASE</text>
      <code conceal={false} syntaxStyle={syntax} filetype="markdown" content={props.base || "(empty)"} />
      <text>RETAINED DRAFT</text>
      <code conceal={false} syntaxStyle={syntax} filetype="markdown" content={props.draft || "(empty)"} />
      <text>CURRENT SERVER VERSION</text>
      <code
        conceal={false}
        syntaxStyle={syntax}
        filetype="markdown"
        content={
          props.current
            ? props.current.exists
              ? props.current.content || "(empty)"
              : "(absent — confirming also recreates the file)"
            : "Unavailable — refresh before recovery"
        }
      />
    </box>
  )
}
