import { resolve } from "node:path"
import type { Paths } from "@positronic/projects"

export function registryPath(paths: Paths.PositronicPaths): string {
  return resolve(paths.home, "mcp", "registry.json")
}

export function activationPath(projectPath: string): string {
  return resolve(projectPath, ".positronic", "mcp.json")
}

export function globalActivationPath(paths: Paths.PositronicPaths): string {
  return resolve(paths.home, "mcp", "activation.json")
}

export function managedProfilePath(projectPath: string): string {
  return resolve(projectPath, ".positronic", "mcp", "gateway.json")
}

export function reconcileLockPath(projectPath: string): string {
  return resolve(projectPath, ".positronic", "mcp", "reconcile.lock")
}

export function mcpAuditPath(paths: Paths.PositronicPaths): string {
  return resolve(paths.home, "logs", "audit.jsonl")
}

export function profilePath(paths: Paths.PositronicPaths, scope: "global" | "local", name: string, projectPath?: string): string {
  if (!/^[a-z0-9][a-z0-9_-]{0,62}$/.test(name)) throw new Error("invalid MCP profile name")
  if (scope === "global") return resolve(paths.home, "mcp", "profiles", `${name}.json`)
  if (!projectPath) throw new Error("local MCP profile requires a project path")
  return resolve(projectPath, ".positronic", "mcp", "profiles", `${name}.json`)
}

export * as Paths from "./paths"
