export * as ToolOutputStore from "./tool-output-store"

import path from "path"
import { Context, Duration, Effect, Layer, Option, Schedule, Schema } from "effect"
import { Config } from "./config"
import { FSUtil } from "./fs-util"
import { Global } from "./global"
import { makeGlobalNode, makeLocationNode } from "./effect/app-node"
import { SessionSchema } from "./session/schema"
import { Identifier } from "./util/identifier"
import type { ToolOutput } from "@opencode-ai/llm"

export const MAX_LINES = 2_000
export const MAX_BYTES = 50 * 1024
export const MAX_STRUCTURED_BYTES = 64 * 1024
export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024
export const MAX_STORED_BYTES = 8 * 1024 * 1024
export const RETENTION = Duration.days(7)

export const MANAGED_DIRECTORY = "tool-output"

export interface Limits {
  readonly maxLines: number
  readonly maxBytes: number
  readonly maxStructuredBytes: number
  readonly maxAttachmentBytes: number
  readonly maxStoredBytes: number
}

export interface BoundInput {
  readonly sessionID: SessionSchema.ID
  readonly toolCallID: string
  readonly output: ToolOutput
}

export interface BoundResult {
  readonly output: ToolOutput
  readonly outputPaths: ReadonlyArray<string>
}

/** Managed output a producer streams into, keeping only a bounded preview in memory. */
export interface Writer {
  /** Path of the managed file, once the output outgrew the preview budget. */
  readonly path: string | undefined
  /** Append one chunk. The effect completes when the bytes are persisted, so the producer stays under backpressure. */
  readonly append: (chunk: string | Uint8Array) => Effect.Effect<void, Error>
  /** Complete the managed file and return its reference and bounded preview. */
  readonly finish: () => Effect.Effect<Stored, Error>
  /** Remove the partial managed file. */
  readonly discard: () => Effect.Effect<void>
}

export interface Stored {
  /** Managed file holding the complete output, when it outgrew the preview budget. */
  readonly path: string | undefined
  readonly bytes: number
  readonly lines: number
  readonly truncated: boolean
  readonly preview: string
}

export interface OpenInput {
  readonly sessionID: SessionSchema.ID
  readonly toolCallID: string
  /** Bytes and lines the producer adds to the text after the preview, kept out of the preview budget. */
  readonly reserve?: { readonly bytes?: number; readonly lines?: number }
}

/** A managed file that holds a complete payload. */
export interface Spilled extends Stored {
  readonly path: string
}

export class StorageError extends Schema.TaggedErrorClass<StorageError>()("ToolOutputStore.StorageError", {
  operation: Schema.Literals(["encode", "write"]),
  cause: Schema.Defect(),
}) {
  override get message() {
    const detail = this.cause instanceof Error ? this.cause.message : String(this.cause)
    return `Failed to ${this.operation} tool output${detail ? `: ${detail}` : ""}`
  }
}

export type Error = StorageError

export interface Interface {
  readonly limits: () => Effect.Effect<Limits>
  /** Open a managed output for incremental writes. The partial file is removed when it fails or is cancelled. */
  readonly open: (input: OpenInput) => Effect.Effect<Writer, Error>
  readonly bound: (input: BoundInput) => Effect.Effect<BoundResult, Error>
  readonly cleanup: () => Effect.Effect<void>
}

export class Service extends Context.Service<Service, Interface>()("@opencode/v2/ToolOutputStore") {}

const encoder = new TextEncoder()

const byteLength = (value: string) => Buffer.byteLength(value, "utf-8")

const lineCount = (text: string) => {
  let count = 1
  const bytes = Buffer.from(text, "utf-8")
  for (const byte of bytes) if (byte === 10) count++
  return count
}

/** Keep the first lines of a text and cut it on a byte boundary. */
const headLines = (text: string, maximumLines: number, maximumBytes: number) => {
  const lines = text.split("\n")
  const kept = lines.slice(0, Math.max(1, maximumLines)).join("\n")
  return Buffer.from(kept, "utf-8").subarray(0, maximumBytes).toString("utf-8")
}

/** Keep the last lines of a text and cut it on a byte boundary. */
const tailLines = (text: string, maximumLines: number, maximumBytes: number) => {
  const lines = text.split("\n")
  const kept = lines.slice(Math.max(0, lines.length - Math.max(1, maximumLines))).join("\n")
  const bytes = Buffer.from(kept, "utf-8")
  return bytes.subarray(Math.max(0, bytes.length - maximumBytes)).toString("utf-8")
}

