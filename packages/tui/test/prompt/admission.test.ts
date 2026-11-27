import { describe, expect, test } from "bun:test"
import { createPromptAdmission } from "../../src/prompt/admission"

const attempt = (messageID: string, payload = { text: "first" }) => ({
  sessionID: "ses_1",
  messageID,
  payload,
  fingerprint: JSON.stringify(payload),
  draft: { input: payload.text },
})

describe("prompt admission", () => {
  test("retries an uncertain admission with its original ID and payload", async () => {
    const admission = createPromptAdmission<{ text: string }, { input: string }>()
    const requests: { id: string; payload: { text: string } }[] = []
    const send = async (input: ReturnType<typeof attempt>) => {
      requests.push({ id: input.messageID, payload: input.payload })
      if (requests.length === 1) throw new Error("response lost")
    }

    const first = admission.begin(attempt("msg_1"))
    await expect(send(first.attempt)).rejects.toThrow("response lost")
    const retry = admission.begin(attempt("msg_2"))
    expect(retry).toEqual({ attempt: attempt("msg_1"), retry: true, matches: true })
    await send(retry.attempt)
    admission.accept(retry.attempt)

    expect(requests).toEqual([
      { id: "msg_1", payload: { text: "first" } },
      { id: "msg_1", payload: { text: "first" } },
    ])
    expect(admission.pending()).toBeUndefined()
  })

  test("reconciles the prior attempt before admitting an edited draft", () => {
    const admission = createPromptAdmission<{ text: string }, { input: string }>()
    const first = admission.begin(attempt("msg_1"))
    const retry = admission.begin(attempt("msg_2", { text: "edited" }))
    expect(retry.attempt).toEqual(first.attempt)
    expect(retry.matches).toBe(false)
    admission.accept(retry.attempt)

    const edited = admission.begin(attempt("msg_2", { text: "edited" }))
    expect(edited).toEqual({ attempt: attempt("msg_2", { text: "edited" }), retry: false, matches: true })
  })
})
