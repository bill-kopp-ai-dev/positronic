/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import type { InputRenderable, ScrollBoxRenderable } from "@opentui/core"
import { createSignal, For, Show } from "solid-js"
import type { Note } from "@positronic/journal/note"
import { useBindings } from "../../../keymap"
import type { Detail } from "./api"
import { allowed, typedConfirmation, type Confirmation, type createJournalActions } from "./actions"
import type { createJournalInspection } from "./inspection"
import { bytes, describeError, sanitize } from "./presentation"

export function ConfirmationPanel(props: {
  api: TuiPluginApi
  value: Confirmation
  detail: () => Detail | undefined
  actions: ReturnType<typeof createJournalActions>
  refresh: () => void
}) {
  const [reason, setReason] = createSignal("")
  const [typed, setTyped] = createSignal("")
  const [stage, setStage] = createSignal<"reason" | "identity">("reason")
  const [choice, setChoice] = createSignal(0)
  const [option, setOption] = createSignal(0)
  const [error, setError] = createSignal("")
  const kinds: Note.FlagReview["kind"][] = [
    "stale",
    "contradiction",
    "duplicate",
    "unsupported",
    "low-confidence",
    "superseded",
    "incomplete",
  ]
  const statuses: Note.ResolveReview["status"][] = ["resolved", "acknowledged", "pending"]
  const confidences = [0.5, 0.25, 0.75, 1]
  const reviews = () => props.detail()?.management?.reviews ?? []
  const review = () => reviews()[choice() % Math.max(1, reviews().length)]
  const phrase = () => typedConfirmation(props.value)
  let input: InputRenderable | undefined
  useBindings(() => ({
    priority: 2,
    commands: [
      { name: "journal-confirm.cancel", title: "Cancel", run: () => props.actions.cancel() },
      { name: "journal-confirm.refresh", title: "Refresh", run: props.refresh },
      { name: "journal-confirm.choice", title: "Next choice", run: () => setChoice((value) => value + 1) },
      { name: "journal-confirm.option", title: "Next status/confidence", run: () => setOption((value) => value + 1) },
      {
        name: "journal-confirm.submit",
        title: "Confirm",
        run: () => {
          if (!reason().trim()) {
            setError("A reason is required.")
            return
          }
          if (phrase() && stage() === "reason") {
            setStage("identity")
            input?.clear()
            return
          }
          if (phrase() && typed() !== phrase()) {
            setError("Type the exact action and noteId shown above.")
            return
          }
          setError("")
          void props.actions.confirm(
            reason(),
            typed(),
            kinds[choice() % kinds.length],
            review()?.id,
            statuses[option() % statuses.length],
            confidences[option() % confidences.length],
          )
        },
      },
    ],
    bindings: props.api.ui.dialog.open
      ? []
      : [
          { key: "escape", cmd: "journal-confirm.cancel" },
          { key: "return", cmd: "journal-confirm.submit" },
          { key: "tab", cmd: "journal-confirm.choice" },
          { key: "shift+tab", cmd: "journal-confirm.option" },
          { key: "f5", cmd: "journal-confirm.refresh" },
        ],
  }))
  return (
    <box flexDirection="column" flexGrow={1} minHeight={0}>
      <scrollbox flexGrow={1} minHeight={0} scrollX={false}>
        <text fg={props.api.theme.current.warning}>Confirm {props.value.action} · content remains read only</text>
        <text>Target: {sanitize(props.value.target)}</text>
        <text>noteId: {props.value.noteId}</text>
        <text>revision: {props.value.revision}</text>
        <Show when={props.value.action === "flag"}>
          <text>Kind: {kinds[choice() % kinds.length]} · Tab change</text>
          <text>Confidence: {Math.round(confidences[option() % confidences.length] * 100)}% · Shift+Tab change</text>
          <text>Confidence expresses the review suggestion, not factual certainty.</text>
        </Show>
        <Show when={props.value.action === "resolve"}>
          <text>Review: {sanitize(review()?.kind ?? "unavailable")} · Tab select</text>
          <text>{review()?.id}</text>
          <text>Status: {statuses[option() % statuses.length]} · Shift+Tab change</text>
        </Show>
        <Show when={phrase()}>
          <text>Type: {phrase()}</text>
        </Show>
        <text>Esc cancels · F5 inspects current state · Enter confirms</text>
      </scrollbox>
      <Show when={error()}>
        <text fg={props.api.theme.current.error}>{error()}</text>
      </Show>
      <text>{stage() === "reason" ? "Reason (required):" : "Typed confirmation:"}</text>
      <input
        ref={(value) => {
          input = value
          value.focus()
        }}
        value={stage() === "reason" ? reason() : typed()}
        onInput={(value) => (stage() === "reason" ? setReason(value.slice(0, 1024)) : setTyped(value.slice(0, 255)))}
        focusedTextColor={props.api.theme.current.text}
        cursorColor={props.api.theme.current.primary}
      />
    </box>
  )
}

