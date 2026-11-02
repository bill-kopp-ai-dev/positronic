import { resolve } from "node:path"
import type { Paths } from "@positronic/projects"

export function registryPath(paths: Paths.PositronicPaths): string {
  return resolve(paths.home, "mcp", "registry.json")
}

export function mcpAuditPath(paths: Paths.PositronicPaths): string {
  return resolve(paths.home, "logs", "audit.jsonl")
}

export * as Paths from "./paths"
