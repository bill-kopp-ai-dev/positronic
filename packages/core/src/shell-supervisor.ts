export * as ShellSupervisor from "./shell-supervisor"

import { readFile } from "fs/promises"
import { Context, Deferred, Duration, Effect, Exit, Layer, Scope, Stream, SynchronizedRef } from "effect"
import type { PlatformError } from "effect/PlatformError"
import type { Closeable } from "effect/Scope"
import { ChildProcess, ChildProcessSpawner } from "effect/unstable/process"
import { BackgroundJob } from "./background-job"
import { makeGlobalNode } from "./effect/app-node"
import { AppProcess } from "./process"
import { ShellJobDelivery } from "./shell-job-delivery"
import { ShellJobReceipt } from "./shell-job-receipt"

export type LaunchInput = {
  readonly directory: string
  readonly id: string
  readonly owner: ShellJobReceipt.Owner
  readonly location: string
  readonly toolCallID: string
  readonly commandText: string
  readonly command: ChildProcess.Command
  readonly wait: Duration.Input
  readonly deadline: Duration.Input
}

export type LaunchResult =
  | { readonly outcome: "inline"; readonly receipt: ShellJobReceipt.Receipt; readonly exitCode: number }
  | { readonly outcome: "running"; readonly receipt: ShellJobReceipt.Receipt }

type Intent = "exit" | "deadline" | "cancel" | "shutdown"

type Live = {
  readonly directory: string
  readonly id: string
  readonly handle: ChildProcessSpawner.ChildProcessHandle
  readonly scope: Closeable
  readonly pid: number
  readonly identity: string
  readonly sessionID?: string
  readonly killGrace: Duration.Duration
  readonly done: Deferred.Deferred<ShellJobReceipt.Receipt>
  readonly claimed: SynchronizedRef.SynchronizedRef<boolean>
  intent: Intent
  exitCode?: number
}

/**
 * The live processes of this server process. The registry is process-wide on
 * purpose: the tool that launches a shell job and the operation that cancels
 * one can live in different service graphs, and both must reach the same
 * process. The receipt stays the durable record of the job.
 */
const lives = SynchronizedRef.makeUnsafe(new Map<string, Live>())

/** The ids this process is launching right now. Also process-wide. */
const inflight = SynchronizedRef.makeUnsafe(new Set<string>())

const finish = (live: Live, state: ShellJobReceipt.State, reason: string, close = true) =>
  Effect.gen(function* () {
    const won = yield* SynchronizedRef.modify(live.claimed, (taken) => [!taken, true] as const)
    if (!won) return yield* Deferred.await(live.done)
    const attempted = yield* Effect.exit(
      ShellJobReceipt.transition(live.directory, live.id, state, Date.now(), {
        reason,
        ...(live.exitCode === undefined ? {} : { exitCode: live.exitCode }),
      }),
    )
    const receipt = Exit.isSuccess(attempted)
      ? attempted.value
      : yield* ShellJobReceipt.get(live.directory, live.id, Date.now())
    if (receipt) {
      yield* ShellJobDelivery.attach(live.directory, receipt)
      yield* Deferred.succeed(live.done, receipt).pipe(Effect.ignore)
    }
    yield* SynchronizedRef.update(lives, (map) => {
      const next = new Map(map)
      next.delete(live.id)
      return next
    })
    if (close) yield* Scope.close(live.scope, Exit.void).pipe(Effect.ignore)
    if (receipt) return receipt
    return yield* Deferred.await(live.done)
  })

const matchesIdentity = (live: Live) =>
  Effect.gen(function* () {
    const receipt = yield* ShellJobReceipt.get(live.directory, live.id, Date.now())
    const current = yield* Effect.promise(() => processIdentity(live.pid))
    return current !== "" && current === receipt?.identity
  })

const signal = (live: Live) =>
  Effect.gen(function* () {
    if (!(yield* matchesIdentity(live))) {
      yield* finish(live, "uncertain", "identity", false)
      return false
    }
    yield* live.handle.kill({ forceKillAfter: live.killGrace }).pipe(Effect.ignore)
    return true
  })

const watchExit = (live: Live, outputDone: Deferred.Deferred<void>) =>
  Effect.forkDetach(
    Effect.gen(function* () {
      const ended = yield* Effect.exit(live.handle.exitCode)
      if (Exit.isSuccess(ended)) live.exitCode = Number(ended.value)
      yield* Deferred.await(outputDone).pipe(Effect.timeoutOption("1 second"))
      if (yield* Deferred.isDone(live.done)) return
      const intent = live.intent
      const state =
        intent === "cancel" || intent === "shutdown"
          ? "cancelled"
          : intent === "deadline"
            ? "error"
            : live.exitCode === 0
              ? "completed"
              : "error"
      yield* finish(live, state, intent === "exit" ? "exit" : intent)
    }),
    { startImmediately: true },
  )