export function LifecyclePanel(props: { detail: Detail; inspection: ReturnType<typeof createJournalInspection> }) {
  const management = () => props.detail.management
  return (
    <box flexDirection="column">
      <text>Operational priority: {management()?.importance ?? "unavailable"} / 100 (not a truth score)</text>
      <text>Last factual confirmation: {sanitize(management()?.lastConfirmedAt ?? "not recorded")}</text>
      <text>Last evidence reinforcement: {sanitize(management()?.lastReinforcedAt ?? "not recorded")}</text>
      <text>
        Last significant use: {sanitize(management()?.lastUsedAt ?? "not recorded")} · uses{" "}
        {management()?.useCount ?? "unknown"}
      </text>
      <text>
        Reinforcements: {management()?.reinforcementCount ?? "unknown"} · policy{" "}
        {sanitize(management()?.policyVersion ?? "unavailable")}
      </text>
      <text>Aging: {management()?.agingReasons.map(sanitize).join(", ") || "no diagnostic candidate"}</text>
      <text>
        Allowed:{" "}
        {(["cool", "activate", "flag", "resolve", "protect", "unprotect", "archive", "restore"] as const)
          .filter((action) => allowed(props.detail, action))
          .join(", ") || "read only"}
      </text>
      <Show when={props.detail.summary.protected}>
        <text>Protected: lifecycle changes and archive blocked; authorized review remains available.</text>
      </Show>
      <Show when={!management()}>
        <text>Maintenance metadata unavailable on this server. Actions disabled.</text>
      </Show>
      <text marginTop={1}>Reviews · confidence is the flag author's estimate</text>
      <For each={management()?.reviews ?? []}>
        {(review) => (
          <box flexDirection="column" marginBottom={1}>
            <text>
              {sanitize(review.kind)} · {review.status} · confidence {Math.round(review.confidence * 100)}%
            </text>
            <text>{sanitize(review.reason)}</text>
            <text>
              {sanitize(review.source)} · rule {sanitize(review.ruleVersion)} · {sanitize(review.flaggedAt)}
            </text>
            <text>{review.id}</text>
            <Show when={review.relatedActions.length}>
              <text>Suggestions (permission filtered): {review.relatedActions.map(sanitize).join(", ")}</text>
            </Show>
          </box>
        )}
      </For>
      <text>Journal audit · own history, independent of Heartbeat</text>
      <Show when={props.inspection.historyLoading()}>
        <text>Loading audit...</text>
      </Show>
      <Show when={props.inspection.historyError()}>
        <text>{describeError(props.inspection.historyError())}</text>
      </Show>
      <Show when={props.inspection.history()}>
        {(history) => (
          <>
            <text>
              {history().total} audit records · this page {history().items.length} · h first / H next
            </text>
            <For each={history().items}>
              {(event) => (
                <box flexDirection="column" marginTop={1}>
                  <text>
                    {sanitize(event.at)} · {sanitize(event.kind)} · {sanitize(event.actor)}
                  </text>
                  <text>
                    {sanitize(event.before ?? "—")} → {sanitize(event.after)} · {event.aggregatedCount} event(s)
                  </text>
                  <text>{sanitize(event.reason ?? "No reason recorded")}</text>
                  <Show when={event.revisionBefore}>
                    <text>before: {event.revisionBefore}</text>
                  </Show>
                  <Show when={event.revisionAfter}>
                    <text>after: {event.revisionAfter}</text>
                  </Show>
                </box>
              )}
            </For>
            <Show when={!history().items.length}>
              <text>No journal maintenance recorded.</text>
            </Show>
          </>
        )}
      </Show>
    </box>
  )
}

