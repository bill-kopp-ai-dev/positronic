import { expect } from "bun:test"
import { Database } from "bun:sqlite"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { Effect, Option, Schema } from "effect"
import { Note, Journal } from "@positronic/journal"
import { GlobalStorage } from "../../src/positronic/memory/global-storage"
import { cliIt } from "../lib/cli-process"
import { reply } from "../lib/llm-server"
import { testProviderConfig } from "../lib/test-provider"

// This provider derives append's handle from the real tool result. It never writes storage.
cliIt.live(
  "agent tool commit survives HTTP/CLI reads, restart and revocation",
  (fixture) =>
    Effect.gen(function* () {
      const home = join(fixture.home, "positronic")
      yield* Effect.promise(() => mkdir(home, { mode: 0o700 }))
      const policy = {
        trust: "minimal",
        default: "deny",
        rules: ["journal_read", "journal_provenance", "journal_append", "journal_source_commit"].map((permission) => ({
          permission,
          pattern: "*",
          action: "allow",
        })),
      }
      yield* Effect.promise(() => writeFile(join(home, "policy.json"), JSON.stringify(policy)))
      const body = "Integração 東京\n\nEvidence from the authenticated agent tool."
      const outputs: unknown[] = []
      const observed: string[] = []
      const provider = yield* Effect.acquireRelease(
        Effect.sync(() =>
          Bun.serve({
            hostname: "127.0.0.1",
            port: 0,
            async fetch(request) {
              const input = Schema.decodeUnknownSync(
                Schema.Struct({
                  messages: Schema.Array(Schema.Struct({ role: Schema.String, content: Schema.Unknown })),
                  tools: Schema.optional(Schema.Array(Schema.Unknown)),
                }),
              )(await request.json())
              const results = input.messages
                .filter((message) => message.role === "tool")
                .flatMap((message) => (typeof message.content === "string" ? [message.content] : []))
              observed.push(...results)
              const handles = results.flatMap((value) =>
                Option.toArray(Schema.decodeUnknownOption(Schema.fromJsonString(Note.Handle))(value)),
              )
              const mutations = results.flatMap((value) =>
                Option.toArray(Schema.decodeUnknownOption(Schema.fromJsonString(Note.Mutation))(value)),
              )
              outputs.push(...mutations)
              const response =
                !input.tools?.length || mutations.length || results.length >= 3
                  ? reply().text("Journal committed; Memory synchronized.").stop()
                  : handles.length
                    ? reply().tool("journal_append", {
                        target: "demo",
                        requestId: handles[0].requestId,
                        ifAbsent: true,
                        input: { type: "JournalEntry:Agent", title: "Integration evidence", body },
                      })
                    : reply().tool("journal_request", { target: "demo", operation: "append" })
              const item = response.item()
              if (item.type !== "sse") throw new Error("SSE fixture required")
              return new Response(
                [...item.head, ...item.tail].map((value) => `data: ${JSON.stringify(value)}\n\n`).join("") +
                  "data: [DONE]\n\n",
                { headers: { "content-type": "text/event-stream" } },
              )
            },
          }),
        ),
        (server) => Effect.promise(() => server.stop(true)),
      )
      const env = {
        POSITRONIC_HOME: home,
        POSITRONIC_PROJECTS: fixture.home,
        POSITRONIC_JOURNAL_OKF: "1",
        POSITRONIC_MEMORY_TEST_BACKEND: "sqlite",
        OPENCODE_SERVER_PASSWORD: "journal-integration-secret",
        OPENCODE_CONFIG_CONTENT: JSON.stringify({
          ...testProviderConfig(`${provider.url.origin}/v1`),
          permission: {
            "*": "deny",
            journal_read: "allow",
            journal_provenance: "allow",
            journal_request: "allow",
            journal_append: "allow",
            journal_source_commit: "allow",
            journal_operation: "allow",
          },
        }),
      }
      const create = yield* fixture.opencode.spawn(["projects", "create", "demo", "--format", "json"], { env })
      fixture.opencode.expectExit(create, 0, "create isolated project")
      const project = Schema.decodeUnknownSync(
        Schema.Struct({ projectKey: Schema.String, projectRoot: Schema.String }),
      )(JSON.parse(create.stdout))
      const memory = new GlobalStorage({ home })
      const manifest = yield* memory.manifest()
      yield* memory.createEmpty(manifest.revision)
      const server = yield* fixture.opencode.serve({ port: 0, env })
      expect(server.port).toBeGreaterThan(0)
      const result = yield* fixture.opencode.run("Persist a journal note using journal_request then journal_append.", {
        cwd: project.projectRoot,
        env,
        format: "json",
        extraArgs: ["--attach", server.url, "--dir", project.projectRoot],
        timeoutMs: 30000,
      })
      fixture.opencode.expectExit(result, 0, "agent journal tools")
      expect(observed).toEqual(expect.arrayContaining([expect.stringContaining("committed")]))
      expect(outputs.length).toBeGreaterThan(0)
      expect(yield* Effect.promise(() => Bun.file(join(home, "journal-state/outbox.sqlite")).exists())).toBeTrue()
      const outboxDB = new Database(join(home, "journal-state/outbox.sqlite"), { readonly: true })
      const outboxRows = outboxDB.query("SELECT status, published FROM journal_outbox").all()
      outboxDB.close()
      expect(outboxRows).toEqual([{ status: "sent", published: 1 }])
      const saved = Schema.decodeUnknownSync(Note.Mutation)(outputs[0])
      expect(saved).toMatchObject({ committed: true, syncStatus: "synced", projectionStatus: { index: "current", memory: "synced" } })
      const root = `/experimental/positronic/journal/${project.projectKey}`
      const headers = {
        authorization: `Basic ${Buffer.from("opencode:journal-integration-secret").toString("base64")}`,
        connection: "close",
      }
      const get = (url: string, path: string) => Effect.promise(() => fetch(url + path, { headers }))
      const response = yield* get(server.url, `${root}/notes/${saved.noteId}`)
      const detail = Schema.decodeUnknownSync(Note.Detail)(yield* Effect.promise(() => response.json()))
      expect(detail.body).toBe(body)
      expect(detail.syncStatus).toBe("synced")
      const document = yield* Effect.promise(() =>
        readFile(join(home, "journals", project.projectKey, "notes", `${saved.noteId}.md`), "utf8"),
      )
      expect(detail.document).toBe(document)
      expect(Journal.fingerprint(document)).toBe(saved.documentRevision)
      const db = new Database(join(project.projectRoot, ".positronic/state.sqlite"), { readonly: true })
      using close = { [Symbol.dispose]: () => db.close() }
      expect(db.query("SELECT revision, content FROM journal_notes_v1 WHERE note_id = ?").get(saved.noteId)).toEqual({
        revision: saved.documentRevision,
        content: body,
      })
      const cli = yield* fixture.opencode.spawn(
        ["journal", "note", "read", "demo", saved.noteId, "--server", server.url],
        { env },
      )
      fixture.opencode.expectExit(cli, 0, "read same note with CLI")
      expect(Schema.decodeUnknownSync(Note.Detail)(JSON.parse(cli.stdout))).toEqual(detail)
      const composite = yield* get(server.url, root)
      expect(composite.status).toBe(200)
      expect(yield* Effect.promise(() => composite.json())).toMatchObject({
        header: { projectKey: project.projectKey, schemaVersion: 1 },
        entries: [{ author: "agent", body: "", preview: "Integration evidence" }],
      })
      const second = yield* fixture.opencode.run("Persist a second journal note.", {
        cwd: project.projectRoot,
        env,
        format: "json",
        extraArgs: ["--attach", server.url, "--dir", project.projectRoot],
        timeoutMs: 30000,
      })
      fixture.opencode.expectExit(second, 0, "second agent commit")
      const listed = yield* get(server.url, `${root}/notes?limit=1`)
      const page = Schema.decodeUnknownSync(Note.Page)(yield* Effect.promise(() => listed.json()))
      expect(page.total).toBe(2)
      expect(page.nextCursor).toBeDefined()
      server.kill()
      yield* Effect.promise(() => server.exited)
      const restarted = yield* fixture.opencode.serve({ port: 0, env })
      const after = yield* get(restarted.url, `${root}/notes/${saved.noteId}`)
      expect(Schema.decodeUnknownSync(Note.Detail)(yield* Effect.promise(() => after.json()))).toEqual(detail)
      const continuation = `${root}/notes?limit=1&cursor=${encodeURIComponent(page.nextCursor!)}`
      expect((yield* get(restarted.url, continuation)).status).toBe(200)
      yield* Effect.promise(() =>
        writeFile(
          join(home, "policy.json"),
          JSON.stringify({
            ...policy,
            rules: [...policy.rules, { permission: "journal_provenance", pattern: "*", action: "deny" }],
          }),
        ),
      )
      const denied = yield* get(restarted.url, `${root}/notes/${saved.noteId}`)
      expect(denied.status).toBe(404)
      expect(yield* Effect.promise(() => denied.text())).not.toContain(body)
      const stale = yield* get(restarted.url, continuation)
      expect(stale.status).toBe(404)
      expect(yield* Effect.promise(() => stale.text())).not.toContain("Integration evidence")
    }),
  60000,
)
