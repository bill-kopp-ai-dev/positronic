import { IncomingMessage } from "node:http"
import { NodeStream } from "@effect/platform-node"
import { Effect, Schema, Stream } from "effect"
import { HttpServerRequest } from "effect/unstable/http"
import { GlobalAgent, Harness } from "@positronic/global-agent"
import { ServerAuth } from "@/server/auth"
import {
  HarnessInvalid,
  HarnessForbidden,
  HarnessConflict,
  HarnessTooLarge,
  HarnessUnavailable,
  HarnessStorage,
  IdentityUpdateRequest,
} from "../groups/harness"

export function makeHarnessHandlers(globalAgent: GlobalAgent.Interface) {
  return {
    read: Effect.fn("PositronicHttpApi.harnessDocument")(function* (ctx: { params: { document: Harness.DocumentId } }) {
      const document = yield* globalAgent.readHarnessDocument(ctx.params.document).pipe(Effect.mapError(asHarnessError))
      return { ...document, editable: yield* ServerAuth.LocalOperator }
    }),
    write: Effect.fn("PositronicHttpApi.writeHarnessDocument")(function* (ctx: {
      params: { document: Harness.DocumentId }
      request: HttpServerRequest.HttpServerRequest
    }) {
      yield* requireHarnessOperator
      const input = yield* harnessPayload(ctx.request, Harness.WriteInput)
      const document = yield* globalAgent
        .writeHarnessDocument(ctx.params.document, input)
        .pipe(Effect.mapError(asHarnessError))
      return { ...document, editable: true }
    }),
    legacy: Effect.fn("PositronicHttpApi.updateIdentity")(function* (ctx: {
      request: HttpServerRequest.HttpServerRequest
    }) {
      yield* requireHarnessOperator
      const input = yield* harnessPayload(ctx.request, IdentityUpdateRequest)
      return yield* globalAgent.writeSoul(input.soul).pipe(Effect.mapError(asHarnessError))
    }),
  }
}

export function asHarnessError(error: Harness.Error) {
  const input = { reason: error.reason, message: error.message }
  if (["invalid-input", "encoding", "write-limit"].includes(error.reason)) return new HarnessInvalid(input)
  if (error.reason === "revision" || error.reason === "path") return new HarnessConflict(input)
  if (error.reason === "too-large") return new HarnessTooLarge(input)
  if (error.reason === "busy") return new HarnessUnavailable(input)
  return new HarnessStorage(input)
}

export const requireHarnessOperator = Effect.gen(function* () {
  if (!(yield* ServerAuth.LocalOperator)) {
    return yield* new HarnessForbidden({
      reason: "operator-required",
      message: "Harness editing requires the trusted local host channel",
    })
  }
})

// Read the raw request before schema decoding so oversized/malformed private
// content cannot enter schema diagnostics. Bounded even without Content-Length.
export function harnessPayload<S extends Schema.Top & { readonly DecodingServices: never }>(
  request: HttpServerRequest.HttpServerRequest,
  schema: S,
) {
  return Effect.gen(function* () {
    const limit = 6 * Harness.MAX_BYTES + 1024 // JSON escaping plus metadata
    if (Number(request.headers["content-length"]) > limit)
      return yield* new HarnessTooLarge({
        reason: "too-large",
        message: "Harness request body exceeds the transport limit",
      })
    const source = request.source
    // Node's default stream adapter destroys IncomingMessage on early exit,
    // which resets the socket before a 413 can reach the client. Drain without
    // retaining additional bytes after a limit error; other transports use
    // their own cancellation semantics.
    const stream: Stream.Stream<Uint8Array, unknown> =
      source instanceof IncomingMessage
        ? NodeStream.fromReadable<Uint8Array>({ evaluate: () => source, closeOnDone: false })
        : request.stream
    const body = yield* stream.pipe(
      Stream.runFoldEffect(
        () => ({ chunks: [] as Uint8Array[], length: 0 }),
        (bytes, chunk) => {
          if (bytes.length + chunk.length > limit)
            return Effect.fail(
              new HarnessTooLarge({ reason: "too-large", message: "Harness request body exceeds the transport limit" }),
            )
          bytes.chunks.push(chunk)
          bytes.length += chunk.length
          return Effect.succeed(bytes)
        },
      ),
      Effect.mapError((cause) =>
        cause instanceof HarnessTooLarge
          ? cause
          : new HarnessInvalid({ reason: "invalid-input", message: "Unable to read harness request" }),
      ),
      Effect.onExit(() =>
        Effect.sync(() => {
          if (source instanceof IncomingMessage) source.resume()
        }),
      ),
    )
    const buffer = Buffer.concat(body.chunks, body.length)
    const text = yield* Effect.try({
      try: () => new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(buffer),
      catch: () => new HarnessInvalid({ reason: "encoding", message: "Harness request must contain valid UTF-8" }),
    })
    return yield* Schema.decodeUnknownEffect(Schema.fromJsonString(schema))(text).pipe(
      Effect.mapError(
        () =>
          new HarnessInvalid({
            reason: "invalid-input",
            message: "Invalid harness request; content and a valid expectedRevision are required",
          }),
      ),
    )
  })
}
