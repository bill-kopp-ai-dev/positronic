import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { Note } from "@positronic/journal/note"
import * as Transitions from "@positronic/journal/transitions"
import { createEffect, createSignal, onCleanup } from "solid-js"
import { journalApi, JournalRequestError, type Detail } from "./api"
import type { createJournalNavigation } from "./navigation"

export type Action = "cool" | "activate" | "flag" | "resolve" | "protect" | "unprotect" | "archive" | "restore" | "move"
export type MoveConfirmation = {
  target: string
  noteId: string
  destination: Transitions.Destination
  revision: string
  operationalRevision?: number
  /** Set after Restore when the note may leave the current filtered page. */
  pinned?: boolean
  restoredFirst?: boolean
}
export type Confirmation = {
  action: Action
  target: string
  noteId: string
  revision: string
  reviewId?: string
}
type Operation = Confirmation & {
  key: symbol
  moveStep?: string
  requestId?: string
  result?: Note.Mutation
  state: "sending" | "unknown" | "checking" | "done" | "rejected"
  message: string
}
// Keep uncertain handles when leaving and reopening this route on the same connection.
// No bodies or credentials are retained, and at most eight results remain in memory.
const connections = new WeakMap<TuiPluginApi, ReturnType<typeof createSignal<readonly Operation[]>>>()

export function allowed(detail: Detail, action: Action) {
  const rights = detail.management?.rights
  if (!rights) return false
  const live = !detail.summary.archived
  if (action === "archive") return live && !detail.summary.protected && detail.effectiveRights.archive
  if (action === "restore") return detail.summary.archived && rights.restore
  if (action === "protect" || action === "unprotect")
    return live && rights.setProtected && detail.summary.protected === (action === "unprotect")
  if (action === "cool" || action === "activate")
    return (
      live &&
      !detail.summary.protected &&
      rights.setLifecycle &&
      detail.summary.lifecycle !== (action === "cool" ? "cold" : "active")
    )
  if (action === "flag") return live && rights.flagForReview
  return live && rights.resolveReview && !!detail.management?.reviews.length
}

export function typedConfirmation(value: Confirmation) {
  return ["protect", "unprotect", "archive", "restore"].includes(value.action)
    ? `${value.action.toUpperCase()} ${value.noteId}`
    : undefined
}

