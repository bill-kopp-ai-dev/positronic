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

async function read<T>(api: TuiPluginApi, path: string, signal: AbortSignal, decode: (value: unknown) => T) {
  const response = await api.request(path, { signal })
  const reader = response.body?.getReader()
  const chunks: Uint8Array[] = []
  let bytes = 0
  if (reader) {
    while (true) {
      const chunk = await reader.read()
      if (signal.aborted) {
        await reader.cancel()
        signal.throwIfAborted()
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

const root = (target: string) => `/experimental/positronic/journal/${encodeURIComponent(target)}/notes`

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
  detail(api: TuiPluginApi, target: string, noteId: string, signal: AbortSignal) {
    return read(api, `${root(target)}/${encodeURIComponent(noteId)}`, signal, (value) => {
      const detail = Schema.decodeUnknownSync(Note.Detail)(value)
      if (detail.summary.noteId !== noteId || !detail.effectiveRights.read) throw new Error("Invalid journal detail")
      return detail
    })
  },
}
