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

export function sessionProjectPath(sessionID: string) {
  return `/experimental/positronic/sessions/${encodeURIComponent(sessionID)}/project`
}

export function createPlacementClient(api: Pick<TuiPluginApi, "request">) {
  const pending = new Map<string, PendingTransition>()

  async function receipt(sessionID: string, requestID: string) {
    const response = await api.request(`${sessionProjectPath(sessionID)}/requests/${encodeURIComponent(requestID)}`)
    if (!response.ok) throw new SessionProjectError(response.status, response.statusText)
    const result = (await response.json()) as SessionProjectResult
    if (pending.get(sessionID)?.requestID === requestID) pending.delete(sessionID)
    return result
  }

  async function transition(input: TransitionInput) {
    const existing = pending.get(input.sessionID)
    if (existing && (existing.input.expectedRevision !== input.expectedRevision ||
      existing.input.selection.kind !== input.selection.kind ||
      (existing.input.selection.kind === "project" && input.selection.kind === "project" && existing.input.selection.keyOrName !== input.selection.keyOrName)))
      throw new SessionProjectError(0, "placement-result-indeterminate", existing.requestID)
    if (existing?.promise) return existing.promise
    const operation = existing ?? { requestID: crypto.randomUUID(), input: structuredClone(input) }
    const promise = resolveTransition(api, operation).finally(() => {
      if (pending.get(input.sessionID) !== operation) return
      operation.promise = undefined
      if (!operation.indeterminate) pending.delete(input.sessionID)
    })
    operation.promise = promise
    pending.set(input.sessionID, operation)
    return promise
  }

  return {
    read: (sessionID: string, signal?: AbortSignal) => readSessionProject(api, sessionID, signal),
    readGlobal: async (signal?: AbortSignal) => {
      const response = await api.request("/experimental/positronic/projects/opened", { signal })
      if (!response.ok) throw new SessionProjectError(response.status, response.statusText)
      return response.json()
    },
    select: async (sessionID: string, keyOrName: string) => {
      const existing = pending.get(sessionID)
      if (existing) {
        if (existing.input.selection.kind !== "project" || existing.input.selection.keyOrName !== keyOrName)
          throw new SessionProjectError(0, "placement-result-indeterminate", existing.requestID)
        return transition(existing.input)
      }
      const current = await readSessionProject(api, sessionID)
      return transition({ sessionID, expectedRevision: current.revision, selection: { kind: "project", keyOrName } })
    },
    close: async (sessionID: string, expectedRevision?: number) => {
      const pendingOperation = pending.get(sessionID)
      if (pendingOperation?.input.selection.kind === "global" && expectedRevision === undefined)
        return transition(pendingOperation.input)
      const current = pendingOperation?.input.expectedRevision ?? (expectedRevision ?? (await readSessionProject(api, sessionID)).revision)
      return transition({ sessionID, expectedRevision: current, selection: { kind: "global" } })
    },
    transition,
    receipt,
  }
}

export type PlacementClient = Omit<ReturnType<typeof createPlacementClient>, "readGlobal"> & {
  readGlobal?: ReturnType<typeof createPlacementClient>["readGlobal"]
}

export async function readSessionProject(api: Pick<TuiPluginApi, "request">, sessionID: string, signal?: AbortSignal) {
  const response = await api.request(sessionProjectPath(sessionID), { signal })
  if (!response.ok) throw new SessionProjectError(response.status, response.statusText)
  return (await response.json()) as SessionProjectState
}

// Compatibility helpers retain their client for the lifetime of the supplied API object.
const compatibilityClients = new WeakMap<Pick<TuiPluginApi, "request">, ReturnType<typeof createPlacementClient>>()
function compatibilityClient(api: Pick<TuiPluginApi, "request">) {
  const existing = compatibilityClients.get(api)
  if (existing) return existing
  const client = createPlacementClient(api)
  compatibilityClients.set(api, client)
  return client
}
export function selectSessionProject(api: Pick<TuiPluginApi, "request">, sessionID: string, keyOrName: string) {
  return compatibilityClient(api).select(sessionID, keyOrName)
}
export function transitionSessionProject(api: Pick<TuiPluginApi, "request">, input: TransitionInput) {
  return compatibilityClient(api).transition(input)
}

async function resolveTransition(api: Pick<TuiPluginApi, "request">, operation: PendingTransition) {
  const body = JSON.stringify({ requestID: operation.requestID, expectedRevision: operation.input.expectedRevision, selection: operation.input.selection })
  let response: Response
  try {
    response = await api.request(sessionProjectPath(operation.input.sessionID), {
      method: "POST", headers: { "content-type": "application/json" }, body,
    })
    if (response.ok) {
      const result = (await response.json()) as SessionProjectResult
      operation.indeterminate = false
      return result
    }
    if (response.status < 500 && !operation.indeterminate) throw new SessionProjectError(response.status, response.statusText)
    if (response.status < 500) return reconcileTransition(api, operation, new SessionProjectError(response.status, response.statusText))
  } catch (cause) {
    if (cause instanceof SessionProjectError) throw cause
    return reconcileTransition(api, operation, cause)
  }
  return reconcileTransition(api, operation, new SessionProjectError(response.status, response.statusText))
}

async function reconcileTransition(api: Pick<TuiPluginApi, "request">, operation: PendingTransition, cause: unknown) {
  try {
    const receipt = await api.request(`${sessionProjectPath(operation.input.sessionID)}/requests/${encodeURIComponent(operation.requestID)}`)
    if (receipt.ok) {
      const result = (await receipt.json()) as SessionProjectResult
      operation.indeterminate = false
      return result
    }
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
