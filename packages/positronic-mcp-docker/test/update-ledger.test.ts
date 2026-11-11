import { expect, test } from "bun:test"
import { generateKeyPairSync } from "node:crypto"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { UpdateLedger } from "../src/update-ledger"
import { DeploymentAuthorization } from "../src/deployment-authorization"
import { DeploymentSchema } from "../src/deployment-schema"
import { DeploymentRelease } from "../src/deployment-release"
import { Schema } from "effect"

const digest = (value: string) => `sha256:${value.repeat(64)}`
const request = {
  id: "request-1",
  sessionID: "session-1",
  target: "agent" as const,
  candidate: { imageId: digest("a"), buildRecord: digest("b"), version: "candidate" },
  previous: { release: digest("c"), config: digest("d") },
}

test("legacy migration preserves the original ledger and requires verified release evidence", async () => {
  const directory = await mkdtemp(join(tmpdir(), "positronic-update-migrate-"))
  const release = await mkdtemp(join(tmpdir(), "positronic-update-release-"))
  try {
    const record = JSON.stringify({ imageId: request.candidate.imageId, commit: "abc", sourceTree: "tree", arguments: { POSITRONIC_VERSION: "1.0" } })
    const buildRecord = DeploymentRelease.digest(record)
    await writeFile(join(release, "build-record.json"), record)
    await writeFile(join(release, "release.json"), JSON.stringify({ schemaVersion: 1, version: "1.0", imageId: request.candidate.imageId, buildRecord, sourceCommit: "abc", sourceTree: "tree" }))
    const legacy = JSON.stringify({ version: 1, entries: [{ request: { id: request.id, sessionID: request.sessionID, target: request.target, imageId: request.candidate.imageId, buildRecord, previousRelease: request.previous.release, previousConfig: request.previous.config }, state: "succeeded", createdAt: 1 }] })
    await writeFile(join(directory, "ledger.json"), legacy, { mode: 0o600 })
    const store = new UpdateLedger.Store(directory)
    await expect(store.migrateLegacy({})).rejects.toThrow("evidence")
    expect(await readFile(join(directory, "ledger.json"), "utf8")).toBe(legacy)
    await store.migrateLegacy({ [request.id]: release })
    expect(await readFile(join(directory, "ledger-v1.json"), "utf8")).toBe(legacy)
    expect((await new UpdateLedger.Store(directory).status(request.id))?.request.candidate).toEqual({ imageId: request.candidate.imageId, buildRecord, version: "1.0" })
    await writeFile(join(directory, "ledger.json"), JSON.stringify({ ...JSON.parse(legacy), active: request.id, entries: [{ ...JSON.parse(legacy).entries[0], state: "switching" }] }))
    await expect(store.migrateLegacy({ [request.id]: release })).rejects.toThrow("manual recovery")
  } finally {
    await rm(directory, { recursive: true, force: true })
    await rm(release, { recursive: true, force: true })
  }
})