/**
 * Bounded view of a text stream: the head, a rolling tail of bytes, and the
 * line and byte counters. The full content is never held in memory, so a
 * preview never costs more than the budget allows.
 */
class Preview {
  private head: Buffer = Buffer.alloc(0)
  private readonly tail: Buffer[] = []
  private tailBytes = 0
  private tailPartial = false
  private total = 0
  private newlines = 0

  constructor(
    private readonly maximumBytes: number,
    private readonly maximumLines: number,
  ) {}

  push(chunk: Uint8Array) {
    this.total += chunk.length
    for (const byte of chunk) if (byte === 10) this.newlines++
    if (this.head.length < this.maximumBytes)
      this.head = Buffer.concat([this.head, chunk.subarray(0, this.maximumBytes - this.head.length)])
    this.tail.push(Buffer.from(chunk))
    this.tailBytes += chunk.length
    while (this.tailBytes > this.maximumBytes && this.tail.length > 1) {
      const dropped = this.tail.shift()
      if (!dropped) break
      this.tailBytes -= dropped.length
      this.tailPartial = this.tailPartial || dropped[dropped.length - 1] !== 10
    }
    if (this.tailBytes > this.maximumBytes && this.tail.length === 1) {
      const only = this.tail[0]!
      this.tail[0] = only.subarray(only.length - this.maximumBytes)
      this.tailPartial = this.tailPartial || only[only.length - this.maximumBytes - 1] !== 10
      this.tailBytes = this.maximumBytes
    }
  }

  get bytes() {
    return this.total
  }

  get lines() {
    return this.newlines + 1
  }

  /** Bounded preview of the stream, with the managed reference when it does not fit. */
  render(marker: string) {
    if (this.total <= this.maximumBytes && this.lines <= this.maximumLines) return this.head.toString("utf-8")
    const separator = `\n\n${marker}\n\n`
    const budget = Math.max(0, this.maximumBytes - byteLength(separator))
    const head = headLines(this.head.toString("utf-8"), Math.ceil(this.maximumLines / 2), Math.ceil(budget / 2))
    const tail = tailLines(this.tailText(), Math.floor(this.maximumLines / 2), Math.floor(budget / 2))
    return `${head}${separator}${tail}`
  }

  private tailText() {
    const text = Buffer.concat(this.tail).toString("utf-8")
    if (!this.tailPartial) return text
    const index = text.indexOf("\n")
    return index < 0 ? "" : text.slice(index + 1)
  }
}

