import { isAbsolute, resolve } from "node:path"

export function assertHome(home: string): string {
  if (!isAbsolute(home)) throw new Error("POSITRONIC_HOME must be absolute")
  return resolve(home)
}

export function root(home: string): string {
  return resolve(assertHome(home), "heartbeats")
}

export function database(home: string): string {
  return resolve(root(home), "heartbeats.sqlite")
}

export function definitionGlobal(home: string): string {
  return resolve(root(home), "heartbeat.md")
}

export function sessions(home: string): string {
  return resolve(root(home), "sessions")
}

export function definition(home: string, sessionID: string): string {
  if (!/^[A-Za-z0-9_-]+$/.test(sessionID)) throw new Error("invalid session ID")
  return resolve(sessions(home), `${sessionID}.md`)
}
