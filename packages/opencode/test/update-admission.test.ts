import { expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Deferred, Effect, Exit, Fiber, Scope } from "effect"
import { SessionAdmission } from "@opencode-ai/core/session/admission"
import { UpdateBarrier } from "@positronic/mcp-docker/update-barrier"
import { UpdateAdmission } from "../src/positronic/runtime/update-admission"
import { Runner } from "../src/effect/runner"

test("admission leases independently hold the host barrier until their own release", async () => {
  const directory = await mkdtemp(join(tmpdir(), "positronic-session-admission-"))
  try {
    const barrier = new UpdateBarrier.Barrier(directory)
    const program = Effect.gen(function* () {
      const admission = yield* SessionAdmission.Service
      const first = yield* admission.acquire("session")
      const second = yield* admission.acquire("session")
      yield* Effect.promise(() => barrier.install("update"))
      expect(yield* admission.closed).toBe(true)
      expect(Exit.isFailure(yield* Effect.exit(admission.acquire("other")))).toBe(true)
      yield* first.release
      yield* first.release
      expect(yield* Effect.promise(() => barrier.drained("update"))).toBe(false)
      yield* second.release
      expect(yield* Effect.promise(() => barrier.drained("update"))).toBe(true)
    }).pipe(Effect.provide(UpdateAdmission.layer(directory)))
    await Effect.runPromise(program)
    await barrier.release("update")
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
test("admission requires an absolute shared directory", () => {
  expect(() => UpdateAdmission.layer("relative")).toThrow("must be absolute")
})

test("runner retains its lease through its idle finalizer", async () => {
  const directory = await mkdtemp(join(tmpdir(), "positronic-runner-finalize-"))
  try {
    const barrier = new UpdateBarrier.Barrier(directory)
    const program = Effect.scoped(Effect.gen(function* () {
      const admission = yield* SessionAdmission.Service
      const scope = yield* Scope.Scope
      const started = yield* Deferred.make<void>()
      const finish = yield* Deferred.make<void>()
      const idleStarted = yield* Deferred.make<void>()
      const idleFinish = yield* Deferred.make<void>()
      const runner = Runner.make<void, SessionAdmission.Closed>(scope, {
        onIdle: Deferred.succeed(idleStarted, undefined).pipe(Effect.andThen(Deferred.await(idleFinish))),
        protect: (work) => Effect.acquireUseRelease(admission.acquire("session"), () => work, (lease) => lease.release),
      })
      const running = yield* runner.ensureRunning(Deferred.succeed(started, undefined).pipe(Effect.andThen(Deferred.await(finish)))).pipe(Effect.forkChild)
      yield* Deferred.await(started)
      yield* Deferred.succeed(finish, undefined)
      yield* Deferred.await(idleStarted)
      yield* Effect.promise(() => barrier.install("update"))
      expect(yield* Effect.promise(() => barrier.requesterReleased("update"))).toBe(false)
      yield* Deferred.succeed(idleFinish, undefined)
      yield* Fiber.join(running)
      while (!(yield* Effect.promise(() => barrier.requesterReleased("update")))) yield* Effect.yieldNow
      expect(yield* Effect.promise(() => barrier.requesterReleased("update"))).toBe(true)
      yield* Effect.promise(() => barrier.release("update"))
    })).pipe(Effect.provide(UpdateAdmission.layer(directory)))
    await Effect.runPromise(program)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test("runner returns to idle if the barrier closes before its work starts", async () => {
  const directory = await mkdtemp(join(tmpdir(), "positronic-runner-denied-"))
  try {
    const barrier = new UpdateBarrier.Barrier(directory)
    await barrier.install("update")
    const program = Effect.scoped(Effect.gen(function* () {
      const admission = yield* SessionAdmission.Service
      const scope = yield* Scope.Scope
      let busy = 0
      let idle = 0
      const runner = Runner.make<void, SessionAdmission.Closed>(scope, {
        protect: (work) => Effect.acquireUseRelease(admission.acquire("session"), () => work, (lease) => lease.release),
        onBusy: Effect.sync(() => { busy++ }),
        onIdle: Effect.sync(() => { idle++ }),
      })
      expect(Exit.isFailure(yield* Effect.exit(runner.runIfIdle(Effect.die("unexpected work"))))).toBe(true)
      expect(runner.busy).toBe(false)
      expect(Exit.isFailure(yield* Effect.exit(runner.startShell(Effect.die("unexpected shell"))))).toBe(true)
      expect(busy).toBe(0)
      expect(idle).toBe(0)
      expect(yield* Effect.promise(() => barrier.requesterReleased("update"))).toBe(true)
    })).pipe(Effect.provide(UpdateAdmission.layer(directory)))
    await Effect.runPromise(program)
    await barrier.release("update")
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test("application service graph selects the configured shared barrier", async () => {
  const directory = await mkdtemp(join(tmpdir(), "positronic-configured-admission-"))
  try {
    const barrier = new UpdateBarrier.Barrier(directory)
    await barrier.install("update")
    const script = `
      import { Effect, Exit } from "effect";
      import { SessionAdmission } from "@opencode-ai/core/session/admission";
      import { AppNodeBuilderV1 } from ${JSON.stringify(join(import.meta.dir, "../src/effect/app-node-builder-v1.ts"))};
      const result = await Effect.runPromise(Effect.gen(function* () {
        const admission = yield* SessionAdmission.Service;
        return yield* Effect.exit(admission.acquire("session"));
      }).pipe(Effect.provide(AppNodeBuilderV1.build(SessionAdmission.node))));
      if (!Exit.isFailure(result)) process.exit(1);
    `
    const child = Bun.spawn([process.execPath, "-e", script], {
      env: { ...process.env, POSITRONIC_UPDATE_BARRIER_DIR: directory }, stdout: "pipe", stderr: "pipe",
    })
    const [code, stderr] = await Promise.all([child.exited, new Response(child.stderr).text()])
    expect({ code, stderr }).toEqual({ code: 0, stderr: "" })
    await barrier.release("update")
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
