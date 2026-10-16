/** @jsxImportSource @opentui/solid */
import type { ScrollBoxRenderable } from "@opentui/core"
import { useTerminalDimensions } from "@opentui/solid"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { planTransition, grantsFor, type Destination } from "@positronic/journal/transitions"
import type { Note } from "@positronic/journal/note"
import { createSignal, For, Show, createEffect } from "solid-js"
import { useBindings } from "../../../keymap"
import type { Detail } from "./api"
import type { MoveConfirmation, createJournalActions } from "./actions"
import { sanitize, noteState } from "./presentation"
import { JournalForm, cycle } from "./form"

const DESTINATIONS: readonly Destination[] = ["Active", "Cold", "Protected", "Pending Review", "Archived"]
const KINDS: readonly Note.FlagReview["kind"][] = [
  "incomplete",
  "stale",
  "contradiction",
  "duplicate",
  "unsupported",
  "low-confidence",
  "superseded",
]

export function MovePicker(props: {
  api: TuiPluginApi
  detail: Detail
  target: string
  cancel: () => void
  refresh: () => void
  choose: (value: Destination) => void
}) {
  let scroll: ScrollBoxRenderable | undefined
  const dimensions = useTerminalDimensions()
  const initial = () =>
    props.detail.summary.archived
      ? 4
      : props.detail.summary.protected
        ? 2
        : props.detail.summary.lifecycle === "cold"
          ? 1
          : 0
  const [selected, setSelected] = createSignal(initial())
  const run = (amount: number) => {
    const next = Math.max(0, Math.min(DESTINATIONS.length - 1, selected() + amount))
    setSelected(next)
    scroll?.scrollChildIntoView(`journal-destination-${next}`)
  }
  useBindings(() => ({
    priority: 3,
    commands: [
      { name: "journal-move-picker.next", title: "Next destination", run: () => run(1) },
      { name: "journal-move-picker.previous", title: "Previous destination", run: () => run(-1) },
      {
        name: "journal-move-picker.choose",
        title: "Review destination",
        run: () => props.choose(DESTINATIONS[selected()]),
      },
      { name: "journal-move-picker.cancel", title: "Cancel move", run: props.cancel },
      {
        name: "journal-move-picker.down",
        title: "Scroll destinations",
        run: () => scroll?.scrollBy(Math.max(1, dimensions().height - 10)),
      },
      {
        name: "journal-move-picker.up",
        title: "Scroll destinations",
        run: () => scroll?.scrollBy(-Math.max(1, dimensions().height - 10)),
      },
      { name: "journal-move-picker.refresh", title: "Refresh journal", run: props.refresh },
    ],
    bindings: props.api.ui.dialog.open
      ? []
      : [
          { key: "j", cmd: "journal-move-picker.next" },
          { key: "down", cmd: "journal-move-picker.next" },
          { key: "k", cmd: "journal-move-picker.previous" },
          { key: "up", cmd: "journal-move-picker.previous" },
          { key: "return", cmd: "journal-move-picker.choose" },
          { key: "escape", cmd: "journal-move-picker.cancel" },
          { key: "f5", cmd: "journal-move-picker.refresh" },
          { key: "pagedown", cmd: "journal-move-picker.down" },
          { key: "pageup", cmd: "journal-move-picker.up" },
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
        <text fg={props.api.theme.current.primary}>Move note · choose a destination</text>
        <text>{sanitize(props.detail.summary.title)}</text>
        <text fg={props.api.theme.current.textMuted}>
          Scope: {sanitize(props.target)} · {noteState(props.detail.summary)}
        </text>
        <For each={DESTINATIONS}>
          {(destination, index) => (
            <box
              flexDirection="column"
              marginTop={1}
              backgroundColor={selected() === index() ? props.api.theme.current.backgroundElement : undefined}
              id={`journal-destination-${index()}`}
              onMouseDown={() => {
                setSelected(index())
                props.choose(destination)
              }}
            >
              <text fg={selected() === index() ? props.api.theme.current.primary : props.api.theme.current.text}>
                {selected() === index() ? "▶ " : "  "}
                {destination} · {destinationEffect(props.detail, destination)}
              </text>
            </box>
          )}
        </For>
        <text marginTop={1} fg={props.api.theme.current.textMuted}>
          Categories overlap. Protection and pending reviews remain unchanged.
        </text>
        <text>Enter reviews effects · Esc returns · F5 reauthorizes</text>
      </scrollbox>
    </box>
  )
}

export function MovePanel(props: {
  api: TuiPluginApi
  value: MoveConfirmation
  detail: () => Detail | undefined
  actions: ReturnType<typeof createJournalActions>
  refresh: () => void
}) {
  let scroll: ScrollBoxRenderable | undefined
  const dimensions = useTerminalDimensions()
  const [reason, setReason] = createSignal("")
  const [typed, setTyped] = createSignal("")
  const [stage, setStage] = createSignal<"reason" | "identity">("reason")
  const [kindIndex, setKindIndex] = createSignal(0)
  const [kindChosen, setKindChosen] = createSignal(false)
  const [confidenceIndex, setConfidenceIndex] = createSignal(1)
  const [error, setError] = createSignal("")
  const confidence = () => [0.25, 0.5, 0.75, 1][confidenceIndex()]
  const detail = props.detail
  const plan = () =>
    detail() &&
    planTransition(
      detail()!,
      props.value.destination,
      props.value.destination === "Pending Review" ? { kind: KINDS[kindIndex()], confidence: confidence() } : undefined,
    )
  const step = () => {
    const value = plan()
    if (value?.state === "ready") return value.steps[0]
    if (value?.state === "restore-first") return value.step
    return undefined
  }
  const missing = () => (detail() && step() ? grantsFor(step()!, detail()!) : [])
  const blockedReason = () => {
    const value = plan()
    return value?.state === "blocked" ? value.reason : ""
  }
  const effect = () => {
    const value = step()
    if (value?.kind === "SetLifecycle") return `set lifecycle ${value.lifecycle}`
    if (value?.kind === "SetProtected") return "protect; preserve lifecycle and reviews"
    return value?.kind ?? ""
  }
  createEffect(() => {
    if (stage() === "identity") scroll?.scrollChildIntoView("journal-move-phrase")
  })
  const submit = () => {
    if (plan()?.state === "no-change") {
      void props.actions.confirmMove("", "", KINDS[kindIndex()], confidence())
      return
    }
    if (blockedReason() || missing().length) {
      setError(`Move blocked: ${blockedReason() ? blockLabel(blockedReason()) : missing().map(rightLabel).join(", ")}`)
      return
    }
    if (!reason().trim()) {
      setError("A reason is required for every change.")
      return
    }
    if (stage() === "reason") {
      if (props.value.destination === "Pending Review" && plan()?.state !== "no-change" && !kindChosen()) {
        setError("Focus Review kind with Tab, then use ←→ to choose before continuing.")
        return
      }
      setStage("identity")
      setError("")
      return
    }
    if (typed() !== `MOVE ${props.value.destination} ${props.value.noteId}`) {
      setError("Type the exact MOVE phrase shown above.")
      return
    }
    setError("")
    void props.actions.confirmMove(reason(), typed(), KINDS[kindIndex()], confidence())
  }
  useBindings(() => ({
    priority: 3,
    commands: [
      { name: "journal-move.cancel", title: "Cancel move review", run: props.actions.cancelMove },
      { name: "journal-move.refresh", title: "Refresh journal", run: props.refresh },
      {
        name: "journal-move.down",
        title: "Scroll review",
        run: () => scroll?.scrollBy(Math.max(1, dimensions().height - 12)),
      },
      {
        name: "journal-move.up",
        title: "Scroll review",
        run: () => scroll?.scrollBy(-Math.max(1, dimensions().height - 12)),
      },
      { name: "journal-move.submit", title: "Continue move", run: submit },
    ],
    bindings: props.api.ui.dialog.open
      ? []
      : [
          { key: "escape", cmd: "journal-move.cancel" },
          { key: "f5", cmd: "journal-move.refresh" },
          { key: "return", cmd: "journal-move.submit" },
          { key: "pagedown", cmd: "journal-move.down" },
          { key: "pageup", cmd: "journal-move.up" },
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
        <text fg={props.api.theme.current.primary}>
          Review destination ·{" "}
          {stage() === "reason" ? "1 Review and reason → 2 Confirm identity" : "2 Confirm identity"}
        </text>
        <text marginTop={1}>Note: {sanitize(detail()?.summary.title ?? props.value.noteId)}</text>
        <text>
          Target: {sanitize(props.value.target)} · noteId: {props.value.noteId}
        </text>
        <text fg={props.api.theme.current.textMuted}>
          Revision: {props.value.revision} · operational revision: {props.value.operationalRevision ?? "unavailable"}
        </text>
        <text>Current: {detail() ? noteState(detail()!.summary) : "unavailable"}</text>
        <text>Destination: {props.value.destination}</text>
        <Show when={props.value.restoredFirst}>
          <text>
            Partial result: Restore already committed. This step needs fresh confirmation; it will not roll back
            Restore.
          </text>
        </Show>
        <Show when={plan()?.state === "ready"}>
          <text>Effect: {effect()}</text>
        </Show>
        <Show when={plan()?.state === "restore-first"}>
          <text>
            Effect: restore first. Rights for later effects are unverified until reread; any remaining effect needs a
            new confirmation.
          </text>
        </Show>
        <Show when={plan()?.state === "no-change"}>
          <text>
            No change: destination already matches current state or a review is pending. Reviews are never changed
            implicitly.
          </text>
        </Show>
        <Show when={blockedReason()}>
          <text fg={props.api.theme.current.warning}>Blocked: {blockLabel(blockedReason())}</text>
        </Show>
        <Show when={missing()?.length}>
          <text>Missing rights or state requirements: {missing().map(rightLabel).join(", ")}</text>
        </Show>
        <Show when={step() && !missing()?.length}>
          <text>Current step rights: authorized by the current detail.</text>
        </Show>
        <text id="journal-move-phrase" marginTop={1}>
          Reason is required. Type: MOVE {props.value.destination} {props.value.noteId}
        </text>
        <text>Enter continues; Esc cancels; F5 refreshes. Restore and any later effect are separate steps.</text>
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
          props.value.destination === "Pending Review"
            ? [
                {
                  label: "Review kind",
                  value: `${KINDS[kindIndex()]}${kindChosen() ? "" : " (choose explicitly)"}`,
                  change: (amount) => {
                    setKindChosen(true)
                    setKindIndex((value) => cycle(value, amount, KINDS.length))
                  },
                },
                {
                  label: "Confidence",
                  value: `${confidence()} (review suggestion)`,
                  change: (amount) => setConfidenceIndex((value) => cycle(value, amount, 4)),
                },
              ]
            : []
        }
      />
    </box>
  )
}

function blockLabel(reason: string) {
  if (reason === "protected") return "Protected note: unprotect separately before changing lifecycle or archiving."
  if (reason === "management-unavailable") return "Maintenance metadata unavailable; F5 reloads."
  if (reason === "flag-input-required") return "Choose a review kind and confidence."
  return reason === "invalid-flag-input" ? "Review kind or confidence is invalid." : sanitize(reason)
}

function rightLabel(right: string) {
  const labels: Record<string, string> = {
    "effectiveRights.archive": "Archive permission required",
    "management.rights.restore": "Restore permission required",
    "management.rights.setProtected": "Protection permission required",
    "management.rights.setLifecycle": "Lifecycle permission required",
    "management.rights.flagForReview": "Review permission required",
    "note-protected": "Note is protected",
    "note-archived": "Note is archived",
    "note-not-archived": "Note is not archived",
  }
  return labels[right] ?? right
}

function destinationEffect(detail: Detail, destination: Destination) {
  const plan = planTransition(detail, destination, { kind: "incomplete", confidence: 0.5 })
  if (plan.state === "no-change") return "Already satisfied · no change"
  if (plan.state === "blocked") return `Blocked: ${blockLabel(plan.reason)}`
  const step = plan.state === "restore-first" ? plan.step : plan.steps[0]
  const missing = grantsFor(step, detail)
  if (missing.length) return `Blocked: ${missing.map(rightLabel).join(", ")}`
  if (plan.state === "restore-first") return "Restore first; reread and confirm any later effect"
  if (step.kind === "SetLifecycle") return `Set lifecycle ${step.lifecycle}`
  if (step.kind === "SetProtected") return "Protect; preserve lifecycle and reviews"
  if (step.kind === "FlagReview") return "Flag for review; choose kind and confidence next"
  return "Archive; retain document and history"
}
