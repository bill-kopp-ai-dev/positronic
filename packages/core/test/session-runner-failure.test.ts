import { describe, expect, test } from "bun:test"
import {
  AuthenticationReason,
  HttpContext,
  InvalidProviderOutputReason,
  HttpRequestDetails,
  HttpResponseDetails,
  InvalidRequestReason,
  LLMError,
  ProviderInternalReason,
  RateLimitReason,
  TransportReason,
  UnknownProviderReason,
} from "@opencode-ai/llm"
import { toFailure } from "../src/session/runner/publish-llm-event"

const SENTINELS = ["header-secret-456", "query-secret-123", "body-secret-789", "Bearer"]

const http = (status: number) =>
  new HttpContext({
    request: new HttpRequestDetails({
      method: "POST",
      url: "https://provider.test/v1/chat?api_key=query-secret-123",
      headers: { authorization: "Bearer header-secret-456", "x-api-key": "header-secret-456" },
    }),
    response: new HttpResponseDetails({
      status,
      headers: { "x-request-id": "req_fixture_1", "x-api-key": "header-secret-456" },
    }),
    body: '{"error":{"message":"bad","key":"body-secret-789"}}',
    requestId: "req_fixture_1",
  })

const errorWith = (reason: LLMError["reason"]) => new LLMError({ module: "test", method: "stream", reason })

const expectNoSecrets = (value: unknown) => {
  const encoded = JSON.stringify(value)
  for (const sentinel of SENTINELS) expect(encoded).not.toContain(sentinel)
  expect(encoded).not.toContain("x-api-key")
  expect(encoded).not.toContain("authorization")
}

describe("toFailure", () => {
  test("keeps the transport category and safe runtime subtype without a response", () => {
    const failure = toFailure(
      errorWith(new TransportReason({ message: "HTTP transport failed", kind: "TransportError" })),
    )
    expect(failure).toEqual({ type: "transport", message: "HTTP transport failed", kind: "TransportError" })
    expectNoSecrets(failure)
  })

  test("omits the transport subtype when the runtime provides none", () => {
    const failure = toFailure(errorWith(new TransportReason({ message: "HTTP transport failed" })))
    expect(failure).toEqual({ type: "transport", message: "HTTP transport failed" })
  })

  test("keeps authentication category, kind, status and correlation id from a 401 response", () => {
    const failure = toFailure(
      errorWith(new AuthenticationReason({ message: "invalid key", kind: "invalid", http: http(401) })),
    )
    expect(failure).toEqual({
      type: "authentication",
      message: "invalid key",
      kind: "invalid",
      status: 401,
      requestId: "req_fixture_1",
    })
    expectNoSecrets(failure)
  })

  test("keeps rate-limit category with retry delay, status and correlation id", () => {
    const failure = toFailure(
      errorWith(
        new RateLimitReason({ message: "slow down", retryAfterMs: 2000, http: http(429) }),
      ),
    )
    expect(failure).toEqual({
      type: "rate-limit",
      message: "slow down",
      retryAfterMs: 2000,
      status: 429,
      requestId: "req_fixture_1",
    })
    expectNoSecrets(failure)
  })

  test("keeps provider-internal status and correlation id", () => {
    const failure = toFailure(
      errorWith(new ProviderInternalReason({ message: "overloaded", status: 529, http: http(529) })),
    )
    expect(failure).toEqual({
      type: "provider-internal",
      message: "overloaded",
      status: 529,
      requestId: "req_fixture_1",
    })
    expectNoSecrets(failure)
  })

  test("keeps invalid-request classification and status", () => {
    const failure = toFailure(
      errorWith(
        new InvalidRequestReason({ message: "too long", classification: "context-overflow", http: http(400) }),
      ),
    )
    expect(failure).toEqual({
      type: "invalid-request",
      message: "too long",
      classification: "context-overflow",
      status: 400,
      requestId: "req_fixture_1",
    })
    expectNoSecrets(failure)
  })

  test("keeps unknown-provider status and correlation id", () => {
    const failure = toFailure(errorWith(new UnknownProviderReason({ message: "weird", status: 418, http: http(418) })))
    expect(failure).toEqual({
      type: "unknown-provider",
      message: "weird",
      status: 418,
      requestId: "req_fixture_1",
    })
    expectNoSecrets(failure)
  })

  test("reduces unrecognized reasons to the unknown category", () => {
    const failure = toFailure(
      errorWith(new InvalidProviderOutputReason({ message: "unparseable stream frame" })),
    )
    expect(failure).toEqual({ type: "unknown", message: "unparseable stream frame" })
  })
})
