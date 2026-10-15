import { createHash, randomUUID } from "node:crypto"
import { gzipSync } from "node:zlib"
import { link, lstat, mkdir, readFile, realpath, rm, unlink, writeFile } from "node:fs/promises"
import { dirname, isAbsolute, resolve } from "node:path"
import { Note } from "./note"
import { JournalDisk } from "./disk"
import { LegacyScanner } from "./legacy-scanner"
import type { LegacyFormat } from "./legacy-scanner"
import type { LegacyEntry, ConvertedEntry } from "./migration"
import { convertLegacyEntries, validateManifest } from "./migration"
import { Okf } from "./okf"

/** Where to look for legacy files inside `home`. Operators must opt-in explicitly per call. */
export interface ScanTarget {
  readonly home: string
  /** Relative path under `home`; defaults to "JOURNAL.md" at the home root. */
  readonly relativePath?: string
}

export interface ScanOptions {
  readonly convertedAt: string
}

export interface InventoryScan {
  readonly target: ScanTarget
  readonly entries: readonly ConvertedEntry[]
  readonly sourceHash: string
  readonly format: LegacyFormat
  readonly scannedAt: string
}

export interface InventoryExportInput extends InventoryScan {
  readonly destination: string
}

const DEFAULT_RELATIVE = "JOURNAL.md"

function resolveTarget(target: ScanTarget): { absolute: string; relative: string } {
  if (!target.home.trim()) throw Note.fail("invalid-input", "inventory-home-empty")
  const relative = target.relativePath ?? DEFAULT_RELATIVE
  if (!relative.trim()) throw Note.fail("invalid-input", "inventory-relative-empty")
  if (relative.includes("\0") || isAbsolute(relative)) throw Note.fail("invalid-input", "inventory-relative-bad-byte")
  const home = resolve(target.home)
  const absolute = resolve(home, relative)
  if (!absolute.startsWith(`${home}/`)) throw Note.fail("invalid-input", "inventory-path-escape")
  return { absolute, relative }
}

function serializeReport(scan: InventoryScan, destination: string): string {
  return JSON.stringify(
    {
      schema: "positronic/inventory-report@v1",
      generatedAt: scan.scannedAt,
      target: { home: scan.target.home, relativePath: scan.target.relativePath ?? DEFAULT_RELATIVE },
      sourceHash: scan.sourceHash,
      format: scan.format,
      entryCount: scan.entries.length,
      entries: scan.entries.map((entry) => ({
        noteId: entry.noteId,
        position: entry.position,
        documentHash: entry.documentHash,
      })),
    },
    null,
    2,
  )
}

function ensureConvertedAt(value: string): void {
  if (!Okf.validDate(value)) throw Note.fail("invalid-input", "inventory-converted-at")
}

export async function scan(target: ScanTarget, options: ScanOptions): Promise<InventoryScan> {
  ensureConvertedAt(options.convertedAt)
  const { absolute, relative } = resolveTarget(target)
  let raw: Buffer
  try {
    const home = await realpath(target.home)
    const stat = await lstat(absolute)
    if (stat.isSymbolicLink() || !stat.isFile()) throw Note.fail("invalid-input", "inventory-source-not-regular-file")
    const actual = await realpath(absolute)
    if (!actual.startsWith(`${home}/`)) throw Note.fail("invalid-input", "inventory-source-path-escape")
    raw = await readFile(actual)
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code === "ENOENT") {
      return {
        target,
        entries: [],
        sourceHash: createHash("sha256").update("").digest("hex"),
        format: "v1-heading",
        scannedAt: options.convertedAt,
      }
    }
    if (cause instanceof Note.Error) throw cause
    throw Note.fail("io", "inventory-read")
  }
  let contents: string
  try {
    contents = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(raw)
  } catch {
    throw Note.fail("invalid-input", "legacy-journal-invalid-utf8")
  }
  const legacy = LegacyScanner.scan({ origin: relative, contents, scannedAt: options.convertedAt })
  const converted = convertLegacyEntries({
    sourceHash: legacy.sourceHash,
    entries: legacy.entries as readonly LegacyEntry[],
    convertedAt: options.convertedAt,
  })
  validateManifest({ entries: converted, expectedCount: legacy.entries.length })
  return {
    target,
    entries: converted,
    sourceHash: legacy.sourceHash,
    format: legacy.format,
    scannedAt: options.convertedAt,
  }
}

