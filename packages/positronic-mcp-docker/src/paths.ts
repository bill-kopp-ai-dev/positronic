import { resolve } from "node:path"
import type { Paths } from "@positronic/projects"

export function registryPath(paths: Paths.PositronicPaths): string {
  return resolve(paths.home, "mcp", "registry.json")
}

export function activationPath(projectPath: string): string {
  return resolve(projectPath, ".positronic", "mcp.json")
}

export * as Paths from "./paths"
