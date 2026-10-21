import { appendFile, chmod, mkdir, rename, rm, writeFile } from "node:fs/promises"
import { createHash, randomBytes, timingSafeEqual } from "node:crypto"
import { dirname } from "node:path"
import { Context, Effect, Layer, Schema, Semaphore } from "effect"
import { makeGlobalNode } from "@positronic/runtime/app-node"
import { Paths } from "@positronic/projects"
import { auditLogPath, tokenStorePath } from "./paths"

const TokenRecord = Schema.Struct({
  id: Schema.String,
  label: Schema.optional(Schema.String),
  hash: Schema.String,
  createdAt: Schema.String,
  lastUsedAt: Schema.optional(Schema.String),
  revokedAt: Schema.optional(Schema.String),
})

const TokenDocument = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  tokens: Schema.Array(TokenRecord),
})

type TokenRecord = Schema.Schema.Type<typeof TokenRecord>

export class TokenError extends Schema.TaggedErrorClass<TokenError>()("PositronicTokenError", {
  message: Schema.String,
}) {}

export interface TokenSummary {
  readonly id: string
  readonly label?: string
  readonly createdAt: string
  readonly lastUsedAt?: string
  readonly revokedAt?: string
}

export interface CreatedToken extends TokenSummary {
  readonly token: string
}

export interface Interface {
  readonly create: (input?: { readonly label?: string }) => Effect.Effect<CreatedToken, TokenError>
  readonly list: () => Effect.Effect<ReadonlyArray<TokenSummary>, TokenError>
  readonly revoke: (id: string) => Effect.Effect<boolean, TokenError>
  readonly active: () => Effect.Effect<boolean, TokenError>
  readonly authenticate: (input: { readonly token: string; readonly remote?: string }) => Effect.Effect<"allow" | "deny" | "rate_limited", TokenError>
  readonly identify?: (input: { readonly token: string }) => Effect.Effect<string | undefined, TokenError>
}

export class Service extends Context.Service<Service, Interface>()("@positronic/GlobalAgentTokens") {}

