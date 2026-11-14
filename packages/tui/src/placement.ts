import type { TuiPluginApi } from "@opencode-ai/plugin/tui"

export type SessionProjectState = { selection: "global" | "project"; projectKey?: string; revision: number; projectID: string; directory: string; subpath?: string; availability: "available" | "unavailable" }
export type SessionProjectResult = { receipt: { requestID: string; revision: number }; state: SessionProjectState; journal: { status: "recorded"; noteID: string } | { status: "not-configured" | "journal-failure-after-open" } }
export function sessionProjectPath(sessionID: string) { return `/experimental/positronic/sessions/${encodeURIComponent(sessionID)}/project` }
export function createPlacementClient(api: Pick<TuiPluginApi, "request">) {
  return {
    read: (sessionID: string, signal?: AbortSignal) => readSessionProject(api, sessionID, signal),
    readGlobal: async (signal?: AbortSignal) => {
      const response = await api.request("/experimental/positronic/projects/opened", { signal })
      if (!response.ok) throw new SessionProjectError(response.status, response.statusText)
      return response.json()
    },
    select: (sessionID: string, keyOrName: string) => selectSessionProject(api, sessionID, keyOrName),
    close: (sessionID: string, expectedRevision: number) => transitionSessionProject(api, { sessionID, expectedRevision, selection: { kind: "global" } }),
    transition: (input: Parameters<typeof transitionSessionProject>[1]) => transitionSessionProject(api, input),
    receipt: async (sessionID: string, requestID: string) => {
      const response = await api.request(`${sessionProjectPath(sessionID)}/requests/${encodeURIComponent(requestID)}`)
      if (!response.ok) throw new SessionProjectError(response.status, response.statusText)
      return (await response.json()) as SessionProjectResult
    },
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
export async function selectSessionProject(api: Pick<TuiPluginApi, "request">, sessionID: string, keyOrName: string) {
  const current = await readSessionProject(api, sessionID)
  return transitionSessionProject(api, { sessionID, expectedRevision: current.revision, selection: { kind: "project", keyOrName } })
}
export async function transitionSessionProject(api: Pick<TuiPluginApi, "request">, input: { sessionID: string; expectedRevision: number; selection: { kind: "global" } | { kind: "project"; keyOrName: string } }) {
  const requestID = crypto.randomUUID()
  const response = await api.request(sessionProjectPath(input.sessionID), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ requestID, expectedRevision: input.expectedRevision, selection: input.selection }) })
  if (response.ok) return (await response.json()) as SessionProjectResult
  if (response.status >= 500) {
    const receipt = await api.request(`${sessionProjectPath(input.sessionID)}/requests/${encodeURIComponent(requestID)}`)
    if (receipt.ok) return (await receipt.json()) as SessionProjectResult
  }
  throw new SessionProjectError(response.status, response.statusText)
}
export class SessionProjectError extends Error { constructor(readonly status: number, statusText: string) { super(sessionProjectErrorMessage(status, statusText)) } }
export function sessionProjectErrorMessage(status: number, statusText: string) { if (status === 409) return "session-busy-or-conflict: refresh and retry"; if (status === 404) return "project-or-session-unavailable"; if (status === 401 || status === 403) return "operator-required"; if (status >= 500) return "placement-persistence-unavailable"; return `${status} ${statusText}` }
