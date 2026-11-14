import type { TuiPluginApi } from "@opencode-ai/plugin/tui"

export type SessionProjectState = {
  selection: "global" | "project"
  projectKey?: string
  revision: number
  projectID: string
  directory: string
  subpath?: string
  availability: "available" | "unavailable"
}

export type SessionProjectResult = {
  receipt: { requestID: string; revision: number }
  state: SessionProjectState
  journal: { status: "recorded"; noteID: string } | { status: "not-configured" | "journal-failure-after-open" }
}

type TransitionInput = { sessionID: string; expectedRevision: number; selection: { kind: "global" } | { kind: "project"; keyOrName: string } }
type PendingTransition = { requestID: string; input: TransitionInput; promise?: Promise<SessionProjectResult>; indeterminate?: boolean }
const pendingTransitions = new Map<string, PendingTransition>()

export function sessionProjectPath(sessionID: string) {
  return `/experimental/positronic/sessions/${encodeURIComponent(sessionID)}/project`
}

export function createPlacementClient(api: Pick<TuiPluginApi, "request">) {
  return {
    read: (sessionID: string, signal?: AbortSignal) => readSessionProject(api, sessionID, signal),
    select: (sessionID: string, keyOrName: string) => selectSessionProject(api, sessionID, keyOrName),
    close: (sessionID: string, expectedRevision: number) =>
      transitionSessionProject(api, { sessionID, expectedRevision, selection: { kind: "global" } }),
    transition: (input: Parameters<typeof transitionSessionProject>[1]) => transitionSessionProject(api, input),
    receipt: async (sessionID: string, requestID: string) => {
      const response = await api.request(`${sessionProjectPath(sessionID)}/requests/${encodeURIComponent(requestID)}`)
      if (!response.ok) throw new SessionProjectError(response.status, response.statusText)
      return (await response.json()) as SessionProjectResult
    },
  }
}

export type PlacementClient = ReturnType<typeof createPlacementClient>

export async function readSessionProject(api: Pick<TuiPluginApi, "request">, sessionID: string, signal?: AbortSignal) {
  const response = await api.request(sessionProjectPath(sessionID), { signal })
  if (!response.ok) throw new SessionProjectError(response.status, response.statusText)
  return (await response.json()) as SessionProjectState
}

export async function selectSessionProject(api: Pick<TuiPluginApi, "request">, sessionID: string, keyOrName: string) {
  const current = await readSessionProject(api, sessionID)
  return transitionSessionProject(api, {
    sessionID,
    expectedRevision: current.revision,
    selection: { kind: "project", keyOrName },
  })
}

export async function transitionSessionProject(
  api: Pick<TuiPluginApi, "request">,
  input: TransitionInput,
) {
  const key = JSON.stringify([input.sessionID, input.expectedRevision, input.selection])
  const existing = pendingTransitions.get(key)
  if (existing?.promise) return existing.promise
  const unresolved = [...pendingTransitions.values()].find((value) => value.input.sessionID === input.sessionID && value.indeterminate)
  if (unresolved && unresolved.requestID !== existing?.requestID)
    throw new SessionProjectError(0, "placement-result-indeterminate", unresolved.requestID)
  const operation = existing ?? { requestID: crypto.randomUUID(), input }
  const promise = resolveTransition(api, operation).finally(() => {
    if (pendingTransitions.get(key)?.requestID !== operation.requestID) return
    operation.promise = undefined
    if (!operation.indeterminate) pendingTransitions.delete(key)
  })
  operation.promise = promise
  pendingTransitions.set(key, operation)
  return promise
}

async function resolveTransition(api: Pick<TuiPluginApi, "request">, operation: PendingTransition) {
  const body = JSON.stringify({ requestID: operation.requestID, expectedRevision: operation.input.expectedRevision, selection: operation.input.selection })
  let response: Response
  try {
    response = await api.request(sessionProjectPath(operation.input.sessionID), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    })
  } catch (cause) {
    return reconcileTransition(api, operation, cause)
  }
  if (response.ok) return (await response.json()) as SessionProjectResult
  if (response.status >= 500) return reconcileTransition(api, operation, new SessionProjectError(response.status, response.statusText))
  throw new SessionProjectError(response.status, response.statusText)
}

async function reconcileTransition(api: Pick<TuiPluginApi, "request">, operation: PendingTransition, cause: unknown) {
  try {
    const receipt = await api.request(`${sessionProjectPath(operation.input.sessionID)}/requests/${encodeURIComponent(operation.requestID)}`)
    if (receipt.ok) return (await receipt.json()) as SessionProjectResult
  } catch {
    // Keep the operation identity so a later retry can reconcile it again.
  }
  operation.indeterminate = true
  throw new SessionProjectError(0, "placement-result-indeterminate", operation.requestID, cause)
}

export class SessionProjectError extends Error {
  constructor(readonly status: number, statusText: string, readonly requestID?: string, readonly originalCause?: unknown) {
    super(sessionProjectErrorMessage(status, statusText))
  }
}

export function sessionProjectErrorMessage(status: number, statusText: string) {
  if (status === 0 && statusText === "placement-result-indeterminate") return "placement-result-indeterminate: reconcile and retry"
  if (status === 409) return "session-busy-or-conflict: refresh and retry"
  if (status === 404) return "project-or-session-unavailable"
  if (status === 401 || status === 403) return "operator-required"
  if (status >= 500) return "placement-persistence-unavailable"
  return `${status} ${statusText}`
}