test("durable admission reconciles retries, serializes competitors and fails closed on corruption", async () => {
  const directory = await mkdtemp(join(tmpdir(), "positronic-update-ledger-"))
  try {
    const store = new UpdateLedger.Store(directory)
    await expect(store.submit(request, "invalid-digest")).rejects.toThrow()
    expect(await store.active()).toBeUndefined()
    const [first, retry] = await Promise.all([store.submit(request), store.submit(request)])
    expect(first).toEqual(retry)
    expect(first.state).toBe("awaiting-barrier")
    expect(await new UpdateLedger.Store(directory).status(request.id)).toEqual(first)
    await expect(store.submit({ ...request, candidate: { ...request.candidate, imageId: digest("e") } })).rejects.toBeInstanceOf(UpdateLedger.Conflict)
    await expect(store.submit({ ...request, id: "request-2" })).rejects.toBeInstanceOf(UpdateLedger.Conflict)
    await expect(store.submit({ ...request, id: "../unsafe" })).rejects.toThrow()
    const saved = JSON.parse(await readFile(join(directory, "ledger.json"), "utf8"))
    expect(saved.entries).toHaveLength(1)
    await writeFile(join(directory, "ledger.json"), "{")
    await expect(store.submit(request)).rejects.toThrow()
    expect(await readFile(join(directory, "ledger.json"), "utf8")).toBe("{")
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test("separate processes contend and a lost response is recovered from disk", async () => {
  const directory = await mkdtemp(join(tmpdir(), "positronic-update-process-"))
  try {
    const script = `import { UpdateLedger } from ${JSON.stringify(join(import.meta.dir, "../src/update-ledger.ts"))};
      const store = new UpdateLedger.Store(process.argv[1]);
      await store.submit(JSON.parse(process.argv[2]));`
    const spawn = (id: string) => Bun.spawn([process.execPath, "-e", script, directory, JSON.stringify({ ...request, id })], {
      stdout: "ignore", stderr: "ignore",
    })
    const first = spawn("first")
    const second = spawn("second")
    const codes = await Promise.all([first.exited, second.exited])
    expect(codes.toSorted()).toEqual([0, 1])
    const winner = codes[0] === 0 ? "first" : "second"
    const recovered = await new UpdateLedger.Store(directory).submit({ ...request, id: winner })
    expect(await new UpdateLedger.Store(directory).status(winner)).toEqual(recovered)
    expect(recovered.state).toBe("awaiting-barrier")
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test("transitions are durable, conditional and retain completed request history", async () => {
  const directory = await mkdtemp(join(tmpdir(), "positronic-update-states-"))
  try {
    const store = new UpdateLedger.Store(directory)
    await store.submit(request)
    await expect(store.transition(request.id, "awaiting-barrier", "switching")).rejects.toBeInstanceOf(UpdateLedger.Conflict)
    await store.transition(request.id, "awaiting-barrier", "admitted")
    const releasing = await store.transition(request.id, "admitted", "releasing")
    expect(await new UpdateLedger.Store(directory).transition(request.id, "admitted", "releasing")).toEqual(releasing)
    await expect(store.transition(request.id, "awaiting-barrier", "cancelled")).rejects.toBeInstanceOf(UpdateLedger.Conflict)
    await store.transition(request.id, "releasing", "drained")
    const status = Schema.decodeUnknownSync(DeploymentSchema.Status)(await store.deploymentStatus(request.id))
    expect(status.transitions.map((item) => item.state)).toEqual(["awaiting-barrier", "admitted", "releasing", "drained"])
    expect(status.updatedAt!).toBeGreaterThanOrEqual(status.createdAt)
    await store.transition(request.id, "drained", "switching")
    await store.transition(request.id, "switching", "rolling-back")
    await store.transition(request.id, "rolling-back", "finalizing-rollback")
    const rolledBack = await store.transition(request.id, "finalizing-rollback", "rolled-back")
    expect(await new UpdateLedger.Store(directory).status(request.id)).toEqual(rolledBack)
    await store.submit({ ...request, id: "request-2" })
    expect(await store.submit(request)).toEqual(rolledBack)
    await expect(store.submit({ ...request, id: "request-3" })).rejects.toBeInstanceOf(UpdateLedger.Conflict)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test("ambiguous recovery keeps the deployment locked", async () => {
  const directory = await mkdtemp(join(tmpdir(), "positronic-update-ambiguous-"))
  try {
    const store = new UpdateLedger.Store(directory)
    await store.submit(request)
    await store.transition(request.id, "awaiting-barrier", "admitted")
    await store.transition(request.id, "admitted", "releasing")
    await store.transition(request.id, "releasing", "needs-manual-recovery")
    await expect(new UpdateLedger.Store(directory).submit({ ...request, id: "request-2" })).rejects.toBeInstanceOf(UpdateLedger.Conflict)
    await expect(store.transition(request.id, "needs-manual-recovery", "cancelled")).rejects.toBeInstanceOf(UpdateLedger.Conflict)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test("competing transitions cannot both advance the same request", async () => {
  const directory = await mkdtemp(join(tmpdir(), "positronic-update-race-"))
  try {
    const store = new UpdateLedger.Store(directory)
    await store.submit(request)
    await store.transition(request.id, "awaiting-barrier", "admitted")
    await store.transition(request.id, "admitted", "releasing")
    const results = await Promise.allSettled([
      store.transition(request.id, "releasing", "drained"),
      new UpdateLedger.Store(directory).transition(request.id, "releasing", "finalizing-cancellation"),
    ])
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1)
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1)
    expect(["drained", "finalizing-cancellation"]).toContain((await store.status(request.id))?.state ?? "missing")
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test("intents are durable, unique and fail closed on invalid or partial records", async () => {
  const directory = await mkdtemp(join(tmpdir(), "positronic-update-intents-"))
  try {
    const store = new UpdateLedger.Store(directory)
    await store.submit(request)
    expect(await store.intents(request.id)).toEqual([])
    await store.intent(request.id, "switch")
    expect((await new UpdateLedger.Store(directory).intents(request.id)).map((item) => item.effect)).toEqual(["switch"])
    await expect(store.intent(request.id, "switch")).rejects.toBeInstanceOf(UpdateLedger.Conflict)
    await writeFile(join(directory, "intents.jsonl"), '{"requestID":"request-1"}\n')
    await expect(store.intents(request.id)).rejects.toThrow()
    await writeFile(join(directory, "intents.jsonl"), '{"requestID":"request-1"}')
    await expect(store.intents(request.id)).rejects.toThrow("partial update intent")
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test("accepted deployment claim survives restart and is bound to the exact stored request", async () => {
  const directory = await mkdtemp(join(tmpdir(), "positronic-update-claim-"))
  try {
    const key = generateKeyPairSync("ed25519")
    const otherKey = generateKeyPairSync("ed25519")
    const store = new UpdateLedger.Store(directory)
    const envelope = DeploymentAuthorization.issue(key.privateKey, "submit", request, {
      sessionID: request.sessionID, requestId: request.id, target: request.target,
    })
    await expect(store.submitAuthorized(envelope, otherKey.publicKey)).rejects.toBeInstanceOf(DeploymentAuthorization.DeploymentDenied)
    const accepted = await store.submitAuthorized(envelope, key.publicKey)
    const recovered = await new UpdateLedger.Store(directory).status(request.id)
    expect(recovered).toEqual(accepted)
    store.verifyAuthorization(recovered!, key.publicKey)
    expect(await store.submitAuthorized(envelope, key.publicKey)).toEqual(accepted)
    expect(() => store.verifyAuthorization({ ...accepted, request: { ...request, sessionID: "other" } }, key.publicKey)).toThrow()
    expect(() => store.verifyAuthorization({ ...accepted, createdAt: accepted.createdAt + 100_000 }, key.publicKey)).toThrow()
    expect(() => store.verifyAuthorization(accepted, otherKey.publicKey)).toThrow()
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
