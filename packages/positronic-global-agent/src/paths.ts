import { resolve } from "node:path"

export function agentsPath(home: string): string {
  return resolve(home, "AGENTS.md")
}

export function soulPath(home: string): string {
  return resolve(home, "identity", "SOUL.md")
}

export function userPath(home: string): string {
  return resolve(home, "identity", "USER.md")
}

export function soulVersionsPath(home: string): string {
  return resolve(home, "identity", "versions")
}

export function tokenStorePath(home: string): string {
  return resolve(home, "identity", "tokens.json")
}

export function auditLogPath(home: string): string {
  return resolve(home, "logs", "audit.jsonl")
}

export * as Paths from "./paths"
