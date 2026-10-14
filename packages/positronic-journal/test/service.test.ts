import { describe, expect, test } from "bun:test"
import { readFile } from "node:fs/promises"
import { Effect, Layer } from "effect"
import { FSUtil } from "@opencode-ai/core/fs-util"
import { Projects } from "@positronic/projects"
import { Journal, Note } from "../src"
import { serviceFixture, agent } from "./fixture/service"

describe("legacy service baseline until G2", () => {
  test("five methods resolve name/key/trusted path and preserve exact content", async () => {
    await using f = await serviceFixture()
    const project = await f.run(f.projects.create({ name: "demo" }))
    expect((await f.run(f.journal.header("demo"))).createdAt).toBe(f.clock.at)
    expect(await f.run(f.journal.read("demo"))).toEqual([])
    const input = { author: "operator", body: "Deploy 東京\n\n`code` **bold**", references: ["issue:42"] }
    const header = await f.run(f.journal.append("demo", input))
    f.clock.at += 1000
    await f.run(f.journal.append(project.projectKey, { author: "agent", body: "next" }))
    for (const target of ["demo", project.projectKey, project.projectRoot]) {
      expect(
        await f.run(f.journal.read(target, { topic: "ISSUE:42", author: "operator", until: header.lastEntryAt })),
      ).toEqual([{ ...input, timestamp: header.lastEntryAt }])
      expect(await f.run(f.journal.list(target))).toEqual([
        { timestamp: header.lastEntryAt, author: "operator", preview: "Deploy 東京 `code` **bold**" },
        { timestamp: f.clock.at, author: "agent", preview: "next" },
      ])
      expect(await f.run(f.journal.header(target))).toEqual({ ...header, lastEntryAt: f.clock.at })
      expect(await f.run(f.journal.markdown(target))).toBe(
        await readFile(Journal.journalPathForProject(f.paths.home, project.projectRoot), "utf8"),
      )
    }
  })

  test("registry failures retain the known v1 io envelope for every method", async () => {
    await using f = await serviceFixture()
    expect((await f.run(Effect.flip(f.journal.read("missing")))).reason).toBe("io")
    const layer = Layer.mock(Projects.Service, {
      info: () => Effect.fail(new Projects.RegistryError({ reason: "io", message: "registry unavailable" })),
    })
    const effects: Effect.Effect<unknown, Journal.JournalError, FSUtil.Service | Projects.Service>[] = [
      f.journal.read("demo"),
      f.journal.header("demo"),
      f.journal.markdown("demo"),
      f.journal.list("demo"),
      f.journal.append("demo", { author: "operator", body: "entry" }),
    ]
    for (const effect of effects) {
      const error = await f.run(Effect.flip(effect.pipe(Effect.provide(layer))))
      expect(error).toMatchObject({ reason: "io", message: "registry unavailable" })
    }
  })
})

