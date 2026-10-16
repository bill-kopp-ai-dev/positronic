import type { TuiPluginApi } from "@opencode-ai/plugin/tui"

export const DOCUMENTS = ["agents", "soul", "user"] as const
export type DocumentId = (typeof DOCUMENTS)[number]
export const FILENAMES = { agents: "AGENTS.md", soul: "SOUL.md", user: "USER.md" } as const
export type HarnessDocument = {
  id: DocumentId
  filename: string
  path: string
  exists: boolean
  content: string
  revision: string | null
  editable: boolean
  runtimeLimit: number
  writeLimit: number
}
export class HarnessRequestError extends Error {
  constructor(
    readonly status: number,
    readonly reason: string,
  ) {
    super(
      messages[reason] ??
        (status === 401
          ? "Authentication required"
          : status === 403
            ? messages["operator-required"]
            : "Harness request failed; retain the draft and refresh"),
    )
  }
}
const messages: Record<string, string> = {
  "operator-required": "Read only: editing requires the local host channel",
  revision: "Document changed. Draft retained; press e to reconcile manually",
  path: "Server refused a symlink or non-regular harness path",
  "write-limit": "Write limit exceeded; reduce the draft before saving",
  "too-large": "Document or request exceeds the size limit",
  encoding: "Document must contain valid UTF-8",
  "invalid-input": "Invalid harness document request",
  busy: "Storage is busy. Draft retained; try recovery later",
  io: "Storage failed. Draft retained; try recovery later",
  transport: "Response unavailable. Checking the server; draft retained",
}
async function request(
  api: TuiPluginApi,
  id: DocumentId,
  body?: { content: string; expectedRevision: string | null },
): Promise<HarnessDocument> {
  const response = await api
    .request(
      `/experimental/positronic/agent/harness/${id}`,
      body === undefined
        ? undefined
        : {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
          },
    )
    .catch(() => {
      throw new HarnessRequestError(0, "transport")
    })
  if (!response.ok) {
    const error: unknown = await response.json().catch(() => undefined)
    throw new HarnessRequestError(
      response.status,
      error && typeof error === "object" && "reason" in error && typeof error.reason === "string"
        ? error.reason
        : "unknown",
    )
  }
  return response.json().catch(() => {
    throw new HarnessRequestError(0, "transport")
  })
}
export const readDocument = (api: TuiPluginApi, id: DocumentId) => request(api, id)
export const writeDocument = (api: TuiPluginApi, id: DocumentId, content: string, expectedRevision: string | null) =>
  request(api, id, { content, expectedRevision })
