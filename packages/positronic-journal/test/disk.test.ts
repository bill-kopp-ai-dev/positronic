import { expect, test } from "bun:test"
import { link, mkdir, open, readFile, stat, symlink, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { JournalDisk, JournalOutbox, Note } from "../src"
import { serviceFixture, agent } from "./fixture/service"
import type { SourceDescription } from "../src/source"

test("disk overrides preserve approved ceilings, validate ordering and reserve recovery", () => {
  for (const input of [{ hardBytes: 750 * 1024 * 1024 }, { warnBytes: NaN }, { criticalBytes: 1 },
    { warnBytes: 0 }, { hardBytes: 1.5 }, { recoveryBytes: 1 }, { totalBytes: Infinity }])
    expect(() => JournalDisk.policy(input)).toThrow()
  const limits = JournalDisk.policy({ warnBytes: 128 * 1024, criticalBytes: 192 * 1024, hardBytes: 256 * 1024 })
  expect(() => JournalDisk.admit({ local: 192 * 1024, total: 0, reserved: 1, growth: 1, available: 1024 * 1024 }, limits)).toThrow()
  expect(() => JournalDisk.admit({ local: 0, total: 0, reserved: 0, growth: 1, available: 64 * 1024 }, limits)).toThrow()
  JournalDisk.admit({ local: 0, total: 0, reserved: 0, growth: 1, available: 64 * 1024 + 1 }, limits)
})

test("inventory separates archive/backups/state/Memory, measures allocated bytes and counts shared inodes once", async () => {
  await using f = await serviceFixture()
  const home = f.paths.home
  const files = ["journals/global/notes/a.md", "journals/global/_archive/202601/b.md", "journal-backups/old.gz",
    "journal-state/outbox.sqlite", "memory/generations/g1/memory.sqlite", "heartbeats/tasks.sqlite"]
  for (const file of files) {
    const path = join(home, file)
    await mkdir(join(path, ".."), { recursive: true })
    await writeFile(path, "1234567890")
  }
  const sharedIndex = join(home, "shared.sqlite")
  await link(join(home, "journal-state/outbox.sqlite"), sharedIndex)
  const result = await JournalDisk.usage(home, sharedIndex)
  expect(result.journalBytes).toBe(40)
  expect(result.observedBytes).toBe(20)
  expect(result.allocatedBytes).toBeGreaterThanOrEqual(60)
  expect(result.memoryQuotaEnforced).toBe(false)
  expect(result.coverage).toBe("partial")
  expect(result.categories.find((c) => c.category === "archive")?.apparentBytes).toBe(10)
  expect(result.categories.some((c) => c.category === "shared-project-index")).toBe(false)
  await symlink(join(home, "memory"), join(home, "journals/link"))
  await expect(JournalDisk.usage(home)).rejects.toMatchObject({ code: "unsafe-path" })
})

test("private disk statistics require an administrator and housekeeping retains files byte-for-byte", async () => {
  await using f = await serviceFixture()
  const target = { key: "global", displayName: "Global" }
  const saved = await f.run(f.journal.noteAppend(target, {
    requestId: (await f.run(f.journal.request(target, agent))).requestId, ifAbsent: true,
    input: { type: "JournalEntry:Agent", body: "retained" },
  }, agent))
  await expect(f.run(f.journal.storageStats(target, agent))).rejects.toMatchObject({ code: "journal-stats-admin-only" })
  const operator: Note.Principal = { ...agent, invoker: "operator", id: "operator", maintenance: true, stats: true }
  const result = await f.run(f.journal.storageStats(target, operator))
  expect(result.disk.memoryQuotaEnforced).toBe(false)
  expect(result.limitBytes).toBe(16 * 1024 * 1024)
  expect(result.disk.policy.warnBytes).toBeLessThan(result.disk.policy.criticalBytes)
  const note = await f.run(f.journal.noteRead(target, saved.noteId, operator))
  const path = join(f.paths.home, "journals/global", note.summary.conceptId + ".md")
  const before = await readFile(path)
  const retained = ["memory/generations/leased/graph.json", "memory/leases/live.json", "journal-backups/original.gz"]
  for (const name of retained) {
    const file = join(f.paths.home, name)
    await mkdir(join(file, ".."), { recursive: true })
    await writeFile(file, "retained with live lease")
  }
  const maintenance = await f.run(f.journal.repoMaintenance(target, { dryRun: false, action: "rebuild-index" }, operator))
  expect(maintenance.purgeEnabled).toBe(false)
  expect(await readFile(path)).toEqual(before)
  expect(await stat(join(f.paths.home, "journals/global/.git")).catch(() => null)).toBeNull()
  for (const name of retained) expect(await readFile(join(f.paths.home, name), "utf8")).toBe("retained with live lease")
})

test("outbox admission shares Journal quota, accounts for backups and outstanding recovery reservations", async () => {
  await using f = await serviceFixture()
  const target = { key: "global", displayName: "Global" }
  await f.run(f.journal.noteAppend(target, { requestId: (await f.run(f.journal.request(target, agent))).requestId,
    ifAbsent: true, input: { type: "JournalEntry:Agent", body: "canonical content" } }, agent))
  const source: SourceDescription = { bundleId: "bundle", noteId: "note", sourceId: "source", sourceRevision: "a".repeat(64),
    access: "global", observedAt: "2026-10-15T00:00:00Z", title: "title", summary: "summary", content: "content", metadata: {}, links: [] }
  const box = new JournalOutbox.Outbox(join(f.paths.home, "journal-state/outbox.sqlite"))
  const initial = await box.enqueue({ source, authorizationRevision: "v1" })
  await mkdir(join(f.paths.home, "journal-backups"), { recursive: true })
  const backup = await open(join(f.paths.home, "journal-backups/retained.gz"), "w")
  await backup.truncate(Note.LIMITS.totalBytes)
  await backup.close()
  await expect(box.enqueue({ source: { ...source, sourceId: "new" }, authorizationRevision: "v1" })).rejects.toMatchObject({ code: "journal-disk-capacity" })
  const newBackup = join(f.paths.home, "journal-backups/rejected.gz")
  await expect(JournalDisk.withAdmission(f.paths.home, 1024, () => writeFile(newBackup, "denied"))).rejects.toMatchObject({ code: "journal-disk-capacity" })
  expect(await stat(newBackup).catch(() => null)).toBeNull()
  // At capacity, consultation of a committed intent does not create another row.
  expect((await box.enqueue({ source, authorizationRevision: "v1" })).id).toBe(initial.id)
  expect(await stat(join(f.paths.home, "journal-backups/retained.gz"))).toBeDefined()
})

test("runtime maintenance delegation binds the action, note and revision and cannot write factual content", async () => {
  await using f = await serviceFixture()
  const target = { key: "global", displayName: "Global" }
  const note = await f.run(f.journal.noteAppend(target, { requestId: (await f.run(f.journal.request(target, agent))).requestId,
    ifAbsent: true, input: { type: "JournalEntry:Agent", body: "canonical" } }, agent))
  const principal: Note.Principal = { ...agent, invoker: "runtime", setLifecycle: true, archive: true,
    delegation: { task: "memory-maintenance", key: "bounded-cooling", action: "cool", noteId: note.noteId, revision: note.documentRevision },
    revalidate: async () => true }
  const request = await f.run(f.journal.request(target, principal))
  await expect(f.run(f.journal.noteAppend(target, { requestId: request.requestId, ifAbsent: true,
    input: { type: "JournalEntry:Agent", body: "forged synthesis" } }, principal))).rejects.toMatchObject({ reason: "forbidden" })
  await expect(f.run(f.journal.noteDelete(target, note.noteId, { requestId: request.requestId,
    expectedRevision: note.documentRevision, reason: "not delegated" }, principal))).rejects.toMatchObject({ reason: "forbidden" })
  const cooled = await f.run(f.journal.setLifecycle(target, note.noteId, { requestId: request.requestId,
    expectedRevision: note.documentRevision, lifecycle: "cold", reason: "delegated cooling" }, principal))
  expect(cooled.committed).toBe(true)
  expect((await f.run(f.journal.noteRead(target, note.noteId, agent))).body).toBe("canonical")
  await expect(f.run(f.journal.request(target, { ...principal, revalidate: async () => false }))).rejects.toMatchObject({ code: "authorization-changed" })
})
