import { OpenAIResponses } from "@opencode-ai/llm/protocols/openai-responses"
import { Auth, Endpoint, Route } from "@opencode-ai/llm/route"
import { Effect } from "effect"
import { Credential } from "../../credential"

const body: typeof OpenAIResponses.protocol.body = {
  ...OpenAIResponses.protocol.body,
  from: (request: Parameters<typeof OpenAIResponses.protocol.body.from>[0]) =>
    OpenAIResponses.protocol.body.from(request).pipe(
      Effect.map((body) => {
        const system = body.input.filter((item) => "role" in item && item.role === "system")
        const instructions = [body.instructions, ...system.map((item) => item.content)].filter(Boolean).join("\n\n")
        const { max_output_tokens: _maxOutputTokens, ...rest } = body
        return {
          ...rest,
          instructions,
          input: body.input.filter((item) => !("role" in item && item.role === "system")),
          store: false,
        }
      }),
    ),
}

export function route(credential: Credential.OAuth) {
  const accountID = credential.metadata?.accountID
  const secrets = [credential.access, typeof accountID === "string" ? accountID : ""].filter((value) => value.length >= 4)
  const protocol: typeof OpenAIResponses.protocol = {
    ...OpenAIResponses.protocol,
    body,
    stream: {
      ...OpenAIResponses.protocol.stream,
      step: (state, event) =>
        OpenAIResponses.protocol.stream.step(state, event).pipe(
          Effect.map(([next, events]) => [
            next,
            events.map((item) =>
              item.type === "provider-error"
                ? {
                    ...item,
                    message: secrets.reduce((message, value) => message.split(value).join("<redacted>"), item.message),
                  }
                : item,
            ),
          ] as const),
        ),
    },
  }
  return Route.make({
    id: "openai-chatgpt-responses",
    provider: "openai",
    protocol,
    endpoint: Endpoint.path("/responses", { baseURL: "https://chatgpt.com/backend-api/codex" }),
    auth: Auth.remove("chatgpt-account-id")
      .andThen(
        Auth.headers({ originator: "opencode", ...(typeof accountID === "string" ? { "chatgpt-account-id": accountID } : {}) }),
      )
      .andThen(Auth.bearer(Auth.value(credential.access))),
    transport: OpenAIResponses.httpTransport,
    defaults: { providerOptions: { openai: { store: false } } },
  })
}
