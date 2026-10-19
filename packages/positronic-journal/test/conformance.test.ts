import { expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Conformance, Okf, Note, Paths } from "../src"
import { agent, serviceFixture } from "./fixture/service"

test("real bundle remains recursively conformant after update and archive", async () => {
  await using f = await serviceFixture()
  const target = { key: "global", displayName: "Global" }
  for (const type of [...Note.ENTRY_TYPES, "Future:Unknown"]) {
    const handle = await f.run(f.journal.request(target, agent))
    const saved = await f.run(
      f.journal.noteAppend(
        target,
        {
          requestId: handle.requestId,
          ifAbsent: true,
          input: { type, title: "東京 [note]", body: "Unicode 🌍 [future](/notes/missing.md)" },
        },
        agent,
      ),
    )
    const update = await f.run(f.journal.request(target, agent))
    const updated = await f.run(
      f.journal.noteUpdate(
        target,
        saved.noteId,
        {
          requestId: update.requestId,
          expectedRevision: saved.documentRevision,
          input: { type, title: "東京 [note]", body: "Updated Unicode 🌍 [future](/notes/missing.md)" },
        },
        agent,
      ),
    )
    const operator = { ...agent, id: "operator", invoker: "operator" as const, archive: true }
    const archive = await f.run(f.journal.request(target, operator))
    await f.run(
      f.journal.noteDelete(
        target,
        saved.noteId,
        { requestId: archive.requestId, expectedRevision: updated.documentRevision, reason: "archive fixture" },
        operator,
      ),
    )
  }
  const root = Paths.bundlePath(f.paths.home, "global")
  const result = await Conformance.inspect(root)
  expect(result.conformant).toBe(true)
  expect(result.issues).toEqual([])
  expect(result.diagnostics.filter((item) => item.code === "broken-link")).toHaveLength(7)
  expect(await readFile(Paths.bundleIndexPath(f.paths.home, "global"), "utf8")).toContain('okf_version: "0.2"')
})

test("recursive inspection diagnoses invalid files without touching notes, backups or ACL", async () => {
  const root = await mkdtemp(join(tmpdir(), "journal-conformance-"))
  try {
    const bundle = join(root, "bundle")
    await mkdir(join(bundle, "nested"), { recursive: true })
    await writeFile(join(root, "JOURNAL.md"), "legacy backup outside bundle")
    await writeFile(join(bundle, "index.md"), '---\nokf_version: "0.2"\n---\n# Notes\n')
    await writeFile(
      join(bundle, "nested", "entry.md"),
      Okf.serialize(
        { type: "Unknown", future: { data: "é" }, verified: [{ by: "human:reviewer" }] },
        "[planned](/future.md)",
      ),
    )
    expect((await Conformance.inspect(bundle)).conformant).toBe(true)
    await writeFile(join(bundle, "nested", "broken.md"), "legacy file without frontmatter")
    await writeFile(join(bundle, "nested", "index.md"), "---\nokf_version: '0.2'\n---\n# invalid nested frontmatter")
    await writeFile(join(bundle, "log.md"), "# Log\n\n## 2026-02-30\n* impossible date\n")
    await writeFile(join(bundle, "bad-utf8.md"), Buffer.from([0xff, 0xfe]))
    await symlink(join(root, "JOURNAL.md"), join(bundle, "outside.md"))
    const result = await Conformance.inspect(bundle)
    expect(result.conformant).toBe(false)
    expect(result.issues.map((item) => item.code).toSorted()).toEqual(
      ["okf-frontmatter", "index-frontmatter", "log-date", "unreadable-document", "unsafe-path"].toSorted(),
    )
    expect(result.diagnostics).toContainEqual({ path: "nested/entry.md", code: "broken-link" })
    expect(await readFile(join(bundle, "nested", "broken.md"), "utf8")).toBe("legacy file without frontmatter")
    await symlink(bundle, join(root, "alias"))
    expect((await Conformance.inspect(join(root, "alias"))).issues).toContainEqual({ path: "", code: "unsafe-path" })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test("serializer rejects lone surrogates instead of silently losing Unicode data", () => {
  expect(() => Okf.serialize({ type: "Entry" }, "broken \ud800")).toThrow()
  expect(() => Okf.serialize({ type: "Entry", extension: "\udfff" }, "body")).toThrow()
})
