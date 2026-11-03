import { describe, expect, test } from "bun:test"
import { ProviderError } from "@/provider/error"
import { APICallError } from "@ai-sdk/provider"
import { ProviderV2 } from "@opencode-ai/core/provider"
import { MessageV2 } from "@/session/message-v2"
import { SessionRetry } from "@/session/retry"

describe("provider stream errors", () => {
  for (const cause of [new ProviderError.ResponseStreamError("SSE read timed out"), new ProviderError.HeaderTimeoutError(50)]) {
    test(`preserves retryability when provider-utils wraps ${cause.name}`, () => {
      const error = new APICallError({ message: "Failed to process successful response", url: "http://fixture.invalid", requestBodyValues: {}, statusCode: 200, isRetryable: false, cause })
      const providerID = ProviderV2.ID.make("test")
      const parsed = MessageV2.fromError(error, { providerID })
      expect(parsed).toMatchObject({ name: "APIError", data: { message: cause.message, isRetryable: true, metadata: { code: cause.name } } })
      expect(SessionRetry.retryable(parsed, providerID)).toEqual({ message: cause.message })
    })
  }
  test("retries provider stream errors without a code", () => {
    const messages = [
      "The model is currently at capacity due to high demand. Please try again in a few minutes, or use a higher service tier for priority processing: https://docs.x.ai/developers/advanced-api-usage/priority-processing",
      "The model is temporarily unavailable.",
    ]

    for (const message of messages)
      expect(
        ProviderError.parseStreamError({
          type: "error",
          error: { message },
        }),
      ).toEqual({
        type: "api_error",
        message,
        isRetryable: true,
        responseBody: JSON.stringify({ type: "error", error: { message } }),
      })
  })
})
