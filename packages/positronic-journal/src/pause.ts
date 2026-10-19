import { existsSync, lstatSync, readFileSync } from "node:fs"
import { lstat, readFile, writeFile, mkdir } from "node:fs/promises"
import { dirname, resolve } from "node:path"

/**
 * Operator-controlled pause of journal writers (J-8.1).
 *
 * The pause is server-owned: only the operator, via the
 * `positronic journal pause` capability, can lift or lower it.
 * Writers (agents, runtime append, HTTP/CLI tools) observe the
 * `enabled()` gate and refuse with `disabled/journal-paused`. The
 * pause record lives at `<journal-state>/pause.lock`; readers must
 * follow the same lock ownership rules as the rest of the bundle
 * state (mode 0600, owned by the server uid).
 */
export interface PauseSnapshot {
  readonly paused: boolean
  readonly reason: string
  readonly owner: string
  readonly at: string
  readonly path: string
}

export interface SetPauseInput {
  readonly paused: boolean
  readonly reason: string
  readonly owner?: string
  readonly at?: string
}

export const pauseStateDir = (home: string) => resolve(home, "journal-state")

export const pausePath = (home: string) =>
  resolve(pauseStateDir(home), "pause.lock")

const empty: PauseSnapshot = {
  paused: false,
  reason: "",
  owner: "",
  at: "",
  path: "",
}

const isOwned = async (path: string) => {
  const info = await lstat(path).catch(() => undefined)
  if (!info) return false
  return info.isFile() && info.size <= 2048 && (info.mode & 0o077) === 0 && info.uid === process.getuid?.()
}

export async function readPause(home: string): Promise<PauseSnapshot> {
  const path = pausePath(home)
  const owned = await isOwned(path)
  if (!owned) return { ...empty, path }
  const raw = await readFile(path, "utf8").catch(() => undefined)
  if (!raw) return { ...empty, path }
  const parsed = JSON.parse(raw) as { paused?: unknown; reason?: unknown; owner?: unknown; at?: unknown }
  if (
    !parsed ||
    typeof parsed !== "object" ||
    typeof parsed.reason !== "string" ||
    typeof parsed.owner !== "string" ||
    typeof parsed.at !== "string"
  ) throw new Error("journal-pause-state-invalid")
  return {
    paused: parsed.paused === true,
    reason: parsed.reason,
    owner: parsed.owner,
    at: parsed.at,
    path,
  }
}

export async function setPause(home: string, input: SetPauseInput): Promise<PauseSnapshot> {
  if (!input.reason.trim()) throw new Error("journal-pause-reason-required")
  const path = pausePath(home)
  await mkdir(dirname(path), { mode: 0o700, recursive: true })
  const snapshot: PauseSnapshot = {
    paused: input.paused,
    reason: input.reason.trim(),
    owner: (input.owner ?? "").trim() || "operator",
    at: input.at ?? new Date(0).toISOString(),
    path,
  }
  if (snapshot.at && Number.isNaN(Date.parse(snapshot.at))) throw new Error("journal-pause-at-invalid")
  await writeFile(path, JSON.stringify({ paused: snapshot.paused, reason: snapshot.reason, owner: snapshot.owner, at: snapshot.at }), { mode: 0o600 })
  return snapshot
}

export const JournalPause = { readPause, setPause, pausePath, pauseStateDir, isPausedSync }

/**
 * Synchronous, non-throwing probe used by the writer gate. The
 * run() of BundleJournalStore calls this in the Effect prelude to
 * reject non-operator writers while the operator has the journal
 * paused. The probe reads the same lock file as `readPause` but
 * returns a boolean; missing, malformed, or foreign-owned files are
 * treated as "not paused" so that the gate is conservative: only a
 * well-formed pause owned by the current uid actually halts writers.
 */
export function isPausedSync(home: string): boolean {
  const path = pausePath(home)
  if (!existsSync(path)) return false
  const info = lstatSync(path)
  if (!info.isFile() || info.size > 2048 || (info.mode & 0o077) !== 0 || info.uid !== process.getuid?.()) return false
  try {
    const raw = JSON.parse(readFileSync(path, "utf8"))
    return raw && typeof raw === "object" && raw.paused === true
  } catch {
    return false
  }
}
