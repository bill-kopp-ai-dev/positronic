import { expect, test } from "bun:test"
import { mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect } from "effect"
import { Journal, Note } from "@positronic/journal"
import { Paths } from "@positronic/projects"
import { Policy } from "@positronic/policy-hierarchy"
import { SessionPlacementJournal } from "../src/positronic/journal/session-placement"

test("confirmed placement writes one canonical Journal receipt only with current grants", async () => {
  const home = await mkdtemp(join(tmpdir(), "session-placement-journal-"))
  const paths = Paths.resolvePositronicPaths({ HOME: home, POSITRONIC_HOME: home })
  await writeFile(join(home, "policy.json"), JSON.stringify({ trust: "full" }))
  const journal = Journal.make(paths, { enabled: () => true })
  const policy = Policy.make(paths)
  const input = {
    sessionID: "ses_placement",
    requestID: "request-1",
    revision: 1,
    selection: "project" as const,
    projectKey: "alpha",
    journal,
    policy,
  }
  const first = await Effect.runPromise(SessionPlacementJournal.record(input))
  const second = await Effect.runPromise(SessionPlacementJournal.record(input))
  expect(first).toMatchObject({ status: "recorded" })
  expect(second).toEqual(first)
  const reader: Note.Principal = {
    id: "operator",
    invoker: "operator",
    read: true,
    provenance: true,
    append: false,
    update: false,
    archive: false,
    authorizationRevision: "fixture",
  }
  const page = await Effect.runPromise(journal.noteList({ key: "alpha", projectKey: "alpha", displayName: "alpha" }, {}, reader))
  expect(page.items).toHaveLength(1)
  expect(page.items[0]?.type).toBe("JournalEntry:SessionPlacement")

  await writeFile(join(home, "policy.json"), JSON.stringify({ trust: "minimal" }))
  const skipped = await Effect.runPromise(SessionPlacementJournal.record({ ...input, requestID: "request-2", revision: 2 }))
  expect(skipped).toEqual({ status: "not-configured" })
  expect((await Effect.runPromise(journal.noteList({ key: "alpha", projectKey: "alpha", displayName: "alpha" }, {}, reader))).items).toHaveLength(1)
})
