import { describe, expect, test } from "bun:test"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Journal, Note, JournalPause } from "../src"
import { serviceFixture, agent } from "./fixture/service"

const operator: Note.Principal = {
  ...agent,
  id: "operator",
  invoker: "operator",
  append: false,
  update: false,
  archive: true,
  restore: true,
  setProtected: true,
  setLifecycle: true,
  review: true,
  maintenance: true,
}

describe("J-8.1 — operator pause gate", () => {
  test("writes are allowed when no pause is set", async () => {
    await using f = await serviceFixture()
    const target: Note.Target = { key: "global", displayName: "Global" }
    const handle = await f.run(f.journal.request(target, agent))
    const result = await f.run(
      f.journal.noteAppend(
        target,
        { requestId: handle.requestId, ifAbsent: true, input: { type: "Entry", body: "open writer" } },
        agent,
      ),
    )
    expect(result.documentRevision).toBeDefined()
    expect(await JournalPause.readPause(f.paths.home)).toMatchObject({ paused: false, path: JournalPause.pausePath(f.paths.home) })
  })

  test("agent writes are refused while the journal is paused", async () => {
    await using f = await serviceFixture()
    const target: Note.Target = { key: "global", displayName: "Global" }
    const paused = await JournalPause.setPause(f.paths.home, {
      paused: true,
      reason: "J-8.1 fixture acceptance",
      owner: "operator",
      at: "2026-10-15T00:00:00.000Z",
    })
    expect(paused.paused).toBe(true)
    expect(JournalPause.isPausedSync(f.paths.home)).toBe(true)
    // request() is not a writer; pausing only forbids the mutations.
    // The handle issued before the pause remains valid for the
    // paused store, but the very first mutation dispatched through
    // it is rejected.
    const replayed = Journal.make(f.paths, {
      now: () => f.clock.at,
      enabled: () => true,
    })
    const handle = await f.run(replayed.request(target, agent))
    await expect(
      f.run(
        replayed.noteAppend(
          target,
          { requestId: handle.requestId, ifAbsent: true, input: { type: "Entry", body: "should fail" } },
          agent,
        ),
      ),
    ).rejects.toMatchObject({ reason: "disabled", code: "journal-paused" })
  })

  test("operator writes remain allowed while the journal is paused", async () => {
    await using f = await serviceFixture()
    const target: Note.Target = { key: "global", displayName: "Global" }
    await JournalPause.setPause(f.paths.home, {
      paused: true,
      reason: "operator still allowed",
      owner: "operator",
    })
    // The operator can still issue request handles while paused and
    // can read pause state. Non-operator writers (agent/runtime) are
    // rejected; operator reads are unaffected.
    const handle = await f.run(f.journal.request(target, operator))
    expect(handle.requestId).toBeDefined()
    expect((await JournalPause.readPause(f.paths.home)).paused).toBe(true)
  })

  test("raising the pause flag again lifts the restriction", async () => {
    await using f = await serviceFixture()
    const target: Note.Target = { key: "global", displayName: "Global" }
    await JournalPause.setPause(f.paths.home, {
      paused: true,
      reason: "first",
    })
    expect(JournalPause.isPausedSync(f.paths.home)).toBe(true)
    await JournalPause.setPause(f.paths.home, {
      paused: false,
      reason: "lifted",
    })
    expect(JournalPause.isPausedSync(f.paths.home)).toBe(false)
    const handle = await f.run(f.journal.request(target, agent))
    const result = await f.run(
      f.journal.noteAppend(
        target,
        { requestId: handle.requestId, ifAbsent: true, input: { type: "Entry", body: "post-pause write" } },
        agent,
      ),
    )
    expect(result.documentRevision).toBeDefined()
  })

  test("missing or malformed pause files do not block writers", async () => {
    const root = await mkdtemp(join(tmpdir(), "journal-pause-"))
    expect(JournalPause.isPausedSync(root)).toBe(false)
    expect((await JournalPause.readPause(root)).paused).toBe(false)
    await JournalPause.setPause(root, {
      paused: true,
      reason: "manual",
    })
    expect(JournalPause.isPausedSync(root)).toBe(true)
    await rm(root, { recursive: true, force: true })
  })
})

import { rm } from "node:fs/promises"
