/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { For, Show } from "solid-js"
import { clean } from "@positronic/memory-graphify/presentation"
import type { MemoryNode, Subgraph } from "./types"
import { clip, date } from "./presentation"

export function NodeDetail(props: {
  api: TuiPluginApi
  node: MemoryNode
  graph: Subgraph
  section: "content" | "sources" | "technical"
  width: number
}) {
  const relations = () =>
    props.graph.edges.filter((edge) => edge.sourceID === props.node.id || edge.targetID === props.node.id)
  const name = (id: string) =>
    clip(
      props.graph.nodes.find((node) => node.id === id)?.content ?? "Unavailable node",
      Math.max(12, Math.floor((props.width - 12) / 2)),
    )
  return (
    <box flexDirection="column" gap={1}>
      <Show when={props.section === "content"}>
        <text fg={props.api.theme.current.textMuted}>Memory content · reference data</text>
        <box border={["left"]} borderColor={props.api.theme.current.border} paddingLeft={1}>
          <text>{clean(props.node.content)}</text>
        </box>
        <text fg={props.api.theme.current.textMuted}>
          {props.node.kind} · {props.node.contributions?.length ?? 0} authorized sources · updated{" "}
          {date(props.node.updatedAt)}
        </text>
        <text fg={props.api.theme.current.primary}>Relations · {relations().length} on this page</text>
        <For
          each={relations()}
          fallback={<text fg={props.api.theme.current.textMuted}>No relations on this page.</text>}
        >
          {(edge) => (
            <text>
              {name(edge.sourceID)} —{clean(edge.relation)}→ {name(edge.targetID)}
            </text>
          )}
        </For>
        <Show when={props.graph.truncated}>
          <text fg={props.api.theme.current.warning}>
            This page is limited; additional relations may be outside the current view.
          </text>
        </Show>
      </Show>
      <Show when={props.section === "sources"}>
        <text fg={props.api.theme.current.textMuted}>Source excerpts · reference data</text>
        <For
          each={props.node.contributions ?? []}
          fallback={<text>No authorized contributions in this projection.</text>}
        >
          {(contribution, index) => (
            <box
              flexDirection="column"
              gap={1}
              border={["bottom"]}
              borderColor={props.api.theme.current.border}
              paddingBottom={1}
            >
              <text fg={props.api.theme.current.primary}>
                Source {index() + 1}
                {contribution.label ? ` · ${clip(contribution.label, props.width - 16)}` : ""}
              </text>
              <Show
                when={contribution.evidence}
                fallback={<text fg={props.api.theme.current.textMuted}>Provenance unavailable</text>}
              >
                {(evidence) => (
                  <text>
                    {clean(evidence().origin.projectKey ?? "Without project")} · {evidence().origin.kind} ·{" "}
                    {evidence().validity} · {date(evidence().observedAt)}
                  </text>
                )}
              </Show>
              <box border={["left"]} borderColor={props.api.theme.current.border} paddingLeft={1}>
                <text>{clean(contribution.content)}</text>
              </box>
            </box>
          )}
        </For>
      </Show>
      <Show when={props.section === "technical"}>
        <text fg={props.api.theme.current.primary}>Node identity</text>
        <text>ID: {props.node.id}</text>
        <text>Projection revision: {props.node.revision}</text>
        <text>
          Created: {props.node.createdAt} · Updated: {props.node.updatedAt}
        </text>
        <For each={props.node.contributions ?? []}>
          {(contribution, index) => (
            <box
              flexDirection="column"
              gap={1}
              border={["top"]}
              borderColor={props.api.theme.current.border}
              paddingTop={1}
            >
              <text fg={props.api.theme.current.primary}>Contribution {index() + 1}</text>
              <Show when={contribution.evidence} fallback={<text>Provenance unavailable</text>}>
                {(evidence) => (
                  <box flexDirection="column">
                    <text>
                      Origin: {clean(evidence().origin.projectKey ?? "Without project")} · {evidence().origin.kind} ·{" "}
                      {evidence().origin.resolution}
                    </text>
                    <text>Resolved origin and active evidence do not verify factual correctness.</text>
                    <text>Origin ID: {clean(evidence().origin.id)}</text>
                    <text>
                      Session: {clean(evidence().origin.sessionID ?? "unavailable")} · message:{" "}
                      {clean(evidence().origin.messageID ?? "unavailable")}
                    </text>
                    <text>Source revision: {clean(evidence().sourceRevision)}</text>
                    <text>
                      Observed: {evidence().observedAt} · validity: {evidence().validity}
                    </text>
                    <text>
                      Evidence: {clean(evidence().id)} · revision: {clean(evidence().revision)}
                    </text>
                    <text>
                      Extractor: {clean(evidence().extractorVersion)} · fingerprint: {clean(evidence().fingerprint)}
                    </text>
                  </box>
                )}
              </Show>
              <For each={Object.entries(contribution.metadata ?? {})}>
                {([key, value]) => (
                  <text>
                    {clean(key)}: {clean(value)}
                  </text>
                )}
              </For>
            </box>
          )}
        </For>
        <text fg={props.api.theme.current.primary}>Relation identifiers · current page</text>
        <For each={relations()}>
          {(edge) => (
            <text>
              {edge.sourceID} —{clean(edge.relation)}→ {edge.targetID}
            </text>
          )}
        </For>
      </Show>
    </box>
  )
}