export async function exportScan(input: InventoryExportInput): Promise<{ destination: string; bytes: number }> {
  if (!input.destination.trim()) throw Note.fail("invalid-input", "inventory-destination-empty")
  const report = serializeReport(input, input.destination)
  const write = async () => {
    await mkdir(dirname(input.destination), { recursive: true, mode: 0o700 })
    await writeFile(input.destination, report, { encoding: "utf8", flag: "wx", mode: 0o600 })
    return { destination: input.destination, bytes: Buffer.byteLength(report, "utf8") }
  }
  const home = resolve(input.target.home)
  return resolve(input.destination).startsWith(resolve(home, "journal-backups") + "/")
    ? JournalDisk.withAdmission(home, Buffer.byteLength(report) * 2 + 64 * 1024, write)
    : write()
}

export async function exportBackup(input: { readonly scan: InventoryScan; readonly destination: string }) {
  const home = resolve(input.scan.target.home)
  const destination = resolve(input.destination)
  if (destination.startsWith(resolve(home, "journal-backups") + "/")) {
    const { absolute } = resolveTarget(input.scan.target)
    const info = await lstat(absolute)
    return JournalDisk.withAdmission(home, info.size * 2 + 64 * 1024, () => exportBackupUnchecked(input))
  }
  return exportBackupUnchecked(input)
}

async function exportBackupUnchecked(input: { readonly scan: InventoryScan; readonly destination: string }) {
  if (!input.destination.trim()) throw Note.fail("invalid-input", "inventory-backup-destination-empty")
  const { absolute } = resolveTarget(input.scan.target)
  let raw: Buffer
  try {
    raw = await readFile(absolute)
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code === "ENOENT") throw Note.fail("not-found", "legacy-journal-missing")
    throw Note.fail("io", "legacy-journal-backup-read")
  }
  const sourceHash = createHash("sha256").update(raw).digest("hex")
  if (sourceHash !== input.scan.sourceHash) throw Note.fail("conflict", "legacy-journal-changed-since-scan")
  const destination = resolve(input.destination)
  if (destination === absolute || destination.startsWith(`${absolute}/`))
    throw Note.fail("invalid-input", "legacy-backup-overwrites-source")
  const compressed = gzipSync(raw, { level: 9 })
  const checksum = createHash("sha256").update(compressed).digest("hex")
  const checksumPath = `${destination}.sha256`
  const staging = resolve(dirname(destination), `.journal-backup-${randomUUID()}`)
  let backupPublished = false
  try {
    await mkdir(dirname(destination), { recursive: true, mode: 0o700 })
    await mkdir(staging, { mode: 0o700 })
    const stagedBackup = resolve(staging, "JOURNAL.md.gz")
    const stagedChecksum = resolve(staging, "JOURNAL.md.gz.sha256")
    await writeFile(stagedBackup, compressed, { flag: "wx", mode: 0o600 })
    await writeFile(stagedChecksum, `${checksum}  ${destination.split(/[\\/]/u).at(-1)}\n`, {
      flag: "wx",
      mode: 0o600,
    })
    await link(stagedBackup, destination)
    backupPublished = true
    await link(stagedChecksum, checksumPath)
  } catch (cause) {
    if (backupPublished) await unlink(destination).catch(() => undefined)
    if ((cause as NodeJS.ErrnoException).code === "EEXIST")
      throw Note.fail("conflict", "legacy-backup-destination-exists")
    throw Note.fail("io", "legacy-journal-backup-write")
  } finally {
    await rm(staging, { recursive: true, force: true })
  }
  return { destination, checksumPath, sourceHash, checksum, bytes: compressed.byteLength }
}

export const Inventory = { scan, exportScan, exportBackup }
export * as InventoryNamespace from "./inventory"