/**
 * The supervisor owns the processes of this server process. The durable receipt
 * is the record that survives the interactive wait. BackgroundJob only mirrors
 * work still alive in this process.
 */
export interface Interface {
  readonly launch: (request: LaunchInput) => Effect.Effect<LaunchResult, PlatformError>
  readonly cancel: (directory: string, id: string) => Effect.Effect<ShellJobReceipt.Receipt | undefined>
  readonly stop: Effect.Effect<void>
  readonly stopSession: (sessionID: string) => Effect.Effect<string[]>
  readonly recover: (directory: string) => Effect.Effect<void>
}

export class Service extends Context.Service<Service, Interface>()("@opencode/ShellSupervisor") {}

/**
 * Builds one supervisor. The live processes it holds are the ones of the
 * whole server process, so a supervisor built in another service graph still
 * reaches them.
 */
export const make = (input?: { readonly killGrace?: Duration.Input; readonly shutdownWait?: Duration.Input }) =>
  Effect.gen(function* () {
    const processes = yield* AppProcess.Service
    const jobs = yield* BackgroundJob.Service
    const killGrace = Duration.fromInputUnsafe(input?.killGrace ?? Duration.seconds(2))
    const shutdownWait = Duration.fromInputUnsafe(input?.shutdownWait ?? Duration.millis(500))

    const release = (id: string) =>
      SynchronizedRef.update(inflight, (set) => {
        const next = new Set(set)
        next.delete(id)
        return next
      })

    const claim = (id: string) =>
      SynchronizedRef.modify(inflight, (set) => {
        if (set.has(id)) return [false, set] as const
        const next = new Set(set)
        next.add(id)
        return [true, next] as const
      })

    const adopt = (receipt: ShellJobReceipt.Receipt): LaunchResult => {
      if (receipt.state === "reserved" || receipt.state === "running") return { outcome: "running", receipt }
      const exitCode = receipt.exitCode ?? (receipt.state === "completed" ? 0 : -1)
      return { outcome: "inline", receipt, exitCode }
    }

    const currentReceipt = (request: LaunchInput) =>
      ShellJobReceipt.get(request.directory, request.id, Date.now())

    const waitForOwner = (request: LaunchInput) =>
      Effect.gen(function* () {
        for (let attempt = 0; attempt < 250; attempt++) {
          const receipt = yield* currentReceipt(request)
          if (receipt && receipt.state !== "reserved") return adopt(receipt)
          if (!(yield* SynchronizedRef.get(inflight)).has(request.id)) break
          yield* Effect.sleep("20 millis")
        }
        const receipt = yield* currentReceipt(request)
        if (receipt && receipt.state !== "reserved") return adopt(receipt)
        return undefined
      })

    const spawn = (request: LaunchInput) =>
      Effect.gen(function* () {
        const scope = yield* Scope.make()
        let published = false
        const result = yield* Effect.gen(function* () {
          const started = yield* Effect.uninterruptible(
            Effect.gen(function* () {
              const handle = yield* processes.spawn(request.command).pipe(Scope.provide(scope))
              const pid = Number(handle.pid)
              const identity = yield* Effect.promise(() => processIdentity(pid))
              yield* ShellJobReceipt.note(request.directory, request.id, { pid, identity })
              const running = yield* ShellJobReceipt.transition(request.directory, request.id, "running", Date.now())
              const done = yield* Deferred.make<ShellJobReceipt.Receipt>()
              const claimed = yield* SynchronizedRef.make(false)
              const live: Live = {
                directory: request.directory,
                id: request.id,
                handle,
                scope,
                pid,
                identity,
                sessionID: request.owner.type === "session" ? request.owner.sessionID : undefined,
                killGrace,
                done,
                claimed,
                intent: "exit",
              }
              yield* SynchronizedRef.update(lives, (map) => new Map(map).set(request.id, live))
              yield* jobs.start({
                id: request.id,
                type: "shell",
                metadata: { receipt: true },
                run: Deferred.await(done).pipe(Effect.as("settled")),
              })
              const outputDone = yield* Deferred.make<void>()
              yield* Effect.forkDetach(
                Stream.runForEach(handle.all, (chunk) =>
                  ShellJobReceipt.appendOutput(request.directory, request.id, chunk).pipe(Effect.ignore),
                ).pipe(Effect.ensuring(Deferred.succeed(outputDone, undefined).pipe(Effect.ignore))),
                { startImmediately: true },
              )
              yield* watchExit(live, outputDone)
              published = true
              yield* release(request.id)
              yield* Effect.forkDetach(
                Effect.gen(function* () {
                  yield* Effect.sleep(request.deadline)
                  if (yield* Deferred.isDone(done)) return
                  live.intent = "deadline"
                  const signalled = yield* signal(live)
                  if (!signalled) return
                  const ended = yield* Effect.exit(handle.exitCode).pipe(Effect.timeoutOption(shutdownWait))
                  if (ended._tag === "None") yield* finish(live, "uncertain", "deadline")
                }),
                { startImmediately: true },
              )
              return { live, running }
            }),
          )
          const early = yield* Deferred.await(started.live.done).pipe(Effect.timeoutOption(request.wait))
          if (early._tag === "Some")
            return {
              outcome: "inline" as const,
              receipt: early.value,
              exitCode: started.live.exitCode ?? early.value.exitCode ?? -1,
            }
          const receipt = (yield* currentReceipt(request)) ?? started.running
          return { outcome: "running" as const, receipt }
        }).pipe(
          Effect.ensuring(
            Effect.gen(function* () {
              yield* release(request.id)
              if (published) return
              yield* Scope.close(scope, Exit.void).pipe(Effect.ignore)
            }),
          ),
        )
        return result
      })

    const begin = (request: LaunchInput) =>
      Effect.gen(function* () {
        for (;;) {
          if (!(yield* claim(request.id))) {
            const waited = yield* waitForOwner(request)
            if (waited) return waited
            continue
          }
          const again = yield* currentReceipt(request)
          if (again && again.state !== "reserved") {
            yield* release(request.id)
            return adopt(again)
          }
          return yield* spawn(request)
        }
      })

    const launch = (request: LaunchInput) =>
      Effect.gen(function* () {
        const reserved = yield* ShellJobReceipt.reserve(request.directory, {
          id: request.id,
          owner: request.owner,
          location: request.location,
          toolCallID: request.toolCallID,
          command: request.commandText,
          now: Date.now(),
        })
        if (reserved.state !== "reserved") return adopt(reserved)
        return yield* begin(request)
      })

    const cancel = (directory: string, id: string) =>
      Effect.gen(function* () {
        const live = (yield* SynchronizedRef.get(lives)).get(id)
        if (!live) return yield* ShellJobReceipt.get(directory, id, Date.now())
        yield* ShellJobReceipt.note(directory, id, { cancelRequestedAt: Date.now() })
        live.intent = "cancel"
        const signalled = yield* signal(live)
        if (!signalled) return yield* Deferred.await(live.done)
        const ended = yield* Effect.exit(live.handle.exitCode).pipe(Effect.timeoutOption(shutdownWait))
        if (ended._tag === "None") return yield* finish(live, "uncertain", "cancel")
        return yield* Deferred.await(live.done)
      })

    const shutdown = (id: string) =>
      Effect.gen(function* () {
        const live = (yield* SynchronizedRef.get(lives)).get(id)
        if (!live || (yield* Deferred.isDone(live.done))) return
        live.intent = "shutdown"
        const signalled = yield* signal(live)
        if (!signalled) return
        const ended = yield* Deferred.await(live.done).pipe(Effect.timeoutOption(shutdownWait))
        if (ended._tag === "None") yield* finish(live, "uncertain", "shutdown")
      })

    const stop = Effect.gen(function* () {
      const current = yield* SynchronizedRef.get(lives)
      yield* Effect.forEach([...current.keys()], shutdown, { discard: true })
    })

    const stopSession = (sessionID: string) =>
      Effect.gen(function* () {
        const current = yield* SynchronizedRef.get(lives)
        const owned = [...current.values()].flatMap((live) => (live.sessionID === sessionID ? [live.id] : []))
        yield* Effect.forEach(owned, shutdown, { discard: true })
        return owned
      })

    /**
     * Reopens a receipt directory after this process lost the spawn. Reserved
     * stays reserved. Running work this supervisor did not launch becomes
     * uncertain. PIDs are not read and are not signalled.
     */
    const recover = (directory: string) =>
      Effect.gen(function* () {
        const receipts = yield* ShellJobReceipt.list(directory, Date.now())
        const live = yield* SynchronizedRef.get(lives)
        for (const receipt of receipts) {
          if (receipt.state !== "running" || live.has(receipt.id)) continue
          const next = yield* Effect.exit(
            ShellJobReceipt.transition(directory, receipt.id, "uncertain", Date.now(), { reason: "restart" }),
          )
          if (Exit.isFailure(next)) continue
          yield* ShellJobDelivery.attach(directory, next.value)
        }
      })

    return { launch, cancel, stop, stopSession, recover }
  })

const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const implementation = yield* make()
    yield* Effect.addFinalizer(() => implementation.stop)
    return Service.of(implementation)
  }),
)

/**
 * The supervisor is a global service: the process it owns belongs to the
 * server process, not to one Location. The tools that launch a shell job and
 * the operations that cancel one must share this instance, otherwise a cancel
 * reaches a registry that never saw the process.
 */
export const node = makeGlobalNode({ service: Service, layer, deps: [AppProcess.node, BackgroundJob.node] })

async function processIdentity(pid: number) {
  const stat = await readFile(`/proc/${pid}/stat`, "utf8").catch(() => "")
  const marker = stat.lastIndexOf(")")
  if (marker < 0) return ""
  return stat.slice(marker + 2).split(" ")[19] ?? ""
}
