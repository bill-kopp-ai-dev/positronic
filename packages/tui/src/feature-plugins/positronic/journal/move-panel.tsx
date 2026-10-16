/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import type { InputRenderable } from "@opentui/core"
import * as Transitions from "@positronic/journal/transitions"
import type { Note } from "@positronic/journal/note"
import { createSignal, For, Show } from "solid-js"
import { useBindings } from "../../../keymap"
import type { Detail } from "./api"
import type { MoveConfirmation, createJournalActions } from "./actions"
import { sanitize } from "./presentation"

const DESTINATIONS: readonly Transitions.Destination[] = ["Active", "Cold", "Protected", "Pending Review", "Archived"]
const KINDS: readonly Note.FlagReview["kind"][] = ["incomplete", "stale", "contradiction", "duplicate", "unsupported", "low-confidence", "superseded"]

export function MovePicker(props: { api: TuiPluginApi; detail: Detail; cancel: () => void; refresh: () => void; choose: (value: Transitions.Destination) => void }) {
  const initial = () => props.detail.summary.archived ? 4 : props.detail.summary.protected ? 2 : props.detail.summary.lifecycle === "cold" ? 1 : 0
  const [selected, setSelected] = createSignal(initial())
  const run = (amount: number) => setSelected((value) => Math.max(0, Math.min(DESTINATIONS.length - 1, value + amount)))
  useBindings(() => ({ priority: 3,
    commands: [
      { name: "journal-move-picker.next", title: "Next destination", run: () => run(1) },
      { name: "journal-move-picker.previous", title: "Previous destination", run: () => run(-1) },
      { name: "journal-move-picker.choose", title: "Review destination", run: () => props.choose(DESTINATIONS[selected()]) },
      { name: "journal-move-picker.cancel", title: "Cancel move", run: props.cancel },
      { name: "journal-move-picker.refresh", title: "Refresh journal", run: props.refresh },
    ],
    bindings: props.api.ui.dialog.open ? [] : [
      { key: "j", cmd: "journal-move-picker.next" }, { key: "down", cmd: "journal-move-picker.next" },
      { key: "k", cmd: "journal-move-picker.previous" }, { key: "up", cmd: "journal-move-picker.previous" },
      { key: "return", cmd: "journal-move-picker.choose" }, { key: "escape", cmd: "journal-move-picker.cancel" },
      { key: "f5", cmd: "journal-move-picker.refresh" },
    ],
  }))
  return <box flexDirection="column" flexGrow={1} minHeight={0}>
    <text fg={props.api.theme.current.primary}>Move note · choose a destination · Enter reviews effects · Esc returns</text>
    <text>{props.detail.summary.noteId} · {props.detail.summary.lifecycle}{props.detail.summary.protected ? " · protected" : ""}{props.detail.summary.archived ? " · archived" : ""}</text>
    <For each={DESTINATIONS}>{(destination, index) => <text fg={selected() === index() ? props.api.theme.current.primary : props.api.theme.current.text}>
      {selected() === index() ? "▶ " : "  "}{destination}
    </text>}</For>
    <text>Categories overlap. Choosing a destination does not resolve reviews or remove protection.</text>
      <text>F5 refreshes and reauthorizes before a destination review.</text>
  </box>
}

