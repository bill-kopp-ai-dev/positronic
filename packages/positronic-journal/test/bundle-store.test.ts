import { describe, expect, test } from "bun:test"
import { Database } from "bun:sqlite"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, symlink, truncate, writeFile } from "node:fs/promises"
import { hostname, tmpdir } from "node:os"
import { join } from "node:path"
import { Effect, Fiber } from "effect"
import { BundleJournalStore, type Options } from "../src/bundle-store"
import { Note } from "../src/note"
import { fingerprint } from "../src/schema"
import { Okf } from "../src/okf"

const target: Note.Target = { key: "global", displayName: "Global" }
const agent: Note.Principal = {
  id: "session:a",
  invoker: "agent",
  sessionID: "a",
  read: true,
  provenance: true,
  append: true,
  update: true,
  archive: false,
  authorizationRevision: "one",
}
const operator: Note.Principal = {
  ...agent,
  id: "operator",
  invoker: "operator",
  sessionID: undefined,
  append: false,
  update: false,
  archive: true,
}
const run = Effect.runPromise
const rejected = <A>(effect: Effect.Effect<A, Note.Error>) => run(Effect.flip(effect))
async function fixture(options: Partial<Options> = {}) {
  const home = await mkdtemp(join(tmpdir(), "journal-bundle-"))
  const store = new BundleJournalStore({ home, enabled: () => true, ...options })
  const append = async (body = "concurrent") => {
    const handle = await run(store.request(target, agent))
    return run(
      store.noteAppend(
        target,
        { requestId: handle.requestId, ifAbsent: true, input: { type: "JournalEntry:Agent", body } },
        agent,
      ),
    )
  }
  return {
    home,
    store,
    append,
    async [Symbol.asyncDispose]() {
      await rm(home, { recursive: true, force: true })
    },
  }
}
describe("private OKF bundle", () => {
  test("suspicion is durable, idempotent, indexed and blocks projection until operator review", async () => {
    await using f = await fixture()
    const handle = await run(f.store.request(target, agent))
    const input = {
      requestId: handle.requestId,
      ifAbsent: true as const,
      input: {
        type: "JournalEntry:Agent",
        description: "O teste dos servidores de clima confirmou respostas para todas as consultas realizadas 两条.",
        body: "O teste de funcionamento confirmou o estado dos servidores de clima e mapas, com respostas válidas 两条 para as chamadas realizadas.",
      },
    }
    const saved = await run(f.store.noteAppend(target, input, agent))
    expect(saved.contentAssessment?.state).toBe("review-required")
    expect(await run(f.store.noteAppend(target, input, agent))).toEqual(saved)
    const detail = await run(f.store.noteRead(target, saved.noteId, agent))
    expect(detail.summary.pendingReview).toBe(true)
    expect(Okf.parse(detail.document).metadata.review).toHaveLength(1)
    expect((await rejected(f.store.noteSource(target, saved.noteId, agent))).code).toBe("journal-source-ineligible")
    const update = await run(f.store.request(target, agent))
    const result = await run(
      f.store.noteUpdate(
        target,
        saved.noteId,
        {
          requestId: update.requestId,
          expectedRevision: saved.documentRevision,
          input: {
            type: "JournalEntry:Agent",
            description: "Descrição corrigida",
            body: "Conteúdo corrigido com base nos resultados registrados.",
          },
        },
        agent,
      ),
    )
    expect(result.contentAssessment?.state).toBe("no-signal")
    // Editing the payload does not grant the author operator review powers.
    expect((await run(f.store.noteRead(target, saved.noteId, agent))).summary.pendingReview).toBe(true)
    const reviewer = { ...operator, review: true }
    const request = await run(f.store.request(target, reviewer))
    const review = (Okf.parse(detail.document).metadata.review as { id: string }[])[0]
    await run(
      f.store.resolveReview(
        target,
        saved.noteId,
        {
          requestId: request.requestId,
          expectedRevision: result.documentRevision,
          reviewId: review.id,
          status: "resolved",
          reason: "Correção conferida contra a evidência original",
        },
        reviewer,
      ),
    )
    expect((await run(f.store.noteSource(target, saved.noteId, agent))).content).toContain("Conteúdo corrigido")
    expect((await run(f.store.noteIndex(target, {}, agent))).markdown).toContain("Descrição corrigida")
  })
  test("publication refuses a note ID collision introduced after durable intent", async () => {
    let collided = ""
    await using f = await fixture({
      fault: (point) => {
        if (point !== "intent") return
        const state = JSON.parse(readFileSync(join(f.home, "journal-state/global/state.json"), "utf8"))
        const after = state.operations.at(-1).after
        collided = join(f.home, "journals/global", after.path)
        mkdirSync(join(f.home, "journals/global/notes"), { recursive: true, mode: 0o700 })
        writeFileSync(collided, "do not overwrite", { mode: 0o600 })
      },
    })
    await expect(f.append()).rejects.toMatchObject({ reason: "conflict", code: "note-collision" })
    expect(await readFile(collided, "utf8")).toBe("do not overwrite")
  })
  test("disabled mode creates no journal state", async () => {
    await using f = await fixture({ enabled: () => false })
    expect((await rejected(f.store.noteList(target, {}, agent))).code).toBe("journal-disabled")
    expect(await readdir(f.home)).toEqual([])
  })
  test("quota accounts for backup files and refuses growth before a new intention", async () => {
    await using f = await fixture()
    await mkdir(join(f.home, "journal-backups"), { mode: 0o700 })
    const backup = join(f.home, "journal-backups/bounded.bin")
    await writeFile(backup, "")
    await truncate(backup, Note.LIMITS.totalBytes)
    const handle = await run(f.store.request(target, agent))
    expect(
      (
        await rejected(
          f.store.noteAppend(
            target,
            { requestId: handle.requestId, ifAbsent: true, input: { type: "Entry", body: "new" } },
            agent,
          ),
        )
      ).reason,
    ).toBe("journal-full")
    expect((await run(f.store.noteList(target, {}, agent))).total).toBe(0)
    expect(await readdir(join(f.home, "journals/global"))).toEqual([])
  })
  test("another bundle cannot consume capacity reserved by a pending committed operation", async () => {
    let failIndex = false
    await using f = await fixture({
      fault: (point) => {
        if (point === "state" && failIndex) throw new Error("index unavailable")
      },
    })
    for (let i = 0; i < 20; i++) await f.append("x".repeat(1000))
    failIndex = true
    const pending = await f.append("pending projection")
    expect(pending.projectionStatus.index).toBe("pending")
    const stateFile = join(f.home, "journal-state/global/state.json")
    const state = JSON.parse(await readFile(stateFile, "utf8")) as {
      operations: { id: string; reservedBytes: number }[]
    }
    const reserved = state.operations.find((operation) => operation.id === pending.operationId)!.reservedBytes
    expect(reserved).toBeGreaterThan(100_000)
    let used = 0
    for await (const path of new Bun.Glob("**/*").scan({ cwd: f.home, dot: true, onlyFiles: true }))
      used += Bun.file(join(f.home, path)).size
    await mkdir(join(f.home, "journal-backups"), { mode: 0o700 })
    const backup = join(f.home, "journal-backups/capacity.bin")
    await writeFile(backup, "")
    await truncate(backup, Note.LIMITS.totalBytes - used - Note.LIMITS.recoveryBytes - Math.floor(reserved / 2))
    const other: Note.Target = { key: "other", displayName: "Other" }
    const handle = await run(f.store.request(other, agent))
    expect(
      (
        await rejected(
          f.store.noteAppend(
            other,
            { requestId: handle.requestId, ifAbsent: true, input: { type: "Entry", body: "competing" } },
            agent,
          ),
        )
      ).reason,
    ).toBe("journal-full")
    expect(
      (JSON.parse(await readFile(stateFile, "utf8")) as typeof state).operations.find(
        (operation) => operation.id === pending.operationId,
      )!.reservedBytes,
    ).toBe(reserved)
  })
  test("an old timestamp never permits stealing a live writer's lock", async () => {
    await using f = await fixture()
    const lock = join(f.home, "journal-state/.write-lock")
    await mkdir(lock, { recursive: true, mode: 0o700 })
    const owner = JSON.stringify({
      token: "live",
      pid: process.pid,
      host: hostname(),
      startedAt: "2000-01-01T00:00:00Z",
    })
    await writeFile(join(lock, "owner.json"), owner, { mode: 0o600 })
    expect((await rejected(f.store.noteList(target, {}, agent))).code).toBe("journal-busy")
    expect(await readFile(join(lock, "owner.json"), "utf8")).toBe(owner)
  })
  test("commits canonical notes and indexes independently of legacy journal tables", async () => {
    await using f = await fixture()
    const result = await f.append("verificação 東京")
    expect(result.committed).toBe(true)
    expect(result.projectionStatus).toEqual({ index: "current", memory: "pending" })
    const detail = await run(f.store.noteRead(target, result.noteId, agent))
    expect(detail.document).toContain("session:a")
    expect(detail.body).toBe("verificação 東京")
    const reopened = new BundleJournalStore({ home: f.home, enabled: () => true })
    expect((await run(reopened.noteSearch(target, { text: "東京" }, operator))).items[0].documentRevision).toBe(
      result.documentRevision,
    )
    const db = new Database(join(f.home, "journal-state/global/state.sqlite"))
    db.exec("CREATE TABLE unrelated (value TEXT); INSERT INTO unrelated VALUES ('keep')")
    db.close()
    await f.append("next")
    const existing = new Database(join(f.home, "journal-state/global/state.sqlite"))
    expect(existing.query("SELECT value FROM unrelated").get()).toEqual({ value: "keep" })
    existing.close()
  })
  test("project projection uses the shared capsule database and preserves existing tables", async () => {
    await using f = await fixture()
    const project: Note.Target = {
      key: "demo",
      projectKey: "demo",
      projectRoot: join(f.home, "project"),
      displayName: "Demo",
    }
    await mkdir(join(project.projectRoot!, ".positronic"), { recursive: true, mode: 0o700 })
    const indexPath = join(project.projectRoot!, ".positronic/state.sqlite")
    const db = new Database(indexPath, { create: true })
    db.exec("CREATE TABLE journal_entries (body TEXT); INSERT INTO journal_entries VALUES ('legacy remains')")
    db.close()
    const handle = await run(f.store.request(project, agent))
    await run(
      f.store.noteAppend(
        project,
        { requestId: handle.requestId, ifAbsent: true, input: { type: "Entry", body: "new" } },
        agent,
      ),
    )
    const existing = new Database(indexPath)
    expect(existing.query("SELECT body FROM journal_entries").get()).toEqual({ body: "legacy remains" })
    expect(existing.query("SELECT COUNT(*) AS total FROM journal_notes_v1").get()).toEqual({ total: 1 })
    existing.close()
    expect(await Bun.file(join(f.home, "journal-state/demo/state.sqlite")).exists()).toBe(false)
  })
  test("serializes identical requestIds across instances and rejects changed payloads", async () => {
    await using f = await fixture()
    const handle = await run(f.store.request(target, agent))
    const input: Note.Append = { requestId: handle.requestId, ifAbsent: true, input: { type: "Entry", body: "once" } }
    const other = new BundleJournalStore({ home: f.home, enabled: () => true })
    const results = await Promise.all([
      run(f.store.noteAppend(target, input, agent)),
      run(other.noteAppend(target, input, agent)),
    ])
    expect(results[0]).toEqual(results[1])
    expect((await run(f.store.noteList(target, {}, agent))).total).toBe(1)
    expect(
      (await rejected(other.noteAppend(target, { ...input, input: { type: "Entry", body: "different" } }, agent))).code,
    ).toBe("idempotency-conflict")
  })
  test("multiprocess writers cannot reserve the same request twice", async () => {
    await using f = await fixture()
    const handle = await run(f.store.request(target, agent))
    const children = [1, 2].map(() =>
      Bun.spawn([process.execPath, join(import.meta.dir, "fixture/bundle-writer.ts")], {
        env: { ...process.env, JOURNAL_TEST_HOME: f.home, JOURNAL_TEST_REQUEST: handle.requestId },
        stdout: "pipe",
        stderr: "pipe",
      }),
    )
    const outputs = await Promise.all(
      children.map(async (child) => ({
        status: await child.exited,
        stdout: await new Response(child.stdout).text(),
        stderr: await new Response(child.stderr).text(),
      })),
    )
    expect(outputs.map((output) => [output.status, output.stderr])).toEqual([
      [0, ""],
      [0, ""],
    ])
    expect(JSON.parse(outputs[0].stdout).noteId).toBe(JSON.parse(outputs[1].stdout).noteId)
    expect((await run(f.store.noteList(target, {}, agent))).total).toBe(1)
  })
  test("actual writer death before/after publication releases only a dead owner's lock and recovers", async () => {
    for (const point of ["intent", "publish"]) {
      await using f = await fixture()
      const handle = await run(f.store.request(target, agent))
      const child = Bun.spawn([process.execPath, join(import.meta.dir, "fixture/bundle-writer.ts")], {
        env: {
          ...process.env,
          JOURNAL_TEST_HOME: f.home,
          JOURNAL_TEST_REQUEST: handle.requestId,
          JOURNAL_TEST_CRASH: point,
        },
        stdout: "pipe",
        stderr: "pipe",
      })
      expect(await child.exited).toBe(29)
      const result = await run(f.store.operation(target, { requestId: handle.requestId }, agent))
      expect(result.committed).toBe(point === "publish")
      expect((await run(f.store.noteList(target, {}, agent))).total).toBe(point === "publish" ? 1 : 0)
    }
  })
  test("CAS admits only one writer against the same complete revision", async () => {
    await using f = await fixture()
    const original = await f.append()
    const requests = await Promise.all([run(f.store.request(target, agent)), run(f.store.request(target, agent))])
    const updates = await Promise.all(
      requests.map((request, index) =>
        run(
          Effect.result(
            f.store.noteUpdate(
              target,
              original.noteId,
              {
                requestId: request.requestId,
                expectedRevision: original.documentRevision,
                input: { type: "Entry", body: `version-${index}` },
              },
              agent,
            ),
          ),
        ),
      ),
    )
    expect(updates.filter((item) => item._tag === "Success")).toHaveLength(1)
    expect(updates.filter((item) => item._tag === "Failure")).toHaveLength(1)
  })
  test("post-publication failure reports commit and restart recovers operation without duplicating", async () => {
    await using f = await fixture({
      fault: (point) => {
        if (point === "publish") throw new Error("crash secret path")
      },
    })
    const handle = await run(f.store.request(target, agent))
    const input: Note.Append = {
      requestId: handle.requestId,
      ifAbsent: true,
      input: { type: "Entry", body: "survives" },
    }
    const committed = await run(f.store.noteAppend(target, input, agent))
    expect(committed.committed).toBe(true)
    expect(committed.projectionStatus.index).toBe("pending")
    const next = new BundleJournalStore({ home: f.home, enabled: () => true })
    expect((await run(next.operation(target, { requestId: handle.requestId }, agent))).committed).toBe(true)
    expect((await run(next.noteAppend(target, input, agent))).noteId).toBe(committed.noteId)
    expect((await run(next.noteSearch(target, { text: "survives" }, agent))).total).toBe(1)
  })
  test("revocation after durable intent is checked again immediately before rename", async () => {
    let allowed = true
    await using f = await fixture({
      fault: (point) => {
        if (point === "intent") allowed = false
      },
    })
    const principal = { ...agent, revalidate: async () => allowed }
    const handle = await run(f.store.request(target, principal))
    expect(
      (
        await rejected(
          f.store.noteAppend(
            target,
            { requestId: handle.requestId, ifAbsent: true, input: { type: "Entry", body: "revoked" } },
            principal,
          ),
        )
      ).code,
    ).toBe("authorization-changed")
    const restarted = new BundleJournalStore({ home: f.home, enabled: () => true })
    expect((await run(restarted.operation(target, { requestId: handle.requestId }, agent))).committed).toBe(false)
    expect((await run(restarted.noteList(target, {}, agent))).total).toBe(0)
  })
  test("client cancellation holds the writer lock until the accepted mutation finishes", async () => {
    await using f = await fixture()
    const handle = await run(f.store.request(target, agent))
    const ready = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    let checks = 0
    const principal = {
      ...agent,
      revalidate: async () => {
        if (++checks === 2) {
          ready.resolve()
          await release.promise
        }
        return true
      },
    }
    const fiber = Effect.runFork(
      f.store.noteAppend(
        target,
        { requestId: handle.requestId, ifAbsent: true, input: { type: "Entry", body: "finish after cancellation" } },
        principal,
      ),
    )
    await ready.promise
    const cancelled = run(Fiber.interrupt(fiber))
    await Promise.resolve()
      .then(async () => {
        expect(await Bun.file(join(f.home, "journal-state/.write-lock/owner.json")).exists()).toBe(true)
      })
      .finally(async () => {
        release.resolve()
        await cancelled
      })
    expect((await run(f.store.operation(target, { requestId: handle.requestId }, agent))).committed).toBe(true)
  })
  test("an external edit after intent is not silently overwritten by publication", async () => {
    let path: string | undefined
    await using f = await fixture({
      fault: (point) => {
        if (point === "intent" && path) writeFileSync(path, "external owner edit")
      },
    })
    const saved = await f.append()
    path = join(f.home, "journals/global/notes", `${saved.noteId}.md`)
    const handle = await run(f.store.request(target, agent))
    expect(
      (
        await rejected(
          f.store.noteUpdate(
            target,
            saved.noteId,
            {
              requestId: handle.requestId,
              expectedRevision: saved.documentRevision,
              input: { type: "Entry", body: "replacement" },
            },
            agent,
          ),
        )
      ).code,
    ).toBe("external-divergence")
    expect(await readFile(path, "utf8")).toBe("external owner edit")
  })
  test("unpublished intent is interrupted on restart, never written under old grants", async () => {
    await using f = await fixture({
      fault: (point) => {
        if (point === "intent") throw new Error("crash")
      },
    })
    const handle = await run(f.store.request(target, agent))
    const input: Note.Append = {
      requestId: handle.requestId,
      ifAbsent: true,
      input: { type: "Entry", body: "not committed" },
    }
    expect((await rejected(f.store.noteAppend(target, input, agent))).reason).toBe("io")
    const next = new BundleJournalStore({ home: f.home, enabled: () => true })
    expect((await run(next.operation(target, { requestId: handle.requestId }, agent))).state).toBe("interrupted")
    expect((await run(next.noteAppend(target, input, agent))).committed).toBe(false)
    expect((await run(next.noteList(target, {}, agent))).total).toBe(0)
  })
  test("ACL filters summaries, search, counts, index and operations before paging", async () => {
    await using f = await fixture()
    const other = { ...agent, id: "session:b", sessionID: "b" }
    const empty = await run(f.store.noteList(target, {}, other))
    const result = await f.append("PRIVATE_MARKER")
    expect(await run(f.store.noteList(target, {}, other))).toEqual(empty)
    expect(result.operationalRevision).toBe(1)
    expect((await run(f.store.noteSearch(target, { text: "PRIVATE_MARKER" }, other))).items).toEqual([])
    expect((await run(f.store.noteIndex(target, {}, other))).markdown).not.toContain(result.noteId)
    expect((await rejected(f.store.noteRead(target, result.noteId, other))).reason).toBe("not-found")
    expect((await rejected(f.store.operation(target, { operationId: result.operationId }, other))).reason).toBe(
      "not-found",
    )
    expect((await rejected(f.store.noteRead(target, result.noteId, { ...agent, provenance: false }))).reason).toBe(
      "not-found",
    )
  })
  test("cursor binds policy and generation; external edits are quarantined", async () => {
    await using f = await fixture()
    const first = await f.append("first")
    await f.append("second")
    const page = await run(f.store.noteList(target, { limit: 1 }, agent))
    expect(page.nextCursor).toBeDefined()
    expect(
      (
        await rejected(
          f.store.noteList(
            target,
            { limit: 1, cursor: page.nextCursor },
            { ...agent, authorizationRevision: "revoked" },
          ),
        )
      ).code,
    ).toBe("cursor-stale")
    const path = join(f.home, "journals/global/notes", `${first.noteId}.md`)
    await writeFile(path, (await readFile(path, "utf8")).replace("first", "EXTERNAL_PRIVATE_MARKER"))
    expect((await rejected(f.store.noteRead(target, first.noteId, agent))).code).toBe("external-divergence")
    expect((await run(f.store.noteSearch(target, { text: "EXTERNAL_PRIVATE_MARKER" }, agent))).total).toBe(0)
    expect((await rejected(f.store.noteList(target, { limit: 1, cursor: page.nextCursor }, agent))).code).toBe(
      "cursor-stale",
    )
  })
  test("archive moves Concept ID but preserves logical ID and supports idempotent recovery", async () => {
    await using f = await fixture()
    const note = await f.append()
    const request = await run(f.store.request(target, operator))
    const input = { requestId: request.requestId, expectedRevision: note.documentRevision, reason: "retire" }
    const archived = await run(f.store.noteDelete(target, note.noteId, input, operator))
    expect(archived.noteId).toBe(note.noteId)
    expect((await run(f.store.noteRead(target, note.noteId, operator))).summary.conceptId).toStartWith("_archive/")
    expect((await run(f.store.noteList(target, {}, operator))).total).toBe(0)
    expect((await run(f.store.noteList(target, { archive: true }, operator))).total).toBe(1)
    expect(await run(f.store.noteDelete(target, note.noteId, input, operator))).toEqual(archived)
  })
  test("persisted protection cannot be bypassed by update/archive or a YAML edit", async () => {
    await using f = await fixture()
    const saved = await f.append()
    const file = join(f.home, "journals/global/notes", `${saved.noteId}.md`)
    const parsed = Okf.parse(await readFile(file, "utf8"))
    const protectedDocument = Okf.serialize({ ...parsed.metadata, protected: true }, parsed.body)
    await writeFile(file, protectedDocument)
    const statePath = join(f.home, "journal-state/global/state.json")
    const state = JSON.parse(await readFile(statePath, "utf8")) as {
      notes: { noteId: string; revision: string; protected: boolean }[]
    }
    state.notes[0].revision = fingerprint(protectedDocument)
    state.notes[0].protected = true
    await writeFile(statePath, JSON.stringify(state))
    const update = await run(f.store.request(target, agent))
    expect(
      (
        await rejected(
          f.store.noteUpdate(
            target,
            saved.noteId,
            {
              requestId: update.requestId,
              expectedRevision: fingerprint(protectedDocument),
              input: { type: "Entry", body: "rewrite" },
            },
            agent,
          ),
        )
      ).code,
    ).toBe("note-protected")
    const archive = await run(f.store.request(target, operator))
    expect(
      (
        await rejected(
          f.store.noteDelete(
            target,
            saved.noteId,
            { requestId: archive.requestId, expectedRevision: fingerprint(protectedDocument), reason: "remove" },
            operator,
          ),
        )
      ).code,
    ).toBe("note-protected")
    await writeFile(file, protectedDocument.replace("protected: true", "protected: false"))
    expect((await rejected(f.store.noteRead(target, saved.noteId, agent))).code).toBe("external-divergence")
  })
  test("signed request ownership/expiry cannot be reset by replay or a different target", async () => {
    let now = 1_800_000_000_000
    await using f = await fixture({ now: () => now })
    const handle = await run(f.store.request(target, agent))
    const input: Note.Append = { requestId: handle.requestId, ifAbsent: true, input: { type: "Entry", body: "one" } }
    expect((await rejected(f.store.noteAppend({ ...target, key: "different" }, input, agent))).code).toBe(
      "request-owner",
    )
    expect((await rejected(f.store.noteAppend(target, input, { ...agent, id: "different" }))).code).toBe(
      "request-owner",
    )
    await run(f.store.noteAppend(target, input, agent))
    now = handle.expiresAt
    expect((await rejected(f.store.noteAppend(target, input, agent))).code).toBe("request-expired")
    expect((await run(f.store.noteList(target, {}, agent))).total).toBe(1)
  })
  test("unsafe IDs/symlinks and unknown documents cannot acquire authorization", async () => {
    await using f = await fixture()
    const note = await f.append()
    for (const id of ["../escape", "%2e%2e", "%252f", "a/b", "a\0b"])
      expect((await rejected(f.store.noteRead(target, id, agent))).reason).toBe("invalid-input")
    await symlink(join(f.home, "journal-state/global/state.json"), join(f.home, "journals/global/notes", "outside.md"))
    expect((await rejected(f.store.noteRead(target, "outside", agent))).reason).toBe("not-found")
    await rm(join(f.home, "journals/global/notes", `${note.noteId}.md`))
    await symlink(
      join(f.home, "journal-state/global/state.json"),
      join(f.home, "journals/global/notes", `${note.noteId}.md`),
    )
    expect((await rejected(f.store.noteRead(target, note.noteId, agent))).code).toBe("unsafe-path")
  })
  test("rejects unconverted legacy without altering it and fails closed on permissive state", async () => {
    await using f = await fixture()
    await mkdir(join(f.home, "journals/global"), { recursive: true })
    await writeFile(join(f.home, "journals/global/JOURNAL.md"), "legacy")
    expect((await rejected(f.store.noteList(target, {}, operator))).code).toBe("legacy-conversion-required")
    expect(await readFile(join(f.home, "journals/global/JOURNAL.md"), "utf8")).toBe("legacy")
    await rm(join(f.home, "journals/global/JOURNAL.md"))
    await f.append()
    await chmod(join(f.home, "journal-state/global/state.json"), 0o644)
    expect((await rejected(f.store.noteList(target, {}, operator))).code).toBe("state-ownership")
  })
  test("rejects oversized UTF-8 before canonical publication and leaves no note", async () => {
    await using f = await fixture()
    const handle = await run(f.store.request(target, agent))
    expect(
      (
        await rejected(
          f.store.noteAppend(
            target,
            { requestId: handle.requestId, ifAbsent: true, input: { type: "Entry", body: "🌍".repeat(2100) } },
            agent,
          ),
        )
      ).reason,
    ).toBe("payload-too-large")
    expect((await run(f.store.noteList(target, {}, agent))).total).toBe(0)
    expect(await readdir(join(f.home, "journals/global"))).toEqual([])
  })
})