const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const fs = yield* FSUtil.Service
    const global = yield* Global.Service
    const config = yield* Effect.serviceOption(Config.Service)
    const directory = path.join(global.data, MANAGED_DIRECTORY)
    /** Managed paths opened by producers, keyed by tool call, so settlement can report them. */
    const tracked = new Map<string, string[]>()

    /** Track one managed path. The map is bounded: a call that never settles cannot grow it without limit. */
    const track = (toolCallID: string, file: string) => {
      tracked.set(toolCallID, [...(tracked.get(toolCallID) ?? []), file])
      while (tracked.size > 256) {
        const oldest = tracked.keys().next()
        if (oldest.done) break
        tracked.delete(oldest.value)
      }
    }

    const limits = Effect.fn("ToolOutputStore.limits")(function* () {
      if (Option.isNone(config)) return defaultLimits
      const entries = yield* config.value.entries().pipe(Effect.catch(() => Effect.succeed([] as Config.Entry[])))
      const configured = Object.assign(
        {},
        ...entries.flatMap((entry) => (entry.type === "document" ? [entry.info.tool_output ?? {}] : [])),
      )
      return {
        maxLines: configured.max_lines ?? MAX_LINES,
        maxBytes: configured.max_bytes ?? MAX_BYTES,
        maxStructuredBytes: configured.max_structured_bytes ?? MAX_STRUCTURED_BYTES,
        maxAttachmentBytes: configured.max_attachment_bytes ?? MAX_ATTACHMENT_BYTES,
        maxStoredBytes: configured.max_stored_bytes ?? MAX_STORED_BYTES,
      }
    })

    const ensureDirectory = Effect.fn("ToolOutputStore.ensureDirectory")(function* () {
      yield* fs.ensureDir(directory).pipe(Effect.mapError((cause) => new StorageError({ operation: "write", cause })))
    })

    /** Write one payload into managed storage and return its bounded preview. */
    const spill = Effect.fn("ToolOutputStore.spill")(function* (content: string | Uint8Array, outputLimits: Limits) {
      const file = path.join(directory, `tool_${Identifier.ascending()}`)
      const preview = new Preview(outputLimits.maxBytes, outputLimits.maxLines)
      const data = typeof content === "string" ? encoder.encode(content) : content
      const kept = data.length > outputLimits.maxStoredBytes ? data.slice(0, outputLimits.maxStoredBytes) : data
      yield* ensureDirectory()
      yield* fs
        .writeFile(file, kept, { flag: "wx" })
        .pipe(Effect.mapError((cause) => new StorageError({ operation: "write", cause })))
      preview.push(kept)
      return {
        path: file,
        bytes: kept.length,
        lines: preview.lines,
        truncated: kept.length < data.length,
        preview: preview.render(
          `... output truncated; full output saved to ${file} (${data.length} bytes) ...`,
        ),
      } satisfies Spilled
    })

    const open = Effect.fn("ToolOutputStore.open")(function* (input: OpenInput) {
      const outputLimits = yield* limits()
      const previewBytes = Math.max(1_024, outputLimits.maxBytes - (input.reserve?.bytes ?? 0))
      const previewLines = Math.max(1, outputLimits.maxLines - (input.reserve?.lines ?? 0))
      const preview = new Preview(previewBytes, previewLines)
      /** Bytes held in memory until the output outgrows the preview budget. */
      const pending: Uint8Array[] = []
      let file: string | undefined
      let bytes = 0
      let truncated = false
      let closed = false

      const write = (target: string, data: Uint8Array, flag: "wx" | "a") =>
        fs
          .writeFile(target, data, { flag })
          .pipe(Effect.mapError((cause) => new StorageError({ operation: "write", cause })))

      const append = (chunk: string | Uint8Array): Effect.Effect<void, StorageError> =>
        Effect.suspend(() => {
          if (closed) return Effect.void
          const data = typeof chunk === "string" ? encoder.encode(chunk) : chunk
          if (data.length === 0) return Effect.void
          const remaining = outputLimits.maxStoredBytes - bytes
          if (remaining <= 0) {
            truncated = true
            return Effect.void
          }
          const kept = data.length > remaining ? data.slice(0, remaining) : data
          if (kept.length < data.length) truncated = true
          bytes += kept.length
          preview.push(kept)
          if (file) return write(file, kept, "a")
          pending.push(kept)
          if (preview.bytes <= previewBytes && preview.lines <= previewLines) return Effect.void
          // The output outgrew the preview budget: keep it in managed storage and
          // let the producer keep streaming into the file.
          const target = path.join(directory, `tool_${Identifier.ascending()}`)
          const prefix = Buffer.concat(pending.map((chunk) => Buffer.from(chunk)))
          pending.length = 0
          file = target
          track(input.toolCallID, target)
          return Effect.gen(function* () {
            yield* ensureDirectory()
            yield* write(target, prefix, "wx")
          })
        })

      const discard = Effect.fn("ToolOutputStore.discard")(function* () {
        if (closed) return
        closed = true
        if (!file) return
        tracked.set(
          input.toolCallID,
          (tracked.get(input.toolCallID) ?? []).filter((path) => path !== file),
        )
        yield* fs.remove(file, { force: true }).pipe(Effect.catch(() => Effect.void))
      })

      const finish = Effect.fn("ToolOutputStore.finish")(function* () {
        if (!closed) closed = true
        return {
          path: file,
          bytes,
          lines: preview.lines,
          truncated,
          preview: preview.render(
            file
              ? `... output truncated; full output saved to ${file} (${bytes} bytes) ...`
              : `... output truncated (${bytes} bytes) ...`,
          ),
        } satisfies Stored
      })

      return {
        get path() {
          return file
        },
        append,
        finish,
        discard,
      }
    })

    const takeTracked = (toolCallID: string) => {
      const paths = tracked.get(toolCallID) ?? []
      tracked.delete(toolCallID)
      return paths
    }
    const structuredText = (structured: unknown) =>
      Effect.try({
        try: () => JSON.stringify(structured, null, 2) ?? String(structured),
        catch: (cause) => new StorageError({ operation: "encode", cause }),
      })

    /** Base64 payload of a data URI, measured without decoding it. */
    const attachmentPayload = (uri: string) => {
      const marker = ";base64,"
      const index = uri.indexOf(marker)
      if (!uri.startsWith("data:") || index < 0) return undefined
      return uri.slice(index + marker.length)
    }

    const bound = Effect.fn("ToolOutputStore.bound")(function* (input: BoundInput) {
      const outputLimits = yield* limits()
      const paths = takeTracked(input.toolCallID)
      const text = input.output.content.filter((item) => item.type === "text")
      const media = input.output.content.filter((item) => item.type === "file")
      const encoded = yield* structuredText(input.output.structured).pipe(Effect.option)
      const encodedText = Option.getOrUndefined(encoded)
      const onlyStructured = input.output.content.length === 0
      if (onlyStructured && encodedText === undefined)
        return yield* Effect.fail(new StorageError({ operation: "encode", cause: "structured output is not encodable" }))

      const contextual = onlyStructured ? (encodedText ?? "") : text.map((item) => item.text).join("")
      const textFits = lineCount(contextual) <= outputLimits.maxLines && byteLength(contextual) <= outputLimits.maxBytes
      const structuredFits = encodedText === undefined || byteLength(encodedText) <= outputLimits.maxStructuredBytes
      const oversized = media.filter((item) => {
        const payload = attachmentPayload(item.uri)
        return payload !== undefined && payload.length > outputLimits.maxAttachmentBytes
      })

      if (textFits && structuredFits && oversized.length === 0)
        return {
          output: input.output,
          outputPaths: paths,
        }

      const content: Array<ToolOutput["content"][number]> = []
      let structured: ToolOutput["structured"] = input.output.structured
      let structuredFile: Spilled | undefined

      if (textFits) content.push(...text)
      else {
        const stored = yield* spill(contextual, outputLimits)
        paths.push(stored.path)
        content.push({ type: "text" as const, text: stored.preview })
        if (onlyStructured && !structuredFits) structuredFile = stored
      }

      for (const item of media) {
        if (!oversized.includes(item)) {
          content.push(item)
          continue
        }
        const payload = attachmentPayload(item.uri) ?? ""
        const bytes = Buffer.from(payload, "base64")
        const stored = yield* spill(bytes, outputLimits)
        paths.push(stored.path)
        content.push({
          type: "text" as const,
          text: `... attachment not included; full content saved to ${stored.path} (${item.mime}, ${item.name ?? "unnamed"}, ${bytes.length} bytes) ...`,
        })
      }

      if (!structuredFits) {
        const stored = structuredFile ?? (yield* spill(encodedText ?? "", outputLimits))
        if (!structuredFile) paths.push(stored.path)
        structured = {
          truncated: true,
          bytes: byteLength(encodedText ?? ""),
          reference: stored.path,
          preview: stored.preview,
        }
      }

      return {
        output: { structured, content },
        outputPaths: paths,
      }
    })

    const cleanup = Effect.fn("ToolOutputStore.cleanup")(function* () {
      const entries = yield* fs.readDirectory(directory).pipe(Effect.catch(() => Effect.succeed([])))
      const cutoff = Date.now() - Duration.toMillis(RETENTION)
      for (const entry of entries) {
        if (!entry.startsWith("tool_")) continue
        const file = path.join(directory, entry)
        const info = yield* fs.stat(file).pipe(Effect.catch(() => Effect.void))
        const modified = info?.mtime.pipe(
          Option.map((date) => date.getTime()),
          Option.getOrElse(() => 0),
        )
        if (modified !== undefined && modified < cutoff) yield* fs.remove(file).pipe(Effect.catch(() => Effect.void))
      }
    })

    return Service.of({ limits, open, bound, cleanup })
  }),
)

const defaultLimits: Limits = {
  maxLines: MAX_LINES,
  maxBytes: MAX_BYTES,
  maxStructuredBytes: MAX_STRUCTURED_BYTES,
  maxAttachmentBytes: MAX_ATTACHMENT_BYTES,
  maxStoredBytes: MAX_STORED_BYTES,
}

export const node = makeLocationNode({ service: Service, layer, deps: [FSUtil.node, Global.node, Config.node] })

export const nodeWithoutConfig = makeLocationNode({ service: Service, layer, deps: [FSUtil.node, Global.node] })

/** Runs retention scanning once globally rather than once per active Location. */
export const cleanupLayer = Layer.effectDiscard(
  Effect.gen(function* () {
    const store = yield* Service
    yield* store.cleanup().pipe(Effect.repeat(Schedule.spaced(Duration.hours(1))), Effect.forkScoped)
  }),
)

export const cleanupNode = makeGlobalNode({
  name: "tool-output-cleanup",
  layer: Layer.merge(layer, cleanupLayer.pipe(Layer.provide(layer))),
  deps: [FSUtil.node, Global.node],
})
