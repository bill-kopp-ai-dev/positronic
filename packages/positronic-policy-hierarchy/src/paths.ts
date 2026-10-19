import { resolve } from "node:path"

export function globalPolicyPath(home: string): string {
  return resolve(home, "policy.json")
}

export function projectPolicyPath(projectPath: string): string {
  return resolve(projectPath, ".positronic", "policy.json")
}

export function workspacePolicyPath(projectPath: string, workspaceID: string): string {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(workspaceID)) throw new Error("workspace ID must be alphanumeric, underscore, or hyphen")
  return resolve(projectPath, ".positronic", "workspaces", workspaceID, "policy.json")
}

export function auditLogPath(home: string): string {
  return resolve(home, "logs", "audit.jsonl")
}

export * as Paths from "./paths"
