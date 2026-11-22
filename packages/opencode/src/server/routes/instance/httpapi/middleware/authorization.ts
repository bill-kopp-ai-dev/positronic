import { ServerAuth } from "@/server/auth"
import { Tokens } from "@positronic/global-agent"
import { UnauthorizedError } from "@opencode-ai/protocol/errors"
import { Authorization as ServerAuthorization } from "@opencode-ai/protocol/middleware/authorization"
import { Effect, Encoding, Layer, Redacted } from "effect"
import { HttpEffect, HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/unstable/http"
import { HttpApiError, HttpApiMiddleware } from "effect/unstable/httpapi"
import { hasPtyConnectTicketURL } from "@/server/shared/pty-ticket"
import { isPublicUIPath } from "@/server/shared/public-ui"
import { Paths } from "@positronic/projects"
import { randomBytes, timingSafeEqual } from "node:crypto"
import { mkdir, writeFile, stat } from "node:fs/promises"
import { dirname, join } from "node:path"
export { ServerAuthorization }

export async function ensureMcpOperatorToken(): Promise<string> {
  const file = join(Paths.resolvePositronicPaths().home, "mcp", "operator.token")
  if (!(await Bun.file(file).exists())) {
    await mkdir(dirname(file), { recursive: true, mode: 0o700 })
    await writeFile(file, randomBytes(32).toString("hex") + "\n", { mode: 0o600, flag: "wx" }).catch((cause: NodeJS.ErrnoException) => {
      if (cause.code !== "EEXIST") throw cause
    })
  }
  const metadata = await stat(file)
  if (!metadata.isFile() || (metadata.mode & 0o077) !== 0 || metadata.uid !== process.getuid?.()) {
    throw new Error("MCP operator credential must be a private file owned by this user")
  }
  const token = (await Bun.file(file).text()).trim()
  if (!/^[a-f0-9]{64}$/.test(token)) throw new Error("MCP operator credential has invalid format")
  return token
}

export function requireMcpOperator() {
  return Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest
    const supplied = request.headers["x-positronic-operator"]
    const expected = yield* Effect.tryPromise({
      try: ensureMcpOperatorToken,
      catch: () => new HttpApiError.InternalServerError({}),
    })
    const left = Buffer.from(supplied ?? "")
    const right = Buffer.from(expected)
    if (left.length !== right.length || !timingSafeEqual(left, right)) return yield* new HttpApiError.Unauthorized({})
  })
}

// An attached TUI is not the in-process local operator. It proves the same
// HOME by presenting the operator token. Callers without that header still
// need the placement check.
export function requireAttachedMeasureOperator() {
  return Effect.gen(function* () {
    if (yield* ServerAuth.LocalOperator) return "local" as const
    const request = yield* HttpServerRequest.HttpServerRequest
    if (request.headers["x-positronic-operator"] !== undefined) {
      yield* requireMcpOperator()
      return "operator" as const
    }
    return "placement" as const
  })
}

const AUTH_TOKEN_QUERY = "auth_token"
const UNAUTHORIZED = 401
const WWW_AUTHENTICATE = 'Basic realm="Secure Area", Bearer'

// Avoid HttpApiSecurity alternatives here: Effect security middleware wraps the
// full handler, so a downstream failure can make the next auth alternative run
// and remap an authorized NotFound into Unauthorized.
export class Authorization extends HttpApiMiddleware.Service<Authorization>()(
  "@opencode/ExperimentalHttpApiAuthorization",
  {
    error: HttpApiError.UnauthorizedNoContent,
  },
) {}

export class PtyConnectAuthorization extends HttpApiMiddleware.Service<PtyConnectAuthorization>()(
  "@opencode/ExperimentalHttpApiPtyConnectAuthorization",
  {
    error: HttpApiError.UnauthorizedNoContent,
  },
) {}

function emptyCredential() {
  return {
    username: "",
    password: Redacted.make(""),
  }
}

function decodeCredential(input: string) {
  return Effect.fromResult(Encoding.decodeBase64String(input)).pipe(
    Effect.match({
      onFailure: emptyCredential,
      onSuccess: (header) => {
        const separator = header.indexOf(":")
        if (separator === -1) return emptyCredential()
        return {
          username: header.slice(0, separator),
          password: Redacted.make(header.slice(separator + 1)),
        }
      },
    }),
  )
}

function credentialFromRequest(request: HttpServerRequest.HttpServerRequest) {
  return credentialFromURL(new URL(request.url, "http://localhost"), request)
}

function credentialFromURL(url: URL, request: HttpServerRequest.HttpServerRequest) {
  const token = url.searchParams.get(AUTH_TOKEN_QUERY)
  if (token) return decodeCredential(token)
  const match = /^Basic\s+(.+)$/i.exec(request.headers.authorization ?? "")
  if (match) return decodeCredential(match[1])
  return Effect.succeed(emptyCredential())
}

function bearerFromRequest(request: HttpServerRequest.HttpServerRequest): string | undefined {
  const match = /^Bearer\s+(.+)$/i.exec(request.headers.authorization ?? "")
  return match?.[1]
}

function unauthorized() {
  return Effect.gen(function* () {
    yield* HttpEffect.appendPreResponseHandler((_request, response) =>
      Effect.succeed(HttpServerResponse.setHeader(response, "www-authenticate", WWW_AUTHENTICATE)),
    )
    return yield* new HttpApiError.Unauthorized({})
  })
}

