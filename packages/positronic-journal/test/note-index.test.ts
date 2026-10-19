import { expect, test } from "bun:test"
import { Database } from "bun:sqlite"
import { mkdir, readFile, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { NoteIndex, Paths } from "../src"
import { agent, serviceFixture } from "./fixture/service"

test("upgrades only journal projection tables, retains legacy/shared tables and rebuilds a lost index", async () => {
  await using f = await serviceFixture()
  const project = await f.run(f.projects.create({ name: "demo" }))
  const target = {
    key: project.projectKey,
    projectKey: project.projectKey,
    projectRoot: project.projectRoot,
    displayName: project.displayName,
  }
  const file = Paths.noteIndexPath(f.paths.home, target.key, target.projectRoot)
  await mkdir(join(project.projectRoot, ".positronic"), { recursive: true })
  const db = new Database(file, { create: true })
  db.exec(
    "CREATE TABLE journal_notes_v1 (bundle_id TEXT, note_id TEXT, revision TEXT, summary TEXT, content TEXT, PRIMARY KEY(bundle_id,note_id)); CREATE TABLE journal_entries (body TEXT); INSERT INTO journal_entries VALUES ('legacy'); CREATE TABLE unrelated (value TEXT); INSERT INTO unrelated VALUES ('keep'); PRAGMA user_version = 42",
  )
  const handle = await f.run(f.journal.request(target, agent))
  const saved = await f.run(
    f.journal.noteAppend(
      target,
      {
        requestId: handle.requestId,
        ifAbsent: true,
        input: { type: "Entry", body: "exact body", title: "full metadata" },
      },
      agent,
    ),
  )
  const state = JSON.parse(await readFile(join(Paths.operationalPath(f.paths.home, target.key), "state.json"), "utf8"))
  const document = await readFile(Paths.notePath(f.paths.home, target.key, saved.noteId), "utf8")
  expect(NoteIndex.read(file, state.bundleId)).toEqual([
    {
      noteId: saved.noteId,
      revision: saved.documentRevision,
      content: "exact body",
      document,
      conceptId: `notes/${saved.noteId}`,
    },
  ])
  expect(db.query("SELECT * FROM journal_index_schema").all()).toEqual([{ version: NoteIndex.SCHEMA_VERSION }])
  expect(db.query("SELECT * FROM journal_entries").all()).toEqual([{ body: "legacy" }])
  expect(db.query("SELECT * FROM unrelated").all()).toEqual([{ value: "keep" }])
  expect(db.query("PRAGMA user_version").get()).toEqual({ user_version: 42 })
  db.exec("UPDATE journal_notes_v1 SET content = 'corrupted projection'")
  expect((await f.run(f.journal.noteSearch(target, { text: "exact" }, agent))).total).toBe(1)
  db.exec("DROP TABLE journal_notes_v1")
  expect((await f.run(f.journal.noteSearch(target, { text: "exact" }, agent))).total).toBe(1)
  db.exec("INSERT INTO journal_notes_v1 VALUES ('" + state.bundleId + "', 'stale', '', '{}', '', '', '')")
  expect((await f.run(f.journal.noteList(target, {}, agent))).total).toBe(1)
  expect(NoteIndex.read(file, state.bundleId)).toHaveLength(1)
  db.close()
  await rm(file)
  expect((await f.run(f.journal.noteRead(target, saved.noteId, agent))).projectionStatus.index).toBe("current")
  await writeFile(Paths.notePath(f.paths.home, target.key, saved.noteId), "external invalid document")
  const page = await f.run(f.journal.noteSearch(target, {}, agent))
  expect(page.total).toBe(0)
  expect(page.projectionStatus.index).toBe("pending")
})
