import type { useSync } from "../../src/context/sync"

// The Home route reads the visible directory and reports the list directory
// back to the sync context. The plan 12 change that made `/sessions` follow
// the visible destination added that call, and the route tests kept a partial
// sync that never had a session.
export function partialSync(path: { directory?: string }) {
  return {
    path,
    session: {
      setListDirectory: (_directory: string | undefined) => {},
    },
  } as ReturnType<typeof useSync>
}