describe("OKF service delegation", () => {
  test("the complete document limit counts UTF-8 bytes, including server metadata", async () => {
    await using f = await serviceFixture()
    const target: Note.Target = { key: "global", displayName: "Global" }
    const append = async (body: string) => {
      const handle = await f.run(f.journal.request(target, agent))
      return f.run(
        f.journal.noteAppend(
          target,
          { requestId: handle.requestId, ifAbsent: true, input: { type: "Entry", body } },
          agent,
        ),
      )
    }
    const first = await append("x")
    const detail = await f.run(f.journal.noteRead(target, first.noteId, agent))
    const available = Note.LIMITS.documentBytes - (Buffer.byteLength(detail.document, "utf8") - 1)
    const body = "é".repeat(Math.floor(available / 2)) + "a".repeat(available % 2)
    const exact = await append(body)
    expect(Buffer.byteLength((await f.run(f.journal.noteRead(target, exact.noteId, agent))).document, "utf8")).toBe(
      Note.LIMITS.documentBytes,
    )
    await expect(append(body + "é")).rejects.toMatchObject({ reason: "payload-too-large" })
    expect((await f.run(f.journal.noteList(target, {}, agent))).total).toBe(2)
  })

  test("note operations use exact revisions and block the legacy API on active bundles", async () => {
    await using f = await serviceFixture()
    const project = await f.run(f.projects.create({ name: "demo" }))
    const target: Note.Target = {
      key: project.projectKey,
      projectKey: project.projectKey,
      projectRoot: project.projectRoot,
      displayName: project.displayName,
    }
    const handle = await f.run(f.journal.request(target, agent))
    const saved = await f.run(
      f.journal.noteAppend(
        target,
        {
          requestId: handle.requestId,
          ifAbsent: true,
          input: { type: "JournalEntry:Agent", body: "東京\n\nExact content", title: "Deployment" },
        },
        agent,
      ),
    )
    const detail = await f.run(f.journal.noteRead(target, saved.noteId, agent))
    expect(detail.body).toBe("東京\n\nExact content")
    expect(detail.summary.generatedAt).toBe(new Date(f.clock.at).toISOString())
    expect(detail.summary.documentRevision).toBe(Journal.fingerprint(detail.document))
    expect((await f.run(f.journal.noteSearch(target, { text: "東京" }, agent))).total).toBe(1)
    expect((await f.run(f.journal.noteIndex(target, {}, agent))).markdown).toContain(saved.noteId)
    expect(await f.run(f.journal.operation(target, { requestId: handle.requestId }, agent))).toEqual(saved)
    expect((await f.run(Effect.flip(f.journal.append("demo", { author: "operator", body: "bypass" })))).reason).toBe(
      "invalid-input",
    )
    expect(await Bun.file(Journal.journalPathForProject(f.paths.home, project.projectRoot)).exists()).toBe(false)
    const update = await f.run(f.journal.request(target, agent))
    const updated = await f.run(
      f.journal.noteUpdate(
        target,
        saved.noteId,
        {
          requestId: update.requestId,
          expectedRevision: saved.documentRevision,
          input: { type: "JournalEntry:Agent", body: "Revised" },
        },
        agent,
      ),
    )
    expect(updated.documentRevision).not.toBe(saved.documentRevision)
    const operator: Note.Principal = {
      ...agent,
      id: "operator",
      invoker: "operator",
      append: false,
      update: false,
      archive: true,
    }
    const archive = await f.run(f.journal.request(target, operator))
    expect(
      (
        await f.run(
          f.journal.noteDelete(
            target,
            saved.noteId,
            { requestId: archive.requestId, expectedRevision: updated.documentRevision, reason: "retire" },
            operator,
          ),
        )
      ).committed,
    ).toBe(true)
    expect((await f.run(f.journal.noteList(target, {}, operator))).total).toBe(0)
    expect((await f.run(f.journal.noteList(target, { archive: true }, operator))).total).toBe(1)
  })

  test("post-publication index failure declares a commit and recovers without duplicate append", async () => {
    await using f = await serviceFixture({
      fault: (point) => {
        if (point === "state") throw new Error("index offline")
      },
    })
    const target: Note.Target = { key: "global", displayName: "Global" }
    const handle = await f.run(f.journal.request(target, agent))
    const input: Note.Append = {
      requestId: handle.requestId,
      ifAbsent: true,
      input: { type: "Entry", body: "survives" },
    }
    const saved = await f.run(f.journal.noteAppend(target, input, agent))
    expect(saved).toMatchObject({ committed: true, projectionStatus: { index: "pending", memory: "pending" } })
    const reopened = Journal.make(f.paths, { now: () => f.clock.at, enabled: () => true })
    expect((await f.run(reopened.noteAppend(target, input, agent))).noteId).toBe(saved.noteId)
    expect((await f.run(reopened.noteList(target, {}, agent))).total).toBe(1)
    expect(
      (await f.run(reopened.operation(target, { operationId: saved.operationId }, agent))).projectionStatus.index,
    ).toBe("current")
  })
})
