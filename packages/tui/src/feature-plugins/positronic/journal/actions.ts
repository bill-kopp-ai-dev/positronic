import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { Note } from "@positronic/journal/note"
import { createEffect, createSignal, onCleanup } from "solid-js"
import { journalApi, JournalRequestError, type Detail } from "./api"
import type { createJournalNavigation } from "./navigation"

export type Action = "cool" | "activate" | "flag" | "resolve" | "protect" | "unprotect" | "archive" | "restore"
export type Confirmation = {
  action: Action
  target: string
  noteId: string
  revision: string
  reviewId?: string
}
type Operation = Confirmation & {
  key: symbol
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
      message: value.committed ? `Committed · sync ${value.syncStatus}` : `${value.state} · inspect with F5`,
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
  onCleanup(() => {
    disposed = true
    for (const controller of controllers) controller.abort()
    for (const item of operations())
      if (item.state === "sending" || item.state === "checking")
        update(item, { state: "unknown", message: "Commit unknown. F5 inspect." })
  })
  return {
    dialog,
    notice,
    operations,
    busy: () => busy(navigation.target(), navigation.selectedID() ?? ""),
    cancel: () => setDialog(undefined),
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
