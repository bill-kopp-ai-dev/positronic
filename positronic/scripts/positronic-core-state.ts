// Offline F4.0 observations. Full manifests/diffs stay in private storage.
import { chownSync, closeSync, lstatSync, openSync, readdirSync, readlinkSync, readSync, writeFileSync } from "node:fs"
import { join } from "node:path"

type Entry = { path: string; type: string; uid: number; gid: number; mode: number; size?: number; sha256?: string; link?: string }
const excluded = ["runtime/tmp", "runtime/cache"]

export function manifest(root: string) {
  const entries: Entry[] = []
  function visit(relative: string) {
    const file = join(root, relative)
    const stat = lstatSync(file)
    const entry: Entry = { path: relative, type: stat.isDirectory() ? "directory" : stat.isFile() ? "file" : stat.isSymbolicLink() ? "symlink" : "special", uid: stat.uid, gid: stat.gid, mode: stat.mode & 0o7777 }
    if (entry.type === "special") throw new Error("special file in durable scope")
    if (stat.isFile()) {
      const fd = openSync(file, "r")
      const digest = new Bun.CryptoHasher("sha256")
      const buffer = new Uint8Array(1024 * 1024)
      for (;;) {
        const size = readSync(fd, buffer)
        if (!size) break
        digest.update(buffer.subarray(0, size))
      }
      closeSync(fd)
      entry.size = stat.size
      entry.sha256 = digest.digest("hex")
    }
    if (stat.isSymbolicLink()) entry.link = readlinkSync(file)
    entries.push(entry)
    if (stat.isDirectory() && !excluded.includes(relative)) {
      for (const name of readdirSync(file).sort()) visit(relative === "." ? name : join(relative, name))
    }
  }
  visit(".")
  return entries
}

export function compare(before: Entry[], after: Entry[]) {
  const original = new Map(before.map(({ path, ...entry }) => [path, entry]))
  const current = new Map(after.map(({ path, ...entry }) => [path, entry]))
  const added = [...current.keys()].filter(path => !original.has(path))
  const removed = [...original.keys()].filter(path => !current.has(path))
  const changed = [...original.keys()].filter(path => {
    const previous = original.get(path)
    const next = current.get(path)
    return next && JSON.stringify(previous) !== JSON.stringify(next) &&
      (previous?.type !== next.type || previous?.uid !== next.uid || previous?.gid !== next.gid || previous?.mode !== next.mode || previous?.size !== next.size || previous?.sha256 !== next.sha256 || previous?.link !== next.link)
  })
  // Schedulers, heartbeat and runtime databases legitimately write while serving.
  // Any other removal/change requires inspection before the next proof step.
  const expected = (path: string) => /^(runtime|logs|heartbeats|schedules|dream)(\/|$)/.test(path)
  const expectedRemoval = (path: string) => path.startsWith("runtime/state/opencode/locks/")
  const unexpected = [...removed.filter(path => !expectedRemoval(path)), ...changed.filter(path => !expected(path)), ...added.filter(path => !expected(path) && !(path === "identity/versions" && current.get(path)?.type === "directory"))]
  const protectedDomains = ["identity", "journals", "journal-state", "memory", "mcp", "global-skills", "policy.json", "state.json", "agents", "goals"]
  const preserved = Object.fromEntries(protectedDomains.map(domain => [domain, ![...removed, ...changed].some(path => path === domain || path.startsWith(domain + "/"))]))
  return { added, removed, changed, unexpected, preserved, passed: unexpected.length === 0 }
}

if (import.meta.main) {
  process.umask(0o077)
  const entries = manifest("/source")
  writeFileSync("/snapshot/observed.json", JSON.stringify(entries, null, 2) + "\n", { mode: 0o600 })
  const before = await Bun.file("/baseline/manifest-before.json").json() as (Entry & { mtimeMs?: number })[]
  const result = compare(before.map(({ mtimeMs, ...entry }) => entry), entries)
  writeFileSync("/snapshot/diff.json", JSON.stringify(result, null, 2) + "\n", { mode: 0o600 })
  chownSync("/snapshot/observed.json", 1000, 1000)
  chownSync("/snapshot/diff.json", 1000, 1000)
  console.log(JSON.stringify({ passed: result.passed, added: result.added.length, removed: result.removed.length, changed: result.changed.length, unexpected: result.unexpected.length, preserved: result.preserved }))
  if (!result.passed) process.exitCode = 1
}
