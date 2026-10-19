import { afterEach, describe, expect, test } from "bun:test"
import { chmod, lstat, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir, hostname } from "node:os"
import { join } from "node:path"
import { createHash } from "node:crypto"
import { Deferred, Effect, Fiber } from "effect"
import { FileLock } from "@positronic/platform/file-lock"
import { Paths } from "@positronic/projects"
import { Harness, GlobalAgent } from "../src"

const roots: string[] = []
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "harness-test-"))
  roots.push(root)
  const home = join(root, "state")
  const paths = Paths.resolvePositronicPaths({ HOME: root, POSITRONIC_HOME: home })
  return { root, home, agent: GlobalAgent.make(paths) }
}
const exists = (path: string) =>
  lstat(path).then(
    () => true,
    (cause: NodeJS.ErrnoException) => {
      if (cause.code === "ENOENT") return false
      throw cause
    },
  )
const run = Effect.runPromise
const error = (effect: Effect.Effect<unknown, Harness.Error>) => run(Effect.flip(effect))
const hash = (text: string | Buffer) => createHash("sha256").update(text).digest("hex")
const ids = ["agents", "soul", "user"] as const

describe("harness documents", () => {
  for (const id of ids) {
    test(`${id}: missing read does not create HOME; empty create differs from missing`, async () => {
      const f = await fixture()
      const missing = await run(f.agent.readHarnessDocument(id))
      expect(missing).toMatchObject({
        id,
        exists: false,
        revision: null,
        content: "",
        writeLimit: id === "agents" ? 8000 : 6000,
      })
      expect(await exists(f.home)).toBe(false)
      const created = await run(f.agent.writeHarnessDocument(id, { content: "", expectedRevision: null }))
      expect(created).toMatchObject({ exists: true, content: "", revision: hash("") })
      expect(await readdir(join(f.home, "identity")).catch(() => [])).not.toContain("versions")
      expect((await lstat(created.path)).mode & 0o777).toBe(0o600)
      expect((await lstat(f.home)).mode & 0o777).toBe(0o700)
      if (id !== "agents") expect((await lstat(join(f.home, "identity"))).mode & 0o777).toBe(0o700)
      const changed = await run(
        f.agent.writeHarnessDocument(id, { content: "new", expectedRevision: created.revision }),
      )
      expect(changed.content).toBe("new")
      const versions = await readdir(join(f.home, "identity", "versions"))
      expect(versions.length).toBe(1)
      expect(versions[0]).toStartWith(`${created.filename.slice(0, -3)}-`)
      expect(await readFile(join(f.home, "identity", "versions", versions[0]!))).toEqual(Buffer.alloc(0))
      expect((await lstat(join(f.home, "identity", "versions", versions[0]!))).mode & 0o777).toBe(0o600)
      expect((await lstat(join(f.home, "identity", "versions"))).mode & 0o777).toBe(0o700)
    })
    test(`${id}: exact BOM/CRLF/Unicode snapshot, no-op and stale revision`, async () => {
      const f = await fixture()
      const value = "\uFEFF# Olá 🐱\r\n<!-- literal -->\r\n"
      const initial = await run(f.agent.writeHarnessDocument(id, { content: value, expectedRevision: null }))
      expect(initial.revision).toBe(hash(Buffer.from(value)))
      expect((await run(f.agent.readHarnessDocument(id))).content).toBe(value)
      expect(
        await run(f.agent.writeHarnessDocument(id, { content: value, expectedRevision: initial.revision })),
      ).toEqual(initial)
      expect(await exists(join(f.home, "identity", "versions"))).toBe(false)
      const next = await run(
        f.agent.writeHarnessDocument(id, { content: "next\n", expectedRevision: initial.revision }),
      )
      const snapshots = await readdir(join(f.home, "identity", "versions"))
      expect(await readFile(join(f.home, "identity", "versions", snapshots[0]!))).toEqual(Buffer.from(value))
      expect(
        (await error(f.agent.writeHarnessDocument(id, { content: "next\n", expectedRevision: initial.revision })))
          .reason,
      ).toBe("revision")
      expect((await run(f.agent.readHarnessDocument(id))).revision).toBe(next.revision)
      await rm(next.path)
      expect(
        (await error(f.agent.writeHarnessDocument(id, { content: "stale", expectedRevision: next.revision }))).reason,
      ).toBe("revision")
    })
    test(`${id}: full read above write limit and UTF-16 write boundaries`, async () => {
      const f = await fixture()
      const limit = id === "agents" ? 8000 : 6000
      const created = await run(
        f.agent.writeHarnessDocument(id, { content: "🐱".repeat(limit / 2), expectedRevision: null }),
      )
      expect(created.content.length).toBe(limit)
      expect(
        (
          await error(
            f.agent.writeHarnessDocument(id, { content: created.content + "x", expectedRevision: created.revision }),
          )
        ).reason,
      ).toBe("write-limit")
      const oversized = "é".repeat(limit + 1)
      await writeFile(created.path, oversized)
      expect((await run(f.agent.readHarnessDocument(id))).content).toBe(oversized)
      expect(
        (await error(f.agent.writeHarnessDocument(id, { content: oversized, expectedRevision: hash(oversized) })))
          .reason,
      ).toBe("write-limit")
    })
  }
  test("service rejects invalid ids, omitted revisions and isolated surrogates before creating state", async () => {
    const f = await fixture()
    expect((await error(f.agent.readHarnessDocument("../tokens" as Harness.DocumentId))).reason).toBe("invalid-input")
    expect((await error(f.agent.writeHarnessDocument("agents", { content: "x" } as Harness.WriteInput))).reason).toBe(
      "invalid-input",
    )
    expect(
      (await error(f.agent.writeHarnessDocument("agents", { content: "x", expectedRevision: "abc" }))).reason,
    ).toBe("invalid-input")
    expect(
      (await error(f.agent.writeHarnessDocument("agents", { content: "\ud800", expectedRevision: null }))).reason,
    ).toBe("encoding")
    expect(await exists(f.home)).toBe(false)
  })
  test("strict UTF-8 and operational byte cap", async () => {
    const f = await fixture()
    await mkdir(f.home)
    const target = join(f.home, "AGENTS.md")
    await writeFile(target, Buffer.from([0xff, 0xfe]))
    expect((await error(f.agent.readHarnessDocument("agents"))).reason).toBe("encoding")
    await writeFile(target, Buffer.alloc(Harness.MAX_BYTES, 65))
    expect((await run(f.agent.readHarnessDocument("agents"))).content.length).toBe(Harness.MAX_BYTES)
    await writeFile(target, Buffer.alloc(Harness.MAX_BYTES + 1, 65))
    expect((await error(f.agent.readHarnessDocument("agents"))).reason).toBe("too-large")
    expect(
      (await error(f.agent.writeHarnessDocument("agents", { content: "new", expectedRevision: null }))).reason,
    ).toBe("too-large")
  })
  for (const target of [
    "AGENTS.md",
    "identity",
    "identity/SOUL.md",
    "identity/versions",
    Harness.LOCK,
    `${Harness.LOCK}/owner.json`,
    `${Harness.LOCK}.recovery`,
  ]) {
    test(`rejects symlink below root: ${target}`, async () => {
      const f = await fixture()
      const destination = join(f.root, "outside")
      await mkdir(destination)
      await mkdir(target === "identity" ? f.home : join(f.home, "identity"), { recursive: true })
      if (target.endsWith("owner.json")) await mkdir(join(f.home, Harness.LOCK))
      await symlink(destination, join(f.home, target))
      const id = target.includes("SOUL") ? "soul" : "agents"
      expect((await error(f.agent.readHarnessDocument(id))).reason).toBe("path")
      expect((await error(f.agent.writeHarnessDocument(id, { content: "x", expectedRevision: null }))).reason).toBe(
        "path",
      )
      expect(await readdir(destination)).toEqual([])
    })
  }
  test("allows configured root symlink and missing suffix without side effects on read", async () => {
    const f = await fixture()
    await mkdir(join(f.root, "physical"))
    await symlink(join(f.root, "physical"), f.home)
    const alias = join(f.home, "missing")
    expect((await run(Harness.readDocument(alias, "agents"))).exists).toBe(false)
    expect(await readdir(join(f.root, "physical"))).toEqual([])
    const written = await run(Harness.writeDocument(alias, "agents", { content: "yes", expectedRevision: null }))
    expect(written.path).toBe(join(alias, "AGENTS.md"))
    expect(await readFile(join(f.root, "physical", "missing", "AGENTS.md"), "utf8")).toBe("yes")
  })
  test("rejects directories as documents and never replaces original on snapshot failure", async () => {
    const f = await fixture()
    await mkdir(join(f.home, "AGENTS.md"), { recursive: true })
    expect((await error(f.agent.readHarnessDocument("agents"))).reason).toBe("path")
    await rm(join(f.home, "AGENTS.md"), { recursive: true })
    const created = await run(f.agent.writeHarnessDocument("agents", { content: "original", expectedRevision: null }))
    await mkdir(join(f.home, "identity"))
    await writeFile(join(f.home, "identity", "versions"), "obstruction")
    expect(
      (
        await error(
          f.agent.writeHarnessDocument("agents", { content: "replacement", expectedRevision: created.revision }),
        )
      ).reason,
    ).toBe("path")
    expect(await readFile(created.path, "utf8")).toBe("original")
    expect((await readdir(f.home)).filter((name) => name.endsWith(".tmp"))).toEqual([])
  })
  test("permission failure is a sanitized I/O error, not absence", async () => {
    if (process.getuid?.() === 0) return
    const f = await fixture()
    const created = await run(f.agent.writeHarnessDocument("soul", { content: "private", expectedRevision: null }))
    await chmod(created.path, 0)
    expect(await error(f.agent.readHarnessDocument("soul"))).toMatchObject({
      reason: "io",
      message: "Harness storage operation failed",
    })
    expect((await error(f.agent.writeSoul("soul"))).reason).toBe("io")
    await chmod(created.path, 0o600)
  })
  test("two instances serialize CAS, and legacy writes share snapshots and lock", async () => {
    const f = await fixture()
    const initial = await run(f.agent.writeHarnessDocument("soul", { content: "original", expectedRevision: null }))
    const other = GlobalAgent.make(Paths.resolvePositronicPaths({ HOME: f.root, POSITRONIC_HOME: f.home }))
    const results = await Promise.all(
      [f.agent, other].map((agent, i) =>
        run(
          agent
            .writeHarnessDocument("soul", { content: `writer-${i}`, expectedRevision: initial.revision })
            .pipe(Effect.result),
        ),
      ),
    )
    expect(results.filter((r) => r._tag === "Success")).toHaveLength(1)
    await run(other.writeSoul("legacy"))
    expect((await run(f.agent.readHarnessDocument("soul"))).content).toBe("legacy")
    expect(await readdir(join(f.home, "identity", "versions"))).toHaveLength(2)
    expect(await exists(join(f.home, Harness.LOCK))).toBe(false)
  })
  test("separate processes and root aliases use one lock and one CAS winner", async () => {
    const f = await fixture()
    const initial = await run(f.agent.writeHarnessDocument("agents", { content: "base", expectedRevision: null }))
    const alias = join(f.root, "alias")
    await symlink(f.home, alias)
    const program = join(f.root, "writer.ts")
    await writeFile(
      program,
      `import { Effect } from ${JSON.stringify(import.meta.resolve("effect"))}; import { Harness } from ${JSON.stringify(import.meta.resolve("../src/harness"))}; console.log("ready"); for await (const line of console) { const result = await Effect.runPromise(Harness.writeDocument(process.argv[2]!, "agents", { content: process.argv[3]!, expectedRevision: process.argv[4]! }).pipe(Effect.result)); console.log(result._tag); break; }`,
    )
    const children = [f.home, alias].map((home, i) =>
      Bun.spawn([process.execPath, program, home, `child-${i}`, initial.revision!], {
        stdin: "pipe",
        stdout: "pipe",
        stderr: "pipe",
      }),
    )
    const readers = children.map((child) => child.stdout.getReader())
    await Promise.all(
      readers.map(async (reader) => expect(new TextDecoder().decode((await reader.read()).value)).toContain("ready")),
    )
    children.forEach((child) => {
      child.stdin.write("go\n")
      child.stdin.end()
    })
    const outputs = await Promise.all(
      readers.map(async (reader) => new TextDecoder().decode((await reader.read()).value)),
    )
    expect(outputs.filter((text) => text.includes("Success"))).toHaveLength(1)
    expect(outputs.filter((text) => text.includes("Failure"))).toHaveLength(1)
    expect(await Promise.all(children.map((child) => child.exited))).toEqual([0, 0])
  })
  test("live/unverifiable lock times out; dead owner is recovered", async () => {
    const f = await fixture()
    const lock = join(f.home, Harness.LOCK)
    await mkdir(lock, { recursive: true })
    await writeFile(join(lock, "owner.json"), JSON.stringify({ pid: process.pid, host: hostname(), token: "live" }))
    expect((await error(f.agent.writeHarnessDocument("agents", { content: "x", expectedRevision: null }))).reason).toBe(
      "busy",
    )
    expect((await error(f.agent.writeSoul("legacy blocked"))).reason).toBe("busy")
    expect((await run(f.agent.readHarnessDocument("agents"))).exists).toBe(false)
    const child = Bun.spawn([process.execPath, "-e", "process.exit(0)"], { stdout: "ignore", stderr: "pipe" })
    await child.exited
    await writeFile(join(lock, "owner.json"), JSON.stringify({ pid: child.pid, host: hostname(), token: "dead" }))
    expect(
      (await run(f.agent.writeHarnessDocument("agents", { content: "recovered", expectedRevision: null }))).content,
    ).toBe("recovered")
    expect(await exists(lock)).toBe(false)
  })
  test("cancellation during a contended write leaves no lock", async () => {
    const f = await fixture()
    await run(
      Effect.gen(function* () {
        const acquired = yield* Deferred.make<void>()
        const release = yield* Deferred.make<void>()
        const holder = yield* FileLock.withLock(
          f.home,
          Harness.LOCK,
          Effect.gen(function* () {
            yield* Deferred.succeed(acquired, undefined)
            yield* Deferred.await(release)
          }),
        ).pipe(Effect.forkChild)
        yield* Deferred.await(acquired)
        const writer = yield* f.agent
          .writeHarnessDocument("agents", { content: "cancel", expectedRevision: null })
          .pipe(Effect.forkChild)
        const interrupter = yield* Fiber.interrupt(writer).pipe(Effect.forkChild)
        yield* Deferred.succeed(release, undefined)
        yield* Fiber.join(holder)
        yield* Fiber.join(interrupter)
      }),
    )
    expect(await exists(join(f.home, Harness.LOCK))).toBe(false)
  })
})

