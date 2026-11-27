export function exactSessionID(search: string | undefined) {
  const value = search?.trim()
  if (!value?.startsWith("ses_") || value.length === 4) return
  return value
}

export function messageSessionReferences(text: string) {
  return [...text.matchAll(/(?:^|[^a-zA-Z0-9_-])(ses_[a-zA-Z0-9_-]+)(?![a-zA-Z0-9_-])/g)].flatMap((match) => {
    const sessionID = exactSessionID(match[1])
    return sessionID ? [sessionID] : []
  }).filter((sessionID, index, references) => references.indexOf(sessionID) === index)
}

export function loadExactSession<T extends { id: string }>(input: {
  sessionID: string
  get: (sessionID: string) => Promise<{ data?: T }>
}) {
  const sessionID = exactSessionID(input.sessionID)
  if (!sessionID) return Promise.resolve()
  return input.get(sessionID).then(
    (result) => (result.data?.id === sessionID ? result.data : undefined),
    () => undefined,
  )
}

/**
 * A session reference is only a destination while the server still confirms
 * it and it has not been archived. This keeps callers from reopening a stale
 * tab or a child that left the current history.
 */
export function loadOpenSession<T extends { id: string; time?: { archived?: number } }>(input: {
  sessionID: string
  get: (sessionID: string) => Promise<{ data?: T }>
}) {
  return loadExactSession(input).then((session) => (session?.time?.archived === undefined ? session : undefined))
}