export function make(paths: Paths.PositronicPaths): Interface {
  const semaphore = Semaphore.makeUnsafe(1)
  const windows = new Map<string, { startedAt: number; requests: number }>()
  const lockPath = `${tokenStorePath(paths.home)}.lock`

  const withLock = <A>(effect: Effect.Effect<A, TokenError>): Effect.Effect<A, TokenError> =>
    Effect.acquireUseRelease(
      Effect.tryPromise({
        try: async () => {
          await mkdir(dirname(lockPath), { recursive: true, mode: 0o700 })
          for (let attempt = 0; attempt < 100; attempt++) {
            try {
              await mkdir(lockPath, { mode: 0o700 })
              return
            } catch (cause) {
              if (!isAlreadyExists(cause)) throw cause
              await Bun.sleep(10)
            }
          }
          throw new Error("token store is busy")
        },
        catch: (cause) => new TokenError({ message: message(cause) }),
      }),
      // Acquisition must establish its finalizer before a cancelled HTTP read
      // can interrupt authentication and leave the token store locked.
      () => effect,
      () =>
        Effect.tryPromise({
          try: () => rm(lockPath, { recursive: true, force: true }),
          catch: (cause) => new TokenError({ message: message(cause) }),
        }).pipe(Effect.catch(() => Effect.void)),
    )

  const read = (): Effect.Effect<Schema.Schema.Type<typeof TokenDocument>, TokenError> =>
    Effect.gen(function* () {
      const path = tokenStorePath(paths.home)
      const exists = yield* Effect.tryPromise({
        try: () => Bun.file(path).exists(),
        catch: (cause) => new TokenError({ message: message(cause) }),
      })
      if (!exists) return { schemaVersion: 1 as const, tokens: [] }
      const raw = yield* Effect.tryPromise({
        try: () => Bun.file(path).text(),
        catch: (cause) => new TokenError({ message: message(cause) }),
      })
      const decoded = yield* Effect.try({
        try: () => JSON.parse(raw),
        catch: (cause) => new TokenError({ message: `invalid token store: ${message(cause)}` }),
      })
      return yield* Schema.decodeUnknownEffect(TokenDocument)(decoded).pipe(
        Effect.mapError(() => new TokenError({ message: "invalid token store" })),
      )
    })

  const write = (document: Schema.Schema.Type<typeof TokenDocument>): Effect.Effect<void, TokenError> =>
    Effect.tryPromise({
      try: async () => {
        const path = tokenStorePath(paths.home)
        await mkdir(dirname(path), { recursive: true, mode: 0o700 })
        const temporary = `${path}.${randomBytes(8).toString("hex")}.tmp`
        await writeFile(temporary, JSON.stringify(document, null, 2) + "\n", { encoding: "utf8", mode: 0o600 })
        await chmod(temporary, 0o600)
        await rename(temporary, path)
      },
      catch: (cause) => new TokenError({ message: message(cause) }),
    })

  const audit = (input: { readonly action: "allow" | "deny"; readonly tokenID?: string; readonly remote?: string; readonly reason?: string }) =>
    Effect.tryPromise({
      try: async () => {
        const path = auditLogPath(paths.home)
        await mkdir(dirname(path), { recursive: true, mode: 0o700 })
        await appendFile(
          path,
          JSON.stringify({
            ts: new Date().toISOString(),
            level: "info",
            permission: "agent.remote.access",
            pattern: "bearer",
            action: input.action,
            scope: "global",
            ...(input.tokenID ? { tokenID: input.tokenID } : {}),
            ...(input.remote ? { remote: input.remote } : {}),
            ...(input.reason ? { reason: input.reason } : {}),
          }) + "\n",
          { encoding: "utf8", mode: 0o600 },
        )
      },
      catch: (cause) => new TokenError({ message: message(cause) }),
    })

  return {
    create: Effect.fn("GlobalAgentTokens.create")(function* (input) {
      const label = input?.label?.trim()
      if (label !== undefined && (label.length === 0 || label.length > 120)) {
        return yield* new TokenError({ message: "token label must contain 1 to 120 characters" })
      }
      const token = `ptok_${randomBytes(32).toString("base64url")}`
      const record: TokenRecord = {
        id: randomBytes(12).toString("hex"),
        ...(label ? { label } : {}),
        hash: hash(token),
        createdAt: new Date().toISOString(),
      }
      yield* semaphore.withPermits(1)(withLock(
        read().pipe(
          Effect.flatMap((document) => write({ ...document, tokens: [...document.tokens, record] })),
        ),
      ))
      return { id: record.id, ...(record.label ? { label: record.label } : {}), createdAt: record.createdAt, token }
    }),
    list: Effect.fn("GlobalAgentTokens.list")(function* () {
      const document = yield* semaphore.withPermits(1)(read())
      return document.tokens.map(summary)
    }),
    revoke: Effect.fn("GlobalAgentTokens.revoke")(function* (id) {
      if (!id) return yield* new TokenError({ message: "token ID must not be empty" })
      return yield* semaphore.withPermits(1)(withLock(
        read().pipe(
          Effect.flatMap((document) => {
            const found = document.tokens.find((item) => item.id === id && item.revokedAt === undefined)
            if (!found) return Effect.succeed(false)
            const revokedAt = new Date().toISOString()
            return write({
              ...document,
              tokens: document.tokens.map((item) => (item.id === id ? { ...item, revokedAt } : item)),
            }).pipe(Effect.as(true))
          }),
        ),
      ))
    }),
    active: Effect.fn("GlobalAgentTokens.active")(function* () {
      const document = yield* semaphore.withPermits(1)(read())
      return document.tokens.some((item) => item.revokedAt === undefined)
    }),
    authenticate: Effect.fn("GlobalAgentTokens.authenticate")(function* (input) {
      return yield* semaphore.withPermits(1)(withLock(
        Effect.gen(function* () {
          const now = Date.now()
          const document = yield* read()
          const found = document.tokens.find((item) => item.revokedAt === undefined && equalHash(item.hash, hash(input.token)))
          if (!found) {
            yield* audit({ action: "deny", remote: input.remote, reason: "invalid_token" })
            return "deny" as const
          }
          const previous = windows.get(found.id)
          const window = !previous || now - previous.startedAt >= 60_000 ? { startedAt: now, requests: 0 } : previous
          window.requests += 1
          windows.set(found.id, window)
          if (window.requests > 120) {
            yield* audit({ action: "deny", tokenID: found.id, remote: input.remote, reason: "rate_limited" })
            return "rate_limited" as const
          }
          const lastUsedAt = new Date().toISOString()
          yield* write({
            ...document,
            tokens: document.tokens.map((item) => (item.id === found.id ? { ...item, lastUsedAt } : item)),
          })
          yield* audit({ action: "allow", tokenID: found.id, remote: input.remote })
          return "allow" as const
        }),
      ))
    }),
    identify: Effect.fn("GlobalAgentTokens.identify")(function* (input) {
      const document = yield* semaphore.withPermits(1)(read())
      return document.tokens.find((item) => item.revokedAt === undefined && equalHash(item.hash, hash(input.token)))?.id
    }),
  }
}

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex")
}

function equalHash(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left)
  const rightBuffer = Buffer.from(right)
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer)
}

function summary(token: TokenRecord): TokenSummary {
  return {
    id: token.id,
    ...(token.label ? { label: token.label } : {}),
    createdAt: token.createdAt,
    ...(token.lastUsedAt ? { lastUsedAt: token.lastUsedAt } : {}),
    ...(token.revokedAt ? { revokedAt: token.revokedAt } : {}),
  }
}

function message(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

function isAlreadyExists(cause: unknown): boolean {
  return typeof cause === "object" && cause !== null && "code" in cause && cause.code === "EEXIST"
}

export const makeLayer = (paths: Paths.PositronicPaths) => Layer.succeed(Service, make(paths))

export const layer = makeLayer(Paths.resolvePositronicPaths())

export const node = makeGlobalNode({ service: Service, layer, deps: [] })

export * as Tokens from "./tokens"