export function HealthPanel(props: {
  api: TuiPluginApi
  inspection: ReturnType<typeof createJournalInspection>
  scrollRef: (value: ScrollBoxRenderable) => void
}) {
  const [page, setPage] = createSignal(0)
  const candidates = () => props.inspection.aging()?.items ?? []
  useBindings(() => ({
    priority: 2,
    commands: [
      {
        name: "journal-health.next",
        title: "Next candidates",
        run: () => setPage((value) => Math.min(Math.max(0, Math.ceil(candidates().length / 20) - 1), value + 1)),
      },
      { name: "journal-health.first", title: "First candidates", run: () => setPage(0) },
    ],
    bindings: props.api.ui.dialog.open ? [] : [
      { key: "n", cmd: "journal-health.next" },
      { key: "home", cmd: "journal-health.first" },
    ],
  }))
  return (
    <scrollbox ref={props.scrollRef} flexGrow={1} minHeight={0} scrollX={false}>
      <text>Journal health · s / Esc return · F5 refresh · n next candidates</text>
      <Show when={props.inspection.loading()}>
        <text>Loading authorized statistics...</text>
      </Show>
      <Show when={props.inspection.error()}>
        <text>Storage statistics unavailable. {describeError(props.inspection.error())}</text>
      </Show>
      <Show when={props.inspection.stats()}>
        {(stats) => (
          <box flexDirection="column">
            <text>Cache up to 30s · F5 reauthorizes</text>
            <text>
              Sample: {stats().sampledAt} · counts {stats().countsCoverage}
            </text>
            <text>
              Active {stats().active} · Cold {stats().cold} · Archived {stats().archived}
            </text>
            <text>
              Protected {stats().protected} · Pending review {stats().pendingReview} (may overlap)
            </text>
            <text>
              Target: {bytes(stats().bytes)} / {bytes(stats().limitBytes)} · available {bytes(stats().availableBytes)}
            </text>
            <text>Index coverage: {Math.round(stats().indexCoverage * 100)}%</text>
            <text>
              Graph: {stats().graphSync.pending} pending · {stats().graphSync.synced} synced ·{" "}
              {stats().graphSync.unavailable} unavailable · coverage {stats().graphSync.coverage}
            </text>
            <text>
              Pressure: {stats().disk.pressure} · disk coverage {stats().disk.coverage}
            </text>
            <text>
              Journal total: {bytes(stats().disk.journalBytes)} / {bytes(stats().disk.policy.totalBytes)} · reserved{" "}
              {bytes(stats().disk.reservedBytes)}
            </text>
            <text>Observed Memory/shared storage: {bytes(stats().disk.observedBytes)} · Memory quota not enforced</text>
            <For each={stats().disk.categories}>
              {(category) => (
                <text>
                  {sanitize(category.category)}: {bytes(category.apparentBytes)} · {category.enforcement}
                </text>
              )}
            </For>
            <Show when={["critical", "hard"].includes(stats().disk.pressure)}>
              <text>limite/espaco exigem revisao de retencao ou capacidade</text>
              <text>
                Review a dry-run or use /memory-care in the session. Archive and VACUUM offer no guaranteed capacity
                gain.
              </text>
            </Show>
            <text>Retention: {stats().disk.retention}. This view performs no cleanup.</text>
          </box>
        )}
      </Show>
      <Show when={props.inspection.agingError()}>
        <text>Aging unavailable. {describeError(props.inspection.agingError())}</text>
      </Show>
      <Show when={props.inspection.aging()}>
        {(aging) => (
          <box flexDirection="column" marginTop={1}>
            <text>
              Aging diagnostics · {sanitize(aging().policyVersion)} · {candidates().length} candidates ·{" "}
              {aging().protectedSpared.length} protected spared
            </text>
            <text>Read only · candidates page {page() + 1} · absence here does not establish factual validity</text>
            <For each={candidates().slice(page() * 20, page() * 20 + 20)}>
              {(item) => (
                <text>
                  {item.noteId} · {item.reason} · revision {item.documentRevision}
                </text>
              )}
            </For>
          </box>
        )}
      </Show>
    </scrollbox>
  )
}