export function MovePanel(props: { api: TuiPluginApi; value: MoveConfirmation; detail: () => Detail | undefined; actions: ReturnType<typeof createJournalActions>; refresh: () => void }) {
  const [reason, setReason] = createSignal("")
  const [typed, setTyped] = createSignal("")
  const [stage, setStage] = createSignal<"reason" | "identity">("reason")
  const [kindIndex, setKindIndex] = createSignal(0)
  const [kindChosen, setKindChosen] = createSignal(false)
  const [confidenceIndex, setConfidenceIndex] = createSignal(1)
  const [error, setError] = createSignal("")
  const confidence = () => [0.25, 0.5, 0.75, 1][confidenceIndex()]
  const detail = props.detail
  const plan = () => detail() && Transitions.planTransition(detail()!, props.value.destination,
    props.value.destination === "Pending Review" ? { kind: KINDS[kindIndex()], confidence: confidence() } : undefined)
  const step = () => {
    const value = plan()
    if (value?.state === "ready") return value.steps[0]
    if (value?.state === "restore-first") return value.step
    return undefined
  }
  const missing = () => detail() && step() ? Transitions.grantsFor(step()!, detail()!) : []
  const blockedReason = () => { const value = plan(); return value?.state === "blocked" ? value.reason : "" }
  const effect = () => {
    const value = step()
    if (value?.kind === "SetLifecycle") return `set lifecycle ${value.lifecycle}`
    if (value?.kind === "SetProtected") return "protect; preserve lifecycle and reviews"
    return value?.kind ?? ""
  }
  let input: InputRenderable | undefined
  const submit = () => {
    if (plan()?.state === "no-change") {
      void props.actions.confirmMove("", "", KINDS[kindIndex()], confidence())
      return
    }
    if (!reason().trim()) { setError("A reason is required for every change."); return }
    if (stage() === "reason") {
      if (props.value.destination === "Pending Review" && plan()?.state !== "no-change" && !kindChosen()) {
        setError("Choose a review kind with Tab before continuing.")
        return
      }
      setStage("identity"); input?.clear(); setError(""); return
    }
    if (typed() !== `MOVE ${props.value.destination} ${props.value.noteId}`) { setError("Type the exact MOVE phrase shown above."); return }
    setError("")
    void props.actions.confirmMove(reason(), typed(), KINDS[kindIndex()], confidence())
  }
  useBindings(() => ({ priority: 3,
    commands: [
      { name: "journal-move.cancel", title: "Cancel move review", run: props.actions.cancelMove },
      { name: "journal-move.refresh", title: "Refresh journal", run: props.refresh },
      { name: "journal-move.submit", title: "Continue move", run: submit },
      { name: "journal-move.kind", title: "Change review kind", run: () => { setKindChosen(true); setKindIndex((value) => (value + 1) % KINDS.length) } },
      { name: "journal-move.confidence", title: "Change review confidence", run: () => setConfidenceIndex((value) => (value + 1) % 4) },
    ],
    bindings: props.api.ui.dialog.open ? [] : [
      { key: "escape", cmd: "journal-move.cancel" }, { key: "f5", cmd: "journal-move.refresh" },
      { key: "return", cmd: "journal-move.submit" },
      ...(stage() === "reason" && props.value.destination === "Pending Review" ? [{ key: "tab", cmd: "journal-move.kind" }, { key: "shift+tab", cmd: "journal-move.confidence" }] : []),
    ],
  }))
  return <box flexDirection="column" flexGrow={1} minHeight={0}>
    <scrollbox flexGrow={1} minHeight={0} scrollX={false}>
      <text fg={props.api.theme.current.warning}>Review destination · content remains read only</text>
      <text>Target: {sanitize(props.value.target)} · noteId: {props.value.noteId}</text>
      <text>Revision: {props.value.revision} · operational revision: {props.value.operationalRevision ?? "unavailable"}</text>
      <text>Current: {detail()?.summary.lifecycle}{detail()?.summary.protected ? " · Protected" : ""}{detail()?.summary.archived ? " · Archived" : ""}</text>
      <text>Destination: {props.value.destination}</text>
      <Show when={props.value.restoredFirst}><text>Partial result: Restore already committed. This step needs fresh confirmation; it will not roll back Restore.</text></Show>
      <Show when={props.value.destination === "Pending Review"}><text>Flag kind: {KINDS[kindIndex()]} · Tab changes</text><text>Confidence: {confidence()} · Shift+Tab changes · initial value 0.5</text></Show>
      <Show when={plan()?.state === "ready"}><text>Effect: {effect()}</text></Show>
      <Show when={plan()?.state === "restore-first"}><text>Effect: restore first. Rights for later effects are unverified until reread; any remaining effect needs a new confirmation.</text></Show>
      <Show when={plan()?.state === "no-change"}><text>No change: destination already matches current state or a review is pending. Reviews are never changed implicitly.</text></Show>
      <Show when={blockedReason()}><text>Blocked: {blockedReason()}</text></Show>
      <Show when={missing()?.length}><text>Missing rights or state requirements: {missing().join(", ")}</text></Show>
      <Show when={step() && !missing()?.length}><text>Current step rights: authorized by the current detail.</text></Show>
      <text>Reason is required. Type: MOVE {props.value.destination} {props.value.noteId}</text>
      <text>Enter continues; Esc cancels; F5 refreshes. Restore and any later effect are separate steps.</text>
    </scrollbox>
    <Show when={error()}><text fg={props.api.theme.current.error}>{error()}</text></Show>
    <text>{stage() === "reason" ? "Reason (required):" : "Typed MOVE confirmation:"}</text>
    <input ref={(value) => { input = value; value.focus() }} value={stage() === "reason" ? reason() : typed()}
      onInput={(value) => stage() === "reason" ? setReason(value.slice(0, 1024)) : setTyped(value.slice(0, 512))}
      focusedTextColor={props.api.theme.current.text} cursorColor={props.api.theme.current.primary} />
  </box>
}