function authorize<A, E, R>(
  effect: Effect.Effect<A, E, R>,
  request: HttpServerRequest.HttpServerRequest,
  credential: ServerAuth.DecodedCredentials,
  config: ServerAuth.Info,
  tokens: Tokens.Interface,
) {
  return Effect.gen(function* () {
    if (yield* ServerAuth.LocalOperator) return yield* effect
    if (new URL(request.url, "http://localhost").pathname === "/experimental/positronic/mcp/managed/command") {
      const supplied = request.headers["x-positronic-operator"]
      if (!supplied) return yield* unauthorized()
      const expected = yield* Effect.tryPromise({ try: ensureMcpOperatorToken, catch: () => new HttpApiError.Unauthorized({}) })
      const left = Buffer.from(supplied)
      const right = Buffer.from(expected)
      if (left.length === right.length && timingSafeEqual(left, right)) return yield* effect
      return yield* unauthorized()
    }
    const bearer = bearerFromRequest(request)
    if (bearer) {
      const status = yield* tokens.authenticate({ token: bearer }).pipe(Effect.catch(() => Effect.succeed("deny" as const)))
      if (status === "allow") return yield* effect
      return yield* unauthorized()
    }
    if (ServerAuth.required(config) && ServerAuth.authorized(credential, config)) return yield* effect
    const hasTokens = yield* tokens.active().pipe(Effect.catch(() => Effect.succeed(true)))
    if (!ServerAuth.required(config) && !hasTokens) return yield* effect
    return yield* unauthorized()
  })
}

function validateRawCredential<A, E, R>(
  effect: Effect.Effect<A, E, R>,
  request: HttpServerRequest.HttpServerRequest,
  credential: ServerAuth.DecodedCredentials,
  config: ServerAuth.Info,
  tokens: Tokens.Interface,
) {
  return Effect.gen(function* () {
    if (yield* ServerAuth.LocalOperator) return yield* effect
    const bearer = bearerFromRequest(request)
    if (bearer) {
      const status = yield* tokens.authenticate({ token: bearer }).pipe(Effect.catch(() => Effect.succeed("deny" as const)))
      if (status === "allow") return yield* effect
      return HttpServerResponse.empty({ status: UNAUTHORIZED, headers: { "www-authenticate": WWW_AUTHENTICATE } })
    }
    if (ServerAuth.required(config) && ServerAuth.authorized(credential, config)) return yield* effect
    const hasTokens = yield* tokens.active().pipe(Effect.catch(() => Effect.succeed(true)))
    if (!ServerAuth.required(config) && !hasTokens) return yield* effect
    return HttpServerResponse.empty({ status: UNAUTHORIZED, headers: { "www-authenticate": WWW_AUTHENTICATE } })
  })
}

export const authorizationRouterMiddleware = HttpRouter.middleware()(
  Effect.gen(function* () {
    const config = yield* ServerAuth.Config
    const tokens = yield* Tokens.Service

    return (effect) =>
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest
        const url = new URL(request.url, "http://localhost")
        if (isPublicUIPath(request.method, url.pathname)) return yield* effect
        return yield* credentialFromURL(url, request).pipe(
          Effect.flatMap((credential) => validateRawCredential(effect, request, credential, config, tokens)),
        )
      })
  }),
)

export const authorizationLayer = Layer.effect(
  Authorization,
  Effect.gen(function* () {
    const config = yield* ServerAuth.Config
    const tokens = yield* Tokens.Service
    return Authorization.of((effect) =>
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest
        return yield* credentialFromRequest(request).pipe(
          Effect.flatMap((credential) => authorize(effect, request, credential, config, tokens)),
        )
      }),
    )
  }),
)

export const ptyConnectAuthorizationLayer = Layer.effect(
  PtyConnectAuthorization,
  Effect.gen(function* () {
    const config = yield* ServerAuth.Config
    const tokens = yield* Tokens.Service
    return PtyConnectAuthorization.of((effect) =>
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest
        const url = new URL(request.url, "http://localhost")
        if (hasPtyConnectTicketURL(url)) return yield* effect
        return yield* credentialFromURL(url, request).pipe(
          Effect.flatMap((credential) => authorize(effect, request, credential, config, tokens)),
        )
      }),
    )
  }),
)

// V2 routes use the protocol Authorization service rather than the experimental
// HttpApi middleware, so they need the same bearer-token policy explicitly.
export const serverAuthorizationLayer = Layer.effect(
  ServerAuthorization,
  Effect.gen(function* () {
    const config = yield* ServerAuth.Config
    const tokens = yield* Tokens.Service
    return ServerAuthorization.of((effect) =>
      Effect.gen(function* () {
        if (yield* ServerAuth.LocalOperator) return yield* effect
        const request = yield* HttpServerRequest.HttpServerRequest
        const bearer = bearerFromRequest(request)
        if (bearer) {
          const status = yield* tokens.authenticate({ token: bearer }).pipe(Effect.catch(() => Effect.succeed("deny" as const)))
          if (status === "allow") return yield* effect
        } else {
          const credential = yield* credentialFromRequest(request)
          if (ServerAuth.required(config) && ServerAuth.authorized(credential, config)) return yield* effect
          const hasTokens = yield* tokens.active().pipe(Effect.catch(() => Effect.succeed(true)))
          if (!ServerAuth.required(config) && !hasTokens) return yield* effect
        }
        yield* HttpEffect.appendPreResponseHandler((_request, response) =>
          Effect.succeed(HttpServerResponse.setHeader(response, "www-authenticate", WWW_AUTHENTICATE)),
        )
        return yield* new UnauthorizedError({ message: "Authentication required" })
      }),
    )
  }),
)
