export type PromptAdmission<T, Draft> = {
  sessionID: string
  messageID: string
  payload: T
  fingerprint: string
  draft: Draft
}

export function createPromptAdmission<T, Draft>() {
  let pending: PromptAdmission<T, Draft> | undefined

  return {
    begin(input: PromptAdmission<T, Draft>) {
      if (!pending) {
        pending = input
        return { attempt: input, retry: false, matches: true }
      }
      if (pending.sessionID !== input.sessionID) return { attempt: pending, retry: true, matches: false }
      return { attempt: pending, retry: true, matches: pending.fingerprint === input.fingerprint }
    },
    accept(input: PromptAdmission<T, Draft>) {
      if (pending?.messageID === input.messageID) pending = undefined
    },
    pending: () => pending,
  }
}