export function createJournalActions(
  api: TuiPluginApi,
  navigation: ReturnType<typeof createJournalNavigation>,
  invalidate: () => void,
) {
  const state = connections.get(api) ?? createSignal<readonly Operation[]>([])
  connections.set(api, state)
  const [operations, setOperations] = state
  const [dialog, setDialog] = createSignal<Confirmation>()
  const [moveDialog, setMoveDialog] = createSignal<MoveConfirmation>()
  const [moveDetail, setMoveDetail] = createSignal<Detail>()
  const [notice, setNotice] = createSignal("")
  const controllers = new Set<AbortController>()
  let disposed = false
  const busy = (target: string, noteId: string) =>
    operations().some(
      (item) => item.target === target && item.noteId === noteId && !["done", "rejected"].includes(item.state),
    )
  function update(operation: Operation, patch: Partial<Operation>) {
    Object.assign(operation, patch)
    setOperations((items) => items.map((item) => (item.key === operation.key ? { ...item, ...patch } : item)))
  }
  function current(value: Confirmation) {
    const detail = navigation.detail()
    return (
      !!detail &&
      navigation.target() === value.target &&
      navigation.selectedID() === value.noteId &&
      detail.summary.documentRevision === value.revision &&
      allowed(detail, value.action) &&
      (!value.reviewId || detail.management?.reviews.some((review) => review.id === value.reviewId))
    )
  }
  function moveCurrent(value: MoveConfirmation, detail = navigation.detail()) {
    return !!detail && navigation.target() === value.target && (value.pinned || navigation.selectedID() === value.noteId) &&
      detail.summary.noteId === value.noteId && detail.summary.documentRevision === value.revision &&
      detail.management?.operationalRevision === value.operationalRevision
  }
  function reload(operation: Operation) {
    if (disposed || operation.target !== navigation.target()) return
    invalidate()
    navigation.refresh()
  }
  function result(operation: Operation, value: Note.Mutation) {
    if (value.noteId !== operation.noteId) throw new JournalRequestError(502, "invalid-response")
    update(operation, {
      result: value,
      state: value.committed ? "done" : "unknown",
      message: value.committed
        ? `${operation.moveStep ? `${operation.moveStep} committed · ` : "Committed · "}sync ${value.syncStatus}`
        : `${operation.moveStep ? `${operation.moveStep}: ` : ""}${value.state} · inspect with F5`,
    })
    reload(operation)
  }
  async function inspect(operation: Operation) {
    if (!operation.requestId || operation.state !== "unknown") return
    const controller = new AbortController()
    controllers.add(controller)
    update(operation, { state: "checking", message: "Inspecting commit status..." })
    await journalApi
      .operation(api, operation.target, operation.requestId, controller.signal)
      .then((value) => result(operation, value))
      .catch((cause: unknown) => {
        update(operation, {
          state: "unknown",
          message:
            cause instanceof JournalRequestError && [401, 403, 404].includes(cause.status)
              ? "Status unavailable to this principal; commit remains unknown. F5 inspect."
              : "Commit unknown. F5 inspect; do not repeat the action.",
        })
        if (cause instanceof JournalRequestError && [401, 403, 404].includes(cause.status)) reload(operation)
      })
      .finally(() => controllers.delete(controller))
  }
  createEffect(() => {
    if (!navigation.detailError() && !navigation.error()) return
    const confirming = !!dialog() || !!moveDialog()
    setDialog(undefined)
    setMoveDialog(undefined)
    setMoveDetail(undefined)
    if (confirming) setNotice("Confirmation cancelled: current authorized detail is unavailable. F5 reloads.")
  })
  createEffect(() => {
    const value = dialog()
    if (
      value &&
      (navigation.target() !== value.target ||
        navigation.selectedID() !== value.noteId ||
        (navigation.detail() && !current(value)))
    ) {
      setDialog(undefined)
      setNotice("Confirmation cancelled: target, revision or rights changed.")
    }
  })
  createEffect(() => {
    const value = moveDialog()
    if (!value) return
    const detail = moveDetail()
    if (navigation.target() !== value.target) {
      setMoveDialog(undefined)
      setNotice("Move review cancelled: target changed.")
      return
    }
    if (!value.pinned && navigation.selectedID() !== value.noteId) {
      setMoveDialog(undefined)
      setNotice("Move review cancelled: note selection changed.")
      return
    }
    if (detail && (
      detail.summary.noteId !== value.noteId ||
      detail.summary.documentRevision !== value.revision ||
      detail.management?.operationalRevision !== value.operationalRevision
    )) {
      setMoveDialog(undefined)
      setNotice("Move review cancelled: revision or effective rights changed. F5 reloads.")
    }
  })
  onCleanup(() => {
    disposed = true
    for (const controller of controllers) controller.abort()
    for (const item of operations())
      if (item.state === "sending" || item.state === "checking")
        update(item, { state: "unknown", message: "Commit unknown. F5 inspect." })
  })
  return {
    dialog,
    moveDialog,
    moveDetail,
    notice,
    setNotice,
    operations,
    busy: () => busy(navigation.target(), navigation.selectedID() ?? ""),
    cancel: () => setDialog(undefined),
    cancelMove: () => setMoveDialog(undefined),
    refreshMove() {
      const value = moveDialog()
      if (!value) return
      navigation.refresh()
      const controller = new AbortController()
      controllers.add(controller)
      void journalApi.detail(api, value.target, value.noteId, controller.signal).then((detail) => {
        if (moveDialog() !== value) return
        if (detail.summary.documentRevision !== value.revision || detail.management?.operationalRevision !== value.operationalRevision) {
          setMoveDialog(undefined)
          setNotice("Move review cancelled: revision or effective rights changed. Reopen and review again.")
          return
        }
        setMoveDetail(detail)
      }).catch(() => {
        setMoveDialog(undefined)
        setNotice("Move review cancelled: current authorized detail could not be reloaded.")
      }).finally(() => controllers.delete(controller))
    },
    beginMove(destination: Transitions.Destination) {
      const detail = navigation.detail()
      if (!detail) {
        setNotice("Load an authorized note detail before opening move.")
        return
      }
      if (busy(navigation.target(), detail.summary.noteId)) {
        setNotice("This note has an unfinished operation. F5 inspect its status.")
        return
      }
      if (operations().filter((item) => !["done", "rejected"].includes(item.state)).length >= 8) {
        setNotice("Eight operations await inspection. F5 inspect before starting another.")
        return
      }
      setNotice("")
      setMoveDetail(detail)
      setMoveDialog({ target: navigation.target(), noteId: detail.summary.noteId, destination,
        revision: detail.summary.documentRevision, operationalRevision: detail.management?.operationalRevision })
    },
    async confirmMove(reason: string, typed: string, flagKind: Note.FlagReview["kind"], confidence: number) {
      const value = moveDialog()
      const detail = moveDetail()
      if (!value || !detail || !moveCurrent(value, detail) || busy(value.target, value.noteId)) return
      const plan = Transitions.planTransition(detail, value.destination,
        value.destination === "Pending Review" ? { kind: flagKind, confidence } : undefined)
      if (plan.state === "no-change") {
        setMoveDialog(undefined)
        setNotice(`${value.noteId} is already in ${value.destination}; no change.`)
        return
      }
      if (plan.state !== "ready" && plan.state !== "restore-first") {
        setNotice(`Move blocked: ${plan.reason}.`)
        return
      }
      if (!reason.trim() || reason.length > 1024 || typed !== `MOVE ${value.destination} ${value.noteId}`) return
      const step = plan.state === "ready" ? plan.steps[0] : plan.step
      if (!step) return
      const missing = Transitions.grantsFor(step, detail)
      if (missing.length) {
        setNotice(`Move blocked: ${missing.join(", ")}.`)
        return
      }
      const operation: Operation = { action: "move", target: value.target, noteId: value.noteId,
        revision: value.revision, moveStep: step.kind, key: Symbol(), state: "sending", message: "Reserving request..." }
      setOperations((items) => [...items.filter((item) => !["done", "rejected"].includes(item.state)).slice(-7), operation])
      const controller = new AbortController()
      controllers.add(controller)
      try {
        const handle = await journalApi.handle(api, value.target, controller.signal)
        const refreshed = await journalApi.detail(api, value.target, value.noteId, controller.signal)
        if (disposed || moveDialog() !== value || !moveCurrent(value, moveDetail()) ||
          refreshed.summary.documentRevision !== value.revision ||
          refreshed.management?.operationalRevision !== value.operationalRevision) {
          update(operation, { state: "rejected", message: "Cancelled before mutation: note revision or rights changed." })
          return
        }
        const confirmedPlan = Transitions.planTransition(refreshed, value.destination,
          value.destination === "Pending Review" ? { kind: flagKind, confidence } : undefined)
        const confirmedStep = confirmedPlan.state === "ready" ? confirmedPlan.steps[0] :
          confirmedPlan.state === "restore-first" ? confirmedPlan.step : undefined
        if (!confirmedStep || JSON.stringify(confirmedStep) !== JSON.stringify(step) || Transitions.grantsFor(confirmedStep, refreshed).length) {
          update(operation, { state: "rejected", message: "Cancelled before mutation: plan or effective rights changed." })
          return
        }
        setMoveDialog(undefined)
        update(operation, { requestId: handle.requestId, message: "Sending confirmed destination step..." })
        const base = { requestId: handle.requestId, expectedRevision: refreshed.summary.documentRevision, reason: reason.trim() }
        const path = step.kind === "SetLifecycle" ? "lifecycle" : step.kind === "SetProtected" ? "protection" :
          step.kind === "FlagReview" ? "reviews" : step.kind === "Archive" ? "archive" : "restore"
        const payload = step.kind === "SetLifecycle" ? { ...base, lifecycle: step.lifecycle } :
          step.kind === "SetProtected" ? { ...base, protected: true, confirmation: "PROTECT JOURNAL NOTE" } :
          step.kind === "FlagReview" ? { ...base, kind: step.flagKind, confidence: step.confidence,
            source: "operator:journal-navigator", ruleVersion: "journal-tui-v1", relatedActions: [] } : base
        await journalApi.mutate(api, value.target, value.noteId, path, payload, controller.signal).then(
          async (response) => {
            result(operation, response)
            if (response.committed && step.kind === "Restore" && !disposed) {
              const after = await journalApi.detail(api, value.target, value.noteId, controller.signal).catch(() => undefined)
              if (!after) {
                setNotice("Restore committed. Current detail could not be reloaded; no later effect was sent. Reopen and review again.")
                return
              }
              if (after.summary.archived) {
                setNotice("Restore committed, but the authorized reread still reports Archived. No later effect was sent; refresh and review again.")
                return
              }
              const remaining = Transitions.planTransition(after, value.destination,
                undefined)
              if (remaining.state === "ready" || (remaining.state === "blocked" && remaining.reason === "flag-input-required")) {
                setMoveDetail(after)
                setMoveDialog({ target: value.target, noteId: value.noteId, destination: value.destination,
                  revision: after.summary.documentRevision, operationalRevision: after.management?.operationalRevision, pinned: true, restoredFirst: true })
                setNotice("Restore committed. Review the current note and confirm the remaining effect separately.")
              } else if (remaining.state === "no-change") {
                setNotice(`Restore committed; ${value.destination} is already satisfied. No later mutation was sent.`)
              } else if (remaining.state === "blocked") {
                setNotice(`Restore committed; remaining effect blocked: ${remaining.reason}.`)
              }
            }
          },
          async (cause: unknown) => {
            if (cause instanceof JournalRequestError && ([400, 413].includes(cause.status) ||
              ["revision-changed", "note-protected", "note-archived", "note-not-archived", "lifecycle-unchanged", "protection-unchanged"].includes(cause.code))) {
              update(operation, { state: "rejected", message: cause.status === 409 ? "Conflict: reload and review again." : "Action rejected. Reload and check current rights." })
              reload(operation)
              return
            }
            update(operation, { state: "unknown", message: "Commit unknown. Inspecting the same request..." })
            if (!disposed) await inspect(operation)
          },
        )
      } catch {
        update(operation, { state: "rejected", message: "Preflight failed; no mutation sent. F5 reauthorize." })
      } finally {
        controllers.delete(controller)
      }
    },
    begin(action: Action, reviewId?: string) {
      const detail = navigation.detail()
      if (!detail || !allowed(detail, action)) {
        setNotice("Action blocked by current rights, protection or lifecycle. F5 reauthorize.")
        return
      }
      if (busy(navigation.target(), detail.summary.noteId)) {
        setNotice("This note has an unfinished operation. F5 inspect its status.")
        return
      }
      if (operations().filter((item) => !["done", "rejected"].includes(item.state)).length >= 8) {
        setNotice("Eight operations await inspection. F5 inspect before starting another.")
        return
      }
      setNotice("")
      setDialog({
        action,
        target: navigation.target(),
        noteId: detail.summary.noteId,
        revision: detail.summary.documentRevision,
        reviewId: action === "resolve" ? (reviewId ?? detail.management?.reviews[0]?.id) : undefined,
      })
    },
    async confirm(
      reason: string,
      typed: string,
      kind: Note.FlagReview["kind"],
      reviewId?: string,
      status: Note.ResolveReview["status"] = "resolved",
      confidence = 0.5,
    ) {
      const value = dialog()
      if (!value || !current(value) || busy(value.target, value.noteId)) return
      const phrase = typedConfirmation(value)
      if (!reason.trim() || reason.length > 1024 || (phrase && typed !== phrase)) return
      if (
        value.action === "resolve" &&
        !navigation.detail()?.management?.reviews.some((review) => review.id === (reviewId ?? value.reviewId))
      )
        return
      const operation: Operation = { ...value, key: Symbol(), state: "sending", message: "Reserving request..." }
      setOperations((items) => [
        ...items.filter((item) => !["done", "rejected"].includes(item.state)).slice(-7),
        operation,
      ])
      const controller = new AbortController()
      controllers.add(controller)
      // The dialog remains cancellable until the signed handle arrives. No mutation
      // is sent if selection, revision, rights or the confirmation changed meanwhile.
      await journalApi
        .handle(api, value.target, controller.signal)
        .then(
          async (handle) => {
            if (disposed || dialog() !== value || !current(value)) {
              update(operation, { state: "rejected", message: "Cancelled before mutation." })
              return
            }
            setDialog(undefined)
            update(operation, { requestId: handle.requestId, message: "Sending confirmed action..." })
            const base = { requestId: handle.requestId, expectedRevision: value.revision, reason: reason.trim() }
            const action = value.action
            const path =
              action === "cool" || action === "activate"
                ? "lifecycle"
                : action === "protect" || action === "unprotect"
                  ? "protection"
                  : action === "flag"
                    ? "reviews"
                    : action === "resolve"
                      ? `reviews/${reviewId ?? value.reviewId}/resolve`
                      : action
            const payload =
              action === "cool" || action === "activate"
                ? { ...base, lifecycle: action === "cool" ? "cold" : "active" }
                : action === "protect" || action === "unprotect"
                  ? {
                      ...base,
                      protected: action === "protect",
                      confirmation: action === "protect" ? "PROTECT JOURNAL NOTE" : "UNPROTECT JOURNAL NOTE",
                    }
                  : action === "flag"
                    ? {
                        ...base,
                        kind,
                        confidence,
                        source: "operator:journal-navigator",
                        ruleVersion: "journal-tui-v1",
                        relatedActions: [],
                      }
                    : action === "resolve"
                      ? { ...base, reviewId: reviewId ?? value.reviewId, status }
                      : base
            await journalApi.mutate(api, value.target, value.noteId, path, payload, controller.signal).then(
              (response) => result(operation, response),
              async (cause: unknown) => {
                if (
                  cause instanceof JournalRequestError &&
                  ([400, 413].includes(cause.status) ||
                    [
                      "revision-changed",
                      "note-protected",
                      "note-archived",
                      "note-not-archived",
                      "lifecycle-unchanged",
                      "protection-unchanged",
                    ].includes(cause.code))
                ) {
                  update(operation, {
                    state: "rejected",
                    message:
                      cause.status === 409
                        ? "Conflict: revision or protection changed. Reload and review again."
                        : "Action rejected. Reload and check current rights.",
                  })
                  reload(operation)
                  return
                }
                update(operation, { state: "unknown", message: "Commit unknown. Inspecting the same request..." })
                if (!disposed) await inspect(operation)
              },
            )
          },
          () => {
            update(operation, {
              state: "rejected",
              message: "Request reservation failed; no mutation sent. F5 reauthorize.",
            })
          },
        )
        .finally(() => controllers.delete(controller))
    },
    inspect: () => {
      for (const operation of operations()) if (operation.target === navigation.target()) void inspect(operation)
    },
  }
}
