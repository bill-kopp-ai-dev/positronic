export type ProjectStats = {
  lastActivityAt?: number
  entryCount?: number
  fileCount: number
  dirCount: number
  sensitiveCount: number
  treeTruncated: boolean
  branch?: string
}

export type ProjectSummary = {
  name: string
  displayName: string
  projectKey: string
  projectRoot: string
  createdAt: number
  trust: "full" | "minimal" | "default"
  open: boolean
  git: boolean
  stats: ProjectStats
  description?: string
}

/**
 * An empty `ProjectStats` shape used as a safe fallback when the wire
 * payload arrives without a `stats` block (e.g. an older server still
 * pinned to F3.x). The TUI surfaces zeroed counters instead of crashing
 * on `undefined`, and the `R refresh` keymap lets the operator recover
 * once the server is upgraded.
 */
export const EMPTY_PROJECT_STATS: ProjectStats = {
  fileCount: 0,
  dirCount: 0,
  sensitiveCount: 0,
  treeTruncated: false,
}

/**
 * Read `summary.stats` returning the safe-zero shape if the field is
 * missing. Centralized so every presentation component renders
 * identically when the HTTP schema and the registry drift apart.
 */
export function safeStats(summary: ProjectSummary | undefined): ProjectStats {
  return summary?.stats ?? EMPTY_PROJECT_STATS
}

export type ProjectListItem = {
  projectRoot: string
  summary?: ProjectSummary
  issue?: string
}

export type ProjectsResponse = {
  items: ProjectListItem[]
}

export type JournalResponse = {
  header: { displayName: string }
  entries: { timestamp: number; author: string; preview: string }[]
}

export type TreeResponse = {
  projectRoot: string
  depth: number
  nodes: TreeNode[]
  truncated: boolean
}

export type TreeNode = {
  path: string
  type: "dir" | "file"
  size: number
  mtime: number
  sensitive: boolean
}

export type FileResponse = {
  path: string
  content: string
  size: number
  mtime: number
}

export type ProjectCapabilitiesResponse = {
  project: { name: string; projectKey: string; registered: boolean }
  observedAt: string
  vcs: {
    state: "available" | "unconfigured" | "unavailable" | "incompatible"
    observedAt: string
    code?: string
    repositories: {
      repository: string
      refs: { ref: string; status: "allow" | "ask" | "deny"; publish: "allow" | "ask" | "deny" }[]
      truncated: boolean
    }[]
    projectDiagnostics: {
      state: "granted" | "static-override" | "no-git" | "no-remote" | "unsupported-remote" | "owner-profile-missing" | "authentication-incompatible" | "no-refs" | "invalid-repository"
      githubOwner?: string
      authenticationProfile?: string
      authenticationRevision?: string
    }[]
    truncated: boolean
  }
  images: {
    state: "available" | "unconfigured" | "unavailable" | "incompatible"
    observedAt: string
    code?: string
    recipes: {
      recipe: string
      serverId?: string
      association?: { state: "verified" | "unverified" | "not-configured"; serverId?: string }
      buildAvailable: boolean
      buildIssue?: "context-unavailable" | "dockerfile-unavailable" | "dockerignore-unavailable" | "dockerfile-outside-context"
      scanGate: string | string[]
      build: "allow" | "ask" | "deny"
      scan: "allow" | "ask" | "deny"
      authorize: "allow" | "ask" | "deny"
      remove: "allow" | "ask" | "deny"
    }[]
    truncated: boolean
  }
  sessionAuthorization: "rechecked-at-tool-call"
}

export type WriteFileRequest = {
  path: string
  content: string
  expectedMtime: number
}

export type Mode =
  | "browse"
  | "filter"
  | "tabs"
  | "confirm-close"
  | "confirm-delete"
  | "confirm-edit"
  | "edit-structured"
  | "edit-arbitrary"
  | "edit-conflict"
  | "journal"
  | "loading"
  | "error"
