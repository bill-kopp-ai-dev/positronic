export type ProjectSummary = {
  name: string
  displayName: string
  projectKey: string
  projectRoot: string
  createdAt: number
  trust: "full" | "minimal" | "default"
  open: boolean
  git: boolean
  description?: string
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

export type WriteFileRequest = {
  path: string
  content: string
  expectedMtime: number
}

export type Mode =
  | "browse"
  | "filter"
  | "tree"
  | "tabs"
  | "confirm-close"
  | "confirm-edit"
  | "edit-structured"
  | "edit-arbitrary"
  | "journal"
  | "loading"
  | "error"
