/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import type { ScrollBoxRenderable } from "@opentui/core"
import { createSignal, For, Show } from "solid-js"
import type { Note } from "@positronic/journal/note"
import { useTerminalDimensions } from "@opentui/solid"
import { JournalForm, cycle } from "./form"
import { useBindings } from "../../../keymap"
import type { Detail } from "./api"
import { allowed, typedConfirmation, type Confirmation, type createJournalActions } from "./actions"
import type { createJournalInspection } from "./inspection"
import { bytes, describeError, sanitize, usageBar } from "./presentation"

export function ConfirmationPanel(props: {
  api: TuiPluginApi
  value: Confirmation
  detail: () => Detail | undefined
  actions: ReturnType<typeof createJournalActions>
  refresh: () => void
}) {
  let scroll: ScrollBoxRenderable | undefined
  const dimensions = useTerminalDimensions()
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
  useBindings(() => ({
    priority: 2,
    commands: [
      { name: "journal-confirm.cancel", title: "Cancel", run: () => props.actions.cancel() },
      {
        name: "journal-confirm.down",
        title: "Scroll review",
        run: () => scroll?.scrollBy(Math.max(1, dimensions().height - 12)),
      },
      {
        name: "journal-confirm.up",
        title: "Scroll review",
        run: () => scroll?.scrollBy(-Math.max(1, dimensions().height - 12)),
      },
      { name: "journal-confirm.refresh", title: "Refresh", run: props.refresh },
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
          { key: "pagedown", cmd: "journal-confirm.down" },
          { key: "pageup", cmd: "journal-confirm.up" },
          { key: "f5", cmd: "journal-confirm.refresh" },
        ],
  }))
  return (
    <box flexDirection="column" flexGrow={1} minHeight={0} width="100%" maxWidth={100} alignSelf="center">
      <scrollbox
        ref={(value) => {
          scroll = value
        }}
        flexGrow={1}
        minHeight={0}
        scrollX={false}
      >
        <text fg={props.api.theme.current.warning}>Confirm {props.value.action} · content remains read only</text>
        <text>
          {phrase()
            ? stage() === "reason"
              ? "1 Review and reason → 2 Confirm identity"
              : "2 Confirm identity"
            : "Review and reason"}
        </text>
        <text>Note: {sanitize(props.detail()?.summary.title ?? props.value.noteId)}</text>
        <text>Scope: {sanitize(props.value.target)}</text>
        <text>noteId: {props.value.noteId}</text>
        <text>revision: {props.value.revision}</text>
        <Show when={props.value.action === "flag"}>
          <text>Kind: {kinds[choice() % kinds.length]}</text>
          <text>Confidence: {Math.round(confidences[option() % confidences.length] * 100)}%</text>
          <text>Confidence expresses the review suggestion, not factual certainty.</text>
        </Show>
        <Show when={props.value.action === "resolve"}>
          <text>Review: {sanitize(review()?.kind ?? "unavailable")}</text>
          <text>{review()?.id}</text>
          <text>Status: {statuses[option() % statuses.length]}</text>
        </Show>
        <Show when={phrase()}>
          <text>Type: {phrase()}</text>
        </Show>
        <text>Esc cancels · F5 inspects current state · Enter confirms</text>
      </scrollbox>
      <Show when={error()}>
        <text fg={props.api.theme.current.error}>{error()}</text>
      </Show>
      <JournalForm
        api={props.api}
        identity={stage() === "identity"}
        value={stage() === "reason" ? reason() : typed()}
        onInput={(value) => (stage() === "reason" ? setReason(value.slice(0, 1024)) : setTyped(value.slice(0, 512)))}
        fields={
          props.value.action === "flag"
            ? [
                {
                  label: "Kind",
                  value: kinds[choice() % kinds.length],
                  change: (amount) => setChoice((value) => cycle(value, amount, kinds.length)),
                },
                {
                  label: "Confidence",
                  value: `${Math.round(confidences[option() % confidences.length] * 100)}%`,
                  change: (amount) => setOption((value) => cycle(value, amount, confidences.length)),
                },
              ]
            : props.value.action === "resolve"
              ? [
                  {
                    label: "Review",
                    value: `${sanitize(review()?.kind ?? "unavailable")} · ${sanitize(review()?.reason ?? "")}`,
                    change: (amount) => setChoice((value) => cycle(value, amount, Math.max(1, reviews().length))),
                  },
                  {
                    label: "Status",
                    value: statuses[option() % statuses.length],
                    change: (amount) => setOption((value) => cycle(value, amount, statuses.length)),
                  },
                ]
              : []
        }
      />
    </box>
  )
}

