import { expect, test } from "bun:test"
import { Effect, Schema, Stream } from "effect"
import { LLMEvent } from "@positronic/opencode-core/llm"
import { analyze } from "../src/dream"
import { Provider } from "../src/provider/provider"
import type { LLM } from "../src/session/llm"
const model = structuredClone(
  Schema.decodeUnknownSync(Provider.Model)({
    id: "test-model",
    providerID: "test",
    api: { id: "test-model", npm: "@ai-sdk/openai", url: "http://localhost" },
    name: "fixture",
    capabilities: {
      temperature: false,
      reasoning: false,
      attachment: false,
      toolcall: false,
      input: { text: true, image: false, audio: false, video: false, pdf: false },
      output: { text: true, image: false, audio: false, video: false, pdf: false },
      interleaved: false,
    },
    cost: { input: 1, output: 2, cache: { read: 0, write: 0 } },
    limit: { context: 4096, output: 1024 },
    status: "active",
    options: {},
    headers: {},
    release_date: "2026-01-01",
  }),
) as Provider.Model
const settings = {
  enabled: false,
  intervalHours: 6,
  minAgeMinutes: 60,
  maxSessions: 20,
  analysisTimeout: 30,
  maxDuration: 1000,
  maxInput: 128,
  maxOutput: 64,
  historyLimit: 100,
}
const candidate = {
  id: "session",
  title: "fixture",
  revision: "r1",
  transcript: "password=private-secret API failed " + "long record ".repeat(100),
}
const provider: Pick<Provider.Interface, "defaultModel" | "getSmallModel" | "getModel"> = {
  defaultModel: () => Effect.succeed({ providerID: model.providerID, modelID: model.id }),
  getSmallModel: () => Effect.succeed(model),
  getModel: () => Effect.succeed(model),
}
test("dedicated analysis redacts, truncates, disables tools/retries and records usage", async () => {
  let request: LLM.StreamInput | undefined
  const llm: Pick<LLM.Interface, "stream"> = {
    stream: (input) => {
      request = input
      return Stream.fromIterable([
        LLMEvent.textDelta({
          id: "text",
          text: JSON.stringify({ summary: "reviewed record", entities: ["API"], frictions: [] }),
        }),
        LLMEvent.finish({
          reason: "stop",
          usage: { inputTokens: 10, nonCachedInputTokens: 10, outputTokens: 5, totalTokens: 15 },
        }),
      ])
    },
  }
  const result = await Effect.runPromise(analyze({ llm, provider, candidate, settings }))
  expect(request?.tools).toEqual({})
  expect(request?.retries).toBe(0)
  expect(request?.maxOutputTokens).toBe(64)
  expect(JSON.stringify(request?.messages)).not.toContain("private-secret")
  expect(result.truncated).toBeTrue()
  expect(result.tokens).toBe(15)
  expect(result.cost).toBe(0.00002)
})
test("provider failure, invalid JSON/schema and deadline are visible fallback", async () => {
  for (const [reason, stream] of [
    ["provider", Stream.fail(new Error("offline"))],
    ["invalid-json", Stream.succeed(LLMEvent.textDelta({ id: "text", text: "invalid" }))],
    ["invalid-schema", Stream.succeed(LLMEvent.textDelta({ id: "text", text: "{}" }))],
    ["timeout", Stream.fromEffect(Effect.never)],
  ] as const) {
    const llm = { stream: () => stream } as unknown as Pick<LLM.Interface, "stream">
    const result = await Effect.runPromise(analyze({ llm, provider, candidate, settings }))
    expect(result.fallback).toBe(reason)
    expect(result.summary.length).toBeLessThanOrEqual(128)
  }
})
