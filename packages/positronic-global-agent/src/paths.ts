import { resolve } from "node:path"

export function soulPath(home: string): string {
  return resolve(home, "identity", "SOUL.md")
}

export function userPath(home: string): string {
  return resolve(home, "identity", "USER.md")
}

export * as Paths from "./paths"
