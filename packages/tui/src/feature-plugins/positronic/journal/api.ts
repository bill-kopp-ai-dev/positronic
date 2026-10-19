import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
// Import schemas directly: the package entrypoint also exports server services.
import { Note } from "@positronic/journal/note"
import { Schema } from "effect"

export const PAGE_SIZE = 50
export type Detail = Schema.Schema.Type<typeof Note.Detail>

export class JournalRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly reason?: string,
  ) {
    super(code)
  }
}

export const REQUEST_TIMEOUT_MS = 15_000

async function read<T>(
  api: TuiPluginApi,
  path: string,
  signal: AbortSignal,
  decode: (value: unknown) => T,
  init?: RequestInit,
) {
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)])
  const response = await api.request(path, { ...init, signal: deadline })
  const reader = response.body?.getReader()
  const chunks: Uint8Array[] = []
  let bytes = 0
  if (reader) {
    while (true) {
      const chunk = await reader.read()
      if (deadline.aborted) {
        await reader.cancel()
        deadline.throwIfAborted()
      }
      if (chunk.done) break
      bytes += chunk.value.byteLength
      if (bytes > Note.LIMITS.responseBytes) {
        await reader.cancel()
        throw new JournalRequestError(502, "response-limit")
      }
      chunks.push(chunk.value)
    }
  }
  const buffer = new Uint8Array(bytes)
  let offset = 0
  for (const chunk of chunks) {
    buffer.set(chunk, offset)
    offset += chunk.byteLength
  }
  const value: unknown = await Promise.resolve()
    .then(() => JSON.parse(new TextDecoder().decode(buffer)))
    .catch(() => undefined)
  if (!response.ok) {
    const fields = typeof value === "object" && value !== null ? value : {}
    throw new JournalRequestError(
      response.status,
      "code" in fields && typeof fields.code === "string" ? fields.code : "request-failed",
      "reason" in fields && typeof fields.reason === "string" ? fields.reason : undefined,
    )
  }
  return Promise.resolve()
    .then(() => decode(value))
    .catch(() => {
      // Never render schema errors containing private response data.
      throw new JournalRequestError(502, "invalid-response")
    })
}

const journalRoot = (target: string) => `/experimental/positronic/journal/${encodeURIComponent(target)}`
const root = (target: string) => `${journalRoot(target)}/notes`

export const journalApi = {
  list(api: TuiPluginApi, target: string, filter: Note.Filter, signal: AbortSignal) {
    const query = new URLSearchParams({ limit: String(PAGE_SIZE) })
    for (const [key, value] of Object.entries(filter)) {
      if (value !== undefined && key !== "limit") query.set(key, String(value))
    }
    return read(api, `${root(target)}${filter.text ? "/search" : ""}?${query}`, signal, (value) => {
      const page = Schema.decodeUnknownSync(Note.Page)(value)
      if (
        page.items.length > PAGE_SIZE ||
        new Set(page.items.map((item) => item.noteId)).size !== page.items.length ||
        (page.nextCursor?.length ?? 0) > 1024 ||
        !Number.isSafeInteger(page.total) ||
        page.total < page.items.length
      )
        throw new Error("Invalid journal page")
      if (filter.cursor && page.nextCursor === filter.cursor) throw new Error("Repeated journal cursor")
      return page
    })
  },
  handle(api: TuiPluginApi, target: string, signal: AbortSignal) {
    return read(api, `${journalRoot(target)}/requests`, signal, Schema.decodeUnknownSync(Note.Handle), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    })
  },
  mutate(api: TuiPluginApi, target: string, noteId: string, action: string, payload: unknown, signal: AbortSignal) {
    // Only controller-owned paths are accepted; review suggestions never reach this dispatcher.
    if (
      !["protection", "lifecycle", "reviews", "archive", "restore"].includes(action) &&
      !/^reviews\/review-[a-f0-9]{64}\/resolve$/.test(action)
    )
      throw new Error("Unsupported journal action")
    return read(
      api,
      `${root(target)}/${encodeURIComponent(noteId)}/${action}`,
      signal,
      (value) => {
        const result = Schema.decodeUnknownSync(Note.Mutation)(value)
        if (result.noteId !== noteId) throw new Error("Invalid mutation identity")
        return result
      },
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) },
    )
  },
  operation(api: TuiPluginApi, target: string, requestId: string, signal: AbortSignal) {
    return read(
      api,
      `${journalRoot(target)}/operations?${new URLSearchParams({ requestId })}`,
      signal,
      Schema.decodeUnknownSync(Note.Mutation),
    )
  },
  history(api: TuiPluginApi, target: string, noteId: string, cursor: string | undefined, signal: AbortSignal) {
    const query = new URLSearchParams({ limit: "20", ...(cursor ? { cursor } : {}) })
    return read(
      api,
      `${root(target)}/${encodeURIComponent(noteId)}/history?${query}`,
      signal,
      Schema.decodeUnknownSync(Note.History),
    )
  },
  stats(api: TuiPluginApi, target: string, signal: AbortSignal) {
    return read(api, `${journalRoot(target)}/storage`, signal, Schema.decodeUnknownSync(Note.StorageStats))
  },
  aging(api: TuiPluginApi, target: string, signal: AbortSignal) {
    return read(api, `${journalRoot(target)}/aging-candidates`, signal, (value) => {
      const result = Schema.decodeUnknownSync(Note.AgingCandidates)(value)
      if (result.items.length > Note.LIMITS.notes || result.protectedSpared.length > Note.LIMITS.notes)
        throw new Error("Invalid candidates")
      return result
    })
  },
  detail(api: TuiPluginApi, target: string, noteId: string, signal: AbortSignal) {
    return read(api, `${root(target)}/${encodeURIComponent(noteId)}`, signal, (value) => {
      const detail = Schema.decodeUnknownSync(Note.Detail)(value)
      if (detail.summary.noteId !== noteId || !detail.effectiveRights.read) throw new Error("Invalid journal detail")
      return detail
    })
  },
}