for (const stage of ["snapshot", "temporary", "rename"] as const) {
  test(`injected ${stage} failure preserves original, removes temporary, releases lock`, async () => {
    const f = await fixture()
    const initial = await run(f.agent.writeHarnessDocument("agents", { content: "original", expectedRevision: null }))
    const program = join(f.root, "failure.ts")
    await writeFile(
      program,
      `
      import { mock } from "bun:test";
      import fs from "node:fs/promises";
      import { Effect } from ${JSON.stringify(import.meta.resolve("effect"))};
      const write = fs.writeFile; const rename = fs.rename;
      mock.module("node:fs/promises", () => ({ ...fs,
        writeFile: (...args) => {
          if ((${JSON.stringify(stage)} === "snapshot" && String(args[0]).includes("/versions/")) || (${JSON.stringify(stage)} === "temporary" && String(args[0]).endsWith(".tmp"))) return Promise.reject(new Error("PRIVATE injected failure"));
          return write(...args);
        },
        rename: (...args) => ${JSON.stringify(stage)} === "rename" && String(args[0]).endsWith(".tmp") ? Promise.reject(new Error("PRIVATE injected failure")) : rename(...args),
      }));
      const { Harness } = await import(${JSON.stringify(import.meta.resolve("../src/harness"))});
      const result = await Effect.runPromise(Harness.writeDocument(process.argv[2], "agents", { content: "new", expectedRevision: process.argv[3] }).pipe(Effect.flip));
      console.log(JSON.stringify({ reason: result.reason, message: result.message }));
    `,
    )
    const child = Bun.spawn([process.execPath, program, f.home, initial.revision!], { stdout: "pipe", stderr: "pipe" })
    const output = await new Response(child.stdout).text()
    expect(await child.exited).toBe(0)
    expect(JSON.parse(output)).toEqual({ reason: "io", message: "Harness storage operation failed" })
    expect(await readFile(initial.path, "utf8")).toBe("original")
    expect(await exists(join(f.home, Harness.LOCK))).toBe(false)
    expect((await readdir(f.home)).filter((name) => name.endsWith(".tmp"))).toEqual([])
    const snapshots = await readdir(join(f.home, "identity", "versions"))
    expect(snapshots.length).toBe(stage === "snapshot" ? 0 : 1)
    if (snapshots.length)
      expect(await readFile(join(f.home, "identity", "versions", snapshots[0]!), "utf8")).toBe("original")
  })
}
