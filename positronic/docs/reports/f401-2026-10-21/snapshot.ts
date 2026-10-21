// F4.0.1 private snapshot helper. Run with only /source, /snapshot and /restore mounts.
import { chmodSync, chownSync, closeSync, lstatSync, openSync, readFileSync, readlinkSync, readSync, readdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { Database } from "bun:sqlite"

type Entry = { path: string; type: string; uid: number; gid: number; mode: number; size?: number; sha256?: string; link?: string; mtimeMs: number }
const excluded = ["runtime/tmp", "runtime/cache"]

function hash(path: string) {
  const fd = openSync(path, "r")
  const buffer = new Uint8Array(1024 * 1024)
  const digest = new Bun.CryptoHasher("sha256")
  for (;;) {
    const size = readSync(fd, buffer)
    if (!size) break
    digest.update(buffer.subarray(0, size))
  }
  closeSync(fd)
  return digest.digest("hex")
}

function manifest(root: string) {
  const entries: Entry[] = []
  function visit(relative: string) {
    const file = join(root, relative)
    const stat = lstatSync(file)
    const entry: Entry = { path: relative, type: stat.isDirectory() ? "directory" : stat.isFile() ? "file" : stat.isSymbolicLink() ? "symlink" : "special", uid: stat.uid, gid: stat.gid, mode: stat.mode & 0o7777, mtimeMs: stat.mtimeMs }
    if (entry.type === "special") throw new Error("special file in durable snapshot scope")
    if (stat.isFile()) {
      entry.size = stat.size
      entry.sha256 = hash(file)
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

function save(name: string, content: unknown) {
  const file = join("/snapshot", name)
  writeFileSync(file, JSON.stringify(content, null, 2) + "\n", { mode: 0o600 })
  chmodSync(file, 0o600)
  chownSync(file, 1000, 1000)
}

function summary(entries: Entry[]) {
  return { entries: entries.length, files: entries.filter(e => e.type === "file").length, logicalBytes: entries.reduce((n, e) => n + (e.size ?? 0), 0), excludedDescendants: excluded }
}

process.umask(0o077)
const action = process.argv[2]
if (action === "capture") {
  const before = manifest("/source")
  save("manifest-before.json", before)
  const tar = Bun.spawnSync(["tar", "--acls", "--xattrs", "--numeric-owner", "-I", "gzip -1", "--exclude=./runtime/tmp/*", "--exclude=./runtime/cache/*", "-C", "/source", "-cf", "/snapshot/state.tar.gz", "."], { stdout: "pipe", stderr: "pipe" })
  save("capture-status.json", { exitCode: tar.exitCode })
  writeFileSync("/snapshot/capture.stderr", tar.stderr, { mode: 0o600 })
  chownSync("/snapshot/capture.stderr", 1000, 1000)
  if (tar.exitCode !== 0) throw new Error("snapshot tar failed; private capture.stderr retained")
  chmodSync("/snapshot/state.tar.gz", 0o600)
  chownSync("/snapshot/state.tar.gz", 1000, 1000)
  const after = manifest("/source")
  save("manifest-after.json", after)
  if (JSON.stringify(before) !== JSON.stringify(after)) throw new Error("durable state changed during capture; snapshot not accepted")
  const result = { captured: true, stableBeforeAfter: true, ...summary(before), archiveSha256: hash("/snapshot/state.tar.gz"), at: new Date().toISOString() }
  save("snapshot-summary.json", result)
  console.log(JSON.stringify(result))
}
if (action === "verify-restore") {
  const expected: Entry[] = JSON.parse(readFileSync("/snapshot/manifest-before.json", "utf8"))
  const actual = manifest("/restore")
  const comparable = (items: Entry[]) => items.map(({ mtimeMs, ...entry }) => entry)
  if (JSON.stringify(comparable(expected)) !== JSON.stringify(comparable(actual))) throw new Error("restore differs in bytes, structure, ownership, modes or symlinks")
  const capture = JSON.parse(readFileSync("/snapshot/snapshot-summary.json", "utf8"))
  if (hash("/snapshot/state.tar.gz") !== capture.archiveSha256) throw new Error("archive checksum changed")
  const result = { verified: true, bytesOwnershipModesSymlinksMatch: true, ...summary(actual), archiveSha256: capture.archiveSha256 }
  save("restore-verification.json", result)
  console.log(JSON.stringify(result))
}
if (action === "sqlite-check") {
  const entries: Entry[] = JSON.parse(readFileSync("/snapshot/manifest-before.json", "utf8"))
  const databases: { path: string; result: string }[] = []
  for (const entry of entries.filter(e => e.type === "file" && /\.(sqlite|db)$/.test(e.path))) {
    const file = join("/restore", entry.path)
    const fd = openSync(file, "r")
    const header = Buffer.alloc(16)
    readSync(fd, header)
    closeSync(fd)
    if (header.toString() !== "SQLite format 3\0") {
      databases.push({ path: entry.path, result: entry.size === 0 ? "empty-preserved" : "non-sqlite-preserved" })
      continue
    }
    const db = new Database(file, { readonly: true })
    const checks = db.query("PRAGMA quick_check").all()
    db.close()
    if (checks.some(check => Object.values(check as Record<string, unknown>)[0] !== "ok")) throw new Error("restored SQLite quick_check failed")
    databases.push({ path: entry.path, result: "ok" })
  }
  save("sqlite-check.json", { databases })
  console.log(JSON.stringify({ databasesChecked: databases.filter(d => d.result === "ok").length, emptyPreserved: databases.filter(d => d.result === "empty-preserved").length, passed: true }))
}
if (!["capture", "verify-restore", "sqlite-check"].includes(action ?? "")) throw new Error("unknown snapshot operation")
