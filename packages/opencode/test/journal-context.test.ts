import { expect, test } from "bun:test"
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect } from "effect"
import { BundleStore, Okf, Note, Schema } from "@positronic/journal"
import { GlobalAgent } from "@positronic/global-agent"
import { FSUtil } from "@positronic/opencode-core/fs-util"
import { LayerNode } from "@positronic/runtime/layer-node"
import { Paths, Projects } from "@positronic/projects"
import { Policy } from "@positronic/policy-hierarchy"
import { JournalAccess } from "../src/positronic/journal/access"
import { JournalContext } from "../src/positronic/journal/context"
import { assertNotManagedJournalPath } from "../src/tool/managed-journal"

test("context reads canonical authorized notes with budgets, exclusions and fresh grants", async () => {
  const home = await mkdtemp(join(tmpdir(), "journal-context-"))
  try {
    const paths = Paths.resolvePositronicPaths({ HOME: home, POSITRONIC_HOME: home })
    await writeFile(join(home, "policy.json"), JSON.stringify({ trust: "full" }))
    const policy = Policy.make(paths)
    const store = new BundleStore.BundleJournalStore({ home, enabled: () => true })
    const access = JournalAccess.make({
      journal: store,
      authorize: policy.authorize,
      project: () => Effect.succeed({ key: "demo", projectKey: "demo", displayName: "Demo" }),
      sessionProject: (session) => (session === "project" ? Effect.succeed("demo") : Effect.succeed(undefined)),
    })
    ;(access as unknown as { reconcile: unknown }).reconcile = () =>
      Effect.fail(Note.fail("disabled", "reconcile-not-available-in-fixture"))
    const actor = { invoker: "agent" as const, sessionID: "writer" }
    const append = async (
      title: string,
      body = title,
      status: "stable" | "deprecated" = "stable",
      sessionID = "writer",
    ) => {
      const writer = { ...actor, sessionID }
      const handle = await Effect.runPromise(access.request("global", writer))
      return Effect.runPromise(
        access.noteAppend(
          "global",
          { requestId: handle.requestId, ifAbsent: true, input: { type: "JournalEntry:Agent", title, body, status } },
          writer,
        ),
      )
    }
    const kept = await append("KEEP", "東京 🌍 body")
    await append("DEPRECATED_SECRET", "DEPRECATED_SECRET", "deprecated")
    await append("OTHER_SESSION_SECRET", "OTHER_SESSION_SECRET", "stable", "other")
    const archived = await append("ARCHIVED_SECRET")
    const operator = { invoker: "operator" as const }
    const archive = await Effect.runPromise(access.request("global", operator))
    await Effect.runPromise(
      access.noteDelete(
        "global",
        archived.noteId,
        { requestId: archive.requestId, expectedRevision: archived.documentRevision, reason: "retired" },
        operator,
      ),
    )
    const cold = await append("COLD_SECRET")
    // Trusted fixture seeds maintenance-only state, which no public content input can set.
    const file = join(home, "journals/global/notes", cold.noteId + ".md")
    const parsed = Okf.parse(await readFile(file, "utf8"))
    const document = Okf.serialize({ ...parsed.metadata, lifecycle: "cold" }, parsed.body)
    await writeFile(file, document)
    const statePath = join(home, "journal-state/global/state.json")
    const state = JSON.parse(await readFile(statePath, "utf8"))
    state.notes.find((note: { noteId: string }) => note.noteId === cold.noteId).revision = Schema.fingerprint(document)
    await writeFile(statePath, JSON.stringify(state))
    await chmod(statePath, 0o600)
    const load = JournalContext.provider(access, actor)
    const context = () =>
      Effect.runPromise(
        GlobalAgent.make(paths)
          .context({ scope: "global", journal: load })
          .pipe(
            Effect.provideService(Projects.Service, Projects.make(paths)),
            Effect.provide(LayerNode.compile(FSUtil.node)),
          ),
      )
    const initial = await Effect.runPromise(load({ target: "global", budgetBytes: 8192 }))
    expect(initial).toContain(kept.noteId)
    expect(initial).toContain("東京 🌍 body")
    expect(await context()).toContain("東京 🌍 body")
    for (const secret of ["DEPRECATED_SECRET", "COLD_SECRET", "ARCHIVED_SECRET", "OTHER_SESSION_SECRET"])
      expect(initial).not.toContain(secret)
    const bounded = await Effect.runPromise(load({ target: "global", budgetBytes: 31 }))
    expect(Buffer.byteLength(bounded ?? "")).toBeLessThanOrEqual(31)
    expect(await Effect.runPromise(load({ target: "demo", budgetBytes: 8192 }))).toBeUndefined()
    expect(
      await Effect.runPromise(
        JournalContext.provider(access, { invoker: "agent", sessionID: "project" })({
          target: "global",
          budgetBytes: 8192,
        }),
      ),
    ).toBeUndefined()
    await writeFile(
      join(home, "policy.json"),
      JSON.stringify({ rules: [{ permission: "journal_provenance", pattern: "*", action: "deny" }] }),
    )
    expect(await Effect.runPromise(load({ target: "global", budgetBytes: 8192 }))).toBeUndefined()
    expect(await context()).not.toContain("東京 🌍 body")
    expect((await Effect.runPromise(Effect.flip(access.noteRead("global", kept.noteId, actor)))).reason).toBe(
      "not-found",
    )
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})

test("direct edit guard covers canonical bundles and private state while leaving project source writable", () => {
  const home = Paths.resolvePositronicPaths().home
  for (const file of [
    "journals/global/notes/note.md",
    "journals/global/_archive/202610/note.md",
    "journals/global/index.md",
    "journals/global/JOURNAL.md",
    "journal-state/global/state.json",
    "journal-backups/backup/JOURNAL.md",
  ])
    expect(() => assertNotManagedJournalPath(join(home, file))).toThrow("managed by Positronic")
  expect(() => assertNotManagedJournalPath(join(home, "Projects/demo/src/file.ts"))).not.toThrow()
  expect(() => assertNotManagedJournalPath(join(home, "journals-other/file.md"))).not.toThrow()
})
