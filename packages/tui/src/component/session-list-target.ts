export type SessionListFilter = { scope?: "project"; path?: string; directory?: string }

// Home without an explicit destination stays on the instance the TUI started
// with. An opened project sends that directory on session.list; clearing the
// destination removes it again.
export function sessionListFilter(explicitDirectory: string | undefined): SessionListFilter {
  if (!explicitDirectory) return { scope: "project" }
  return { scope: "project", directory: explicitDirectory }
}

export function sessionsForDestination<T extends { id: string }>(input: {
  fetched: T[] | undefined
  cached: T[]
  cachedDirectory: string | undefined
  requestedDirectory: string | undefined
  openSession?: T
}) {
  const rows =
    input.fetched ?? (input.cachedDirectory === input.requestedDirectory ? input.cached : [])
  if (!input.openSession || rows.some((row) => row.id === input.openSession!.id)) return rows
  return [...rows, input.openSession]
}
