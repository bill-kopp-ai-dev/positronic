import { createHash } from "node:crypto"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { dirname, resolve } from "node:path"
import { Note } from "./note"
import { LegacyScanner } from "./legacy-scanner"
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
  readonly format: "v1-heading" | "v1-frontmatter"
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
  if (relative.includes("\0")) throw Note.fail("invalid-input", "inventory-relative-bad-byte")
  return { absolute: resolve(target.home, relative), relative }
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
  let contents = ""
  try {
    contents = await readFile(absolute, "utf8")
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
    throw Note.fail("io", "inventory-read")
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
  await mkdir(dirname(input.destination), { recursive: true })
  await writeFile(input.destination, report, "utf8")
  return { destination: input.destination, bytes: Buffer.byteLength(report, "utf8") }
}

export const Inventory = { scan, exportScan }
export * as InventoryNamespace from "./inventory"