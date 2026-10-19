import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"

const maxAgeMs = 15_000

export interface Status {
  readonly active: boolean
  readonly lastTickAt?: number
}

const pathFor = (home: string) => join(home, "runtime", "schedule-dispatcher.json")

export function read(home: string, now = Date.now()): Promise<Status> {
  return readFile(pathFor(home), "utf8").then((content) => {
    const value: unknown = JSON.parse(content)
    if (typeof value !== "object" || value === null || !("lastTickAt" in value) || typeof value.lastTickAt !== "number")
      return { active: false }
    const lastTickAt = value.lastTickAt
    return { active: lastTickAt <= now && now - lastTickAt <= maxAgeMs, lastTickAt }
  }).catch(() => ({ active: false }))
}

export async function mark(home: string, at = Date.now()): Promise<void> {
  const path = pathFor(home)
  await mkdir(dirname(path), { recursive: true, mode: 0o700 })
  const temporary = `${path}.${crypto.randomUUID()}.tmp`
  await writeFile(temporary, JSON.stringify({ lastTickAt: at }), { mode: 0o600 })
  await rename(temporary, path)
}