export function LifecyclePanel(props: { detail: Detail; inspection: ReturnType<typeof createJournalInspection> }) {
  const management = () => props.detail.management
  return (
    <box flexDirection="column">
      <text marginTop={1}>Lifecycle and protection</text>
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
              {review.status} · {sanitize(review.reason)}
            </text>
            <text>
              {sanitize(review.kind)} · confidence {Math.round(review.confidence * 100)}%
            </text>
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
      <text marginTop={1}>Journal audit · own history, independent of Heartbeat</text>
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
  titleFor: (noteId: string) => string | undefined
}) {
  const dimensions = useTerminalDimensions()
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
    bindings: props.api.ui.dialog.open
      ? []
      : [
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
            <box flexDirection={dimensions().width >= 120 ? "row" : "column"} gap={2}>
              <box
                flexDirection="column"
                flexGrow={dimensions().width >= 120 ? 1 : 0}
                flexBasis={dimensions().width >= 120 ? 0 : undefined}
                flexShrink={0}
                minWidth={0}
              >
                <text fg={props.api.theme.current.primary}>Notes</text>
                <text>
                  Active {stats().active} · Cold {stats().cold} · Archived {stats().archived}
                </text>
                <text>
                  Protected {stats().protected} · Pending review {stats().pendingReview} (may overlap)
                </text>
                <text marginTop={1} fg={props.api.theme.current.primary}>
                  Synchronization
                </text>
                <text>
                  Graph: {stats().graphSync.pending} pending · {stats().graphSync.synced} synced ·{" "}
                  {stats().graphSync.unavailable} unavailable
                </text>
                <Show when={stats().graphSync.diagnostics}>
                  {(diagnostics) => (
                    <box flexDirection="column">
                      <text>Retrying {diagnostics().retrying ?? 0} · Failed {diagnostics().failed ?? 0} · No intent {diagnostics()["not-enqueued"] ?? 0}</text>
                      <text>Ineligible {diagnostics().ineligible ?? 0} · Memory unavailable {diagnostics().unavailable ?? 0} · Stale {diagnostics().stale ?? 0}</text>
                      <Show when={(diagnostics().failed ?? 0) + (diagnostics()["not-enqueued"] ?? 0) > 0}>
                        <text>Operator review required; these notes have no automatic retry.</text>
                      </Show>
                    </box>
                  )}
                </Show>
                <text>
                  Graph coverage: {stats().graphSync.coverage} · Index coverage:{" "}
                  {Math.round(stats().indexCoverage * 100)}%
                </text>
              </box>
              <box
                flexDirection="column"
                flexGrow={dimensions().width >= 120 ? 1 : 0}
                flexBasis={dimensions().width >= 120 ? 0 : undefined}
                flexShrink={0}
                minWidth={0}
              >
                <text fg={props.api.theme.current.primary}>Storage</text>
                <text>
                  Scope: {bytes(stats().bytes)} / {bytes(stats().limitBytes)}
                </text>
                <text>{usageBar(stats().bytes, stats().limitBytes)}</text>
                <text>
                  Available {bytes(stats().availableBytes)} · Pressure: {stats().disk.pressure}
                </text>
                <text>
                  Journal total: {bytes(stats().disk.journalBytes)} / {bytes(stats().disk.policy.totalBytes)}
                </text>
                <text>{usageBar(stats().disk.journalBytes, stats().disk.policy.totalBytes)}</text>
                <text>
                  Observed Memory/shared storage: {bytes(stats().disk.observedBytes)} · Memory quota not enforced
                </text>
              </box>
            </box>
            <Show when={["critical", "hard"].includes(stats().disk.pressure)}>
              <text marginTop={1} fg={props.api.theme.current.warning}>
                Capacity requires operator review. Review a dry-run or use /memory-care in a session. Archive and VACUUM
                offer no guaranteed capacity gain.
              </text>
            </Show>
            <box flexDirection="column" marginTop={1}>
              <text fg={props.api.theme.current.textMuted}>Sample, coverage and policy</text>
              <text>
                Sample: {stats().sampledAt} · counts {stats().countsCoverage} · Cache up to 30s · F5 reauthorizes
              </text>
              <text>
                Disk coverage {stats().disk.coverage} · reserved {bytes(stats().disk.reservedBytes)}
              </text>
              <For each={stats().disk.categories}>
                {(category) => (
                  <text>
                    {sanitize(category.category)}: {bytes(category.apparentBytes)} · {category.enforcement}
                  </text>
                )}
              </For>
              <text>Retention: {stats().disk.retention}. This view performs no cleanup.</text>
            </box>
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
              Review candidates · aging suggestions · {sanitize(aging().policyVersion)} · {candidates().length}{" "}
              candidates · {aging().protectedSpared.length} protected spared
            </text>
            <text>Read only · candidates page {page() + 1} · absence here does not establish factual validity</text>
            <Show when={!candidates().length}>
              <text>No review candidates in the authorized diagnostic response.</text>
            </Show>
            <For each={candidates().slice(page() * 20, page() * 20 + 20)}>
              {(item) => (
                <text>
                  {sanitize(props.titleFor(item.noteId) ?? item.noteId)} · {item.reason}
                </text>
              )}
            </For>
          </box>
        )}
      </Show>
    </scrollbox>
  )
}
