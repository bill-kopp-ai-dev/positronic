import type { Argv } from "yargs"
import { Effect } from "effect"
import { chmod, mkdir, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { JournalSource, Note } from "@positronic/journal"
import { JournalAccess } from "@/positronic/journal/access"
import { MemoryRuntime } from "@/positronic/memory/runtime"
import { Paths } from "@positronic/projects"
import { cmd } from "./cmd"
import { CliError, effectCmd } from "../effect-cmd"
import { PositronicJournalNoteCommand } from "./positronic-journal-note"

const ProjectionRepairCommand = effectCmd({
  command: "projection-repair",
  describe: "locally reproject eligible global Journal notes into Memory",
  instance: false,
  builder: (yargs: Argv) => yargs.strict()
    .option("apply", { type: "boolean", default: false, describe: "enqueue and publish the listed sources" })
    .option("limit", { type: "number", default: 115, describe: "maximum number of notes to inspect or apply (1–115)" })
    .option("batch-size", { type: "number", default: 5, describe: "report progress after each bounded group" })
    .option("audit-file", { type: "string", describe: "private local audit snapshot path" }),
  handler: Effect.fn("Cli.journal.projectionRepair")(function* (args) {
    if (!Number.isSafeInteger(args.limit) || args.limit < 1 || args.limit > 115)
      return yield* new CliError({ message: "--limit must be an integer from 1 to 115" })
    if (!Number.isSafeInteger(args["batch-size"]) || args["batch-size"] < 1 || args["batch-size"] > 10)
      return yield* new CliError({ message: "--batch-size must be an integer from 1 to 10" })

    const access = yield* JournalAccess.Service
    const operator = { invoker: "operator" as const }
    const candidates: Note.Summary[] = []
    let cursor: string | undefined
    let bundleID: string | null = null
    let bundleGeneration = ""
    do {
      const page = yield* access.noteList("global", { lifecycle: "active", archive: false, limit: Note.LIMITS.page, cursor }, operator)
        .pipe(Effect.mapError((cause) => new CliError({ message: `Journal inventory failed: ${cause.code}` })))
      if (bundleGeneration && (bundleGeneration !== page.generation || bundleID !== page.bundle.id))
        return yield* new CliError({ message: "Journal changed during inventory; no projection was applied" })
      bundleGeneration = page.generation
      bundleID = page.bundle.id
      candidates.push(...page.items)
      cursor = page.nextCursor
    } while (cursor && candidates.length < args.limit)
    const selected = candidates.slice(0, args.limit)
    if (!bundleID) return yield* new CliError({ message: "Global Journal bundle is missing" })
    const snapshot: Array<{ noteId: string; sourceId: string; revision: string; projection: string; suppressed: boolean }> = []
    for (const note of selected) {
      const detail = yield* access.noteRead("global", note.noteId, operator)
        .pipe(Effect.mapError((cause) => new CliError({ message: `Journal snapshot failed: ${cause.code}` })))
      snapshot.push({
        noteId: note.noteId,
        sourceId: JournalSource.stableSourceID(bundleID, note.noteId),
        revision: note.documentRevision,
        projection: detail.projectionStatus.memoryDiagnostic?.state ?? detail.projectionStatus.memory,
        suppressed: detail.projectionStatus.memoryDiagnostic?.state === "ineligible",
      })
    }
    const memoryRuntime = yield* MemoryRuntime.Storage
    const memory = yield* memoryRuntime.global().pipe(Effect.flatMap((storage) => storage.manifest()))
      .pipe(Effect.mapError(() => new CliError({ message: "Global Memory manifest unavailable" })))
    const auditPath = args["audit-file"] ?? join(Paths.resolvePositronicPaths().home, "journal-state", `projection-repair-${Date.now()}.json`)
    const audit = {
      capturedAt: new Date().toISOString(),
      target: "global",
      bundleID,
      bundleGeneration,
      memoryGeneration: memory.generation ?? null,
      inspected: selected.length,
      eligible: snapshot.filter((item) => !item.suppressed).length,
      suppressed: snapshot.filter((item) => item.suppressed).length,
      notes: snapshot,
    }
    yield* Effect.tryPromise({
      try: async () => {
        await mkdir(dirname(auditPath), { recursive: true, mode: 0o700 })
        await writeFile(auditPath, JSON.stringify(audit, null, 2), { mode: 0o600 })
        await chmod(auditPath, 0o600)
      },
      catch: () => new CliError({ message: "Could not write private Journal repair audit" }),
    })
    const eligible = selected.filter((note) => !snapshot.find((item) => item.noteId === note.noteId)?.suppressed)
    const report = { mode: args.apply ? "apply" : "dry-run", inspected: selected.length, eligible: eligible.length, suppressed: selected.length - eligible.length, auditFile: auditPath, synced: 0, pending: 0, unavailable: 0 }
    if (!args.apply) {
      console.log(JSON.stringify(report, null, 2))
      return
    }

    for (let offset = 0; offset < eligible.length; offset += args["batch-size"]) {
      const batch = eligible.slice(offset, offset + args["batch-size"])
      for (const note of batch) {
        const projection = yield* access.reproject("global", note.noteId, note.documentRevision, operator)
          .pipe(Effect.mapError((cause) => new CliError({ message: `Projection stopped safely: ${cause.code}` })))
        if (projection.memory === "synced") report.synced++
        else if (projection.memory === "pending") report.pending++
        else report.unavailable++
      }
      console.log(JSON.stringify({ completed: Math.min(offset + batch.length, eligible.length), total: eligible.length, synced: report.synced, pending: report.pending, unavailable: report.unavailable }))
    }
    console.log(JSON.stringify(report, null, 2))
  }),
})

export const PositronicJournalCommand = cmd({
  command: "journal",
  describe: "read OKF notes or request agent writing through the authenticated server",
  builder: (yargs: Argv) => yargs.strict().command(PositronicJournalNoteCommand).command(ProjectionRepairCommand).demandCommand(),
  async handler() {},
})
