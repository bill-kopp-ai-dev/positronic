import { spawn } from "child_process"
import fs from "fs/promises"
import path from "path"
import { describe, expect } from "bun:test"
import { Context, Effect, Fiber, Layer } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { AppProcess } from "@opencode-ai/core/process"
import { BackgroundJob } from "@opencode-ai/core/background-job"
import { ShellJobReceipt } from "@opencode-ai/core/shell-job-receipt"
import { ShellSupervisor } from "@opencode-ai/core/shell-supervisor"
import { testEffect } from "./lib/effect"

const it = testEffect(Layer.mergeAll(LayerNode.compile(AppProcess.node), LayerNode.compile(BackgroundJob.node)))
const node = process.execPath
const owner = { type: "session" as const, sessionID: "ses_supervisor" }

const markerCommand = (marker: string, childPid: string, trap: boolean) => {
  const child = `const fs=require('fs');const marker=process.argv[1];setInterval(()=>fs.appendFileSync(marker,'c'),40)`
  const parent = [
    "const fs=require('fs');const {spawn}=require('child_process');",
    `const marker=${JSON.stringify(marker)};const childPid=${JSON.stringify(childPid)};`,
    `const child=spawn(process.execPath,['-e',${JSON.stringify(child)},marker],{stdio:'ignore'});`,
    "fs.writeFileSync(childPid,String(child.pid));",
    trap ? "process.on('SIGTERM',()=>setTimeout(()=>process.exit(0),300));" : "",
    "setInterval(()=>fs.appendFileSync(marker,'p'),40);",
  ].join("")
  return ChildProcess.make(node, ["-e", parent])
}

const alive = (pid: number) => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

const reap = (pid: number | undefined) => {
  if (!pid) return
  try {
    process.kill(-pid, "SIGKILL")
  } catch {
    // The fixture process has already left the process group.
  }
}

describe("ShellSupervisor", () => {
  if (process.platform === "win32") return

  it.live("stops owned processes when its layer scope closes", () =>
    Effect.gen(function* () {
      const dir = yield* Effect.promise(() => fs.mkdtemp("/tmp/shell-supervisor-"))
      const pid = yield* Effect.scoped(Effect.gen(function* () {
        const services = yield* Layer.build(LayerNode.compile(ShellSupervisor.node))
        const supervisor = Context.get(services, ShellSupervisor.Service)
        const launched = yield* supervisor.launch({
          directory: dir,
          id: "job-layer-scope",
          owner,
          location: dir,
          toolCallID: "call-layer-scope",
          commandText: "layer scope",
          command: ChildProcess.make(node, ["-e", "setInterval(() => {}, 1000)"]),
          wait: "100 millis",
          deadline: "10 seconds",
        })
        expect(launched.outcome).toBe("running")
        return launched.receipt.pid
      }))
      if (pid === undefined) return yield* Effect.die(new Error("running shell job did not record its process ID"))
      expect(alive(pid)).toBe(false)
      const receipt = yield* ShellJobReceipt.get(dir, "job-layer-scope", Date.now())
      expect(receipt?.state).toBe("cancelled")
      expect(receipt?.reason).toBe("shutdown")
      yield* Effect.promise(() => fs.rm(dir, { recursive: true, force: true }))
    }),
    10_000,
  )

  it.live("returns one inline result when the command ends inside the wait", () =>
    Effect.gen(function* () {
      const dir = yield* Effect.promise(() => fs.mkdtemp("/tmp/shell-supervisor-"))
      const supervisor = yield* ShellSupervisor.make()
      const result = yield* supervisor.launch({
        directory: dir,
        id: "job_inline",
        owner,
        location: dir,
        toolCallID: "call_inline",
        commandText: "exit-4",
        command: ChildProcess.make(node, ["-e", "process.exit(4)"]),
        wait: "2 seconds",
        deadline: "5 seconds",
      })
      expect(result.outcome).toBe("inline")
      if (result.outcome === "inline") expect(result.exitCode).toBe(4)
      expect(result.receipt.state).toBe("error")
      expect(result.receipt.reason).toBe("exit")
      const again = yield* ShellJobReceipt.get(dir, "job_inline", Date.now())
      expect(again?.completedAt).toBe(result.receipt.completedAt)
      yield* Effect.promise(() => fs.rm(dir, { recursive: true, force: true }))
    }),
  )

  it.live(
    "keeps the child after the wait and reaps it on cancel",
    () =>
      Effect.gen(function* () {
        const dir = yield* Effect.promise(() => fs.mkdtemp("/tmp/shell-supervisor-"))
        const marker = path.join(dir, "marker")
        const childPid = path.join(dir, "child.pid")
        const supervisor = yield* ShellSupervisor.make({ killGrace: "2 seconds", shutdownWait: "1 second" })
        const jobs = yield* BackgroundJob.Service
        const launched = yield* supervisor.launch({
          directory: dir,
          id: "job_live",
          owner,
          location: dir,
          toolCallID: "call_live",
          commandText: "marker",
          command: markerCommand(marker, childPid, true),
          wait: "200 millis",
          deadline: "10 seconds",
        })
        expect(launched.outcome).toBe("running")
        expect((yield* jobs.get("job_live"))?.status).toBe("running")
        const restarted = yield* BackgroundJob.make.pipe(Effect.scoped)
        expect(yield* restarted.get("job_live")).toBeUndefined()
        const pid = Number(yield* Effect.promise(() => fs.readFile(childPid, "utf8")))
        yield* Effect.sleep("200 millis")
        const grown = (yield* Effect.promise(() => fs.stat(marker))).size
        expect(grown).toBeGreaterThan(1)
        const canceling = yield* supervisor.cancel(dir, "job_live").pipe(Effect.forkChild)
        const open = yield* Effect.gen(function* () {
          for (let attempt = 0; attempt < 40; attempt++) {
            const receipt = yield* ShellJobReceipt.get(dir, "job_live", Date.now())
            if (receipt?.cancelRequestedAt && receipt.state === "running") return receipt
            yield* Effect.sleep("20 millis")
          }
          return yield* ShellJobReceipt.get(dir, "job_live", Date.now())
        })
        expect(typeof open?.cancelRequestedAt).toBe("number")
        expect(open?.state).toBe("running")
        const cancelled = yield* Fiber.join(canceling)
        expect(cancelled?.state).toBe("cancelled")
        expect(cancelled?.reason).toBe("cancel")
        yield* Effect.sleep("200 millis")
        expect((yield* Effect.promise(() => fs.stat(marker))).size).toBeGreaterThanOrEqual(grown)
        const settled = (yield* Effect.promise(() => fs.stat(marker))).size
        yield* Effect.sleep("250 millis")
        expect((yield* Effect.promise(() => fs.stat(marker))).size).toBe(settled)
        expect(alive(pid)).toBe(false)
        reap(launched.receipt.pid)
        yield* Effect.promise(() => fs.rm(dir, { recursive: true, force: true }))
      }),
    15_000,
  )

  it.live(
    "a cancel from another supervisor of the same process reaches the launched process",
    () =>
      Effect.gen(function* () {
        const dir = yield* Effect.promise(() => fs.mkdtemp("/tmp/shell-supervisor-"))
        const marker = path.join(dir, "marker")
        const childPid = path.join(dir, "child.pid")
        const launcher = yield* ShellSupervisor.make({ killGrace: "2 seconds", shutdownWait: "1 second" })
        const launched = yield* launcher.launch({
          directory: dir,
          id: "job_shared",
          owner,
          location: dir,
          toolCallID: "call_shared",
          commandText: "marker",
          command: markerCommand(marker, childPid, false),
          wait: "150 millis",
          deadline: "20 seconds",
        })
        expect(launched.outcome).toBe("running")
        const pid = Number(yield* Effect.promise(() => fs.readFile(childPid, "utf8")))
        // The operator side lives in another service graph of the same
        // process. It must still reach the process the launcher started.
        const operator = yield* ShellSupervisor.make({ killGrace: "2 seconds", shutdownWait: "1 second" })
        const cancelled = yield* operator.cancel(dir, "job_shared")
        expect(cancelled?.state).toBe("cancelled")
        expect(cancelled?.reason).toBe("cancel")
        yield* Effect.sleep("200 millis")
        expect(alive(pid)).toBe(false)
        reap(launched.receipt.pid)
        yield* Effect.promise(() => fs.rm(dir, { recursive: true, force: true }))
      }),
    15_000,
  )

  it.live(
    "ends the group once when the absolute deadline wins",
    () =>
      Effect.gen(function* () {
        const dir = yield* Effect.promise(() => fs.mkdtemp("/tmp/shell-supervisor-"))
        const marker = path.join(dir, "marker")
        const childPid = path.join(dir, "child.pid")
        const supervisor = yield* ShellSupervisor.make({ killGrace: "1 second", shutdownWait: "1 second" })
        const launched = yield* supervisor.launch({
          directory: dir,
          id: "job_deadline",
          owner,
          location: dir,
          toolCallID: "call_deadline",
          commandText: "marker",
          command: markerCommand(marker, childPid, false),
          wait: "150 millis",
          deadline: "400 millis",
        })
        expect(launched.outcome).toBe("running")
        const terminal = yield* Effect.gen(function* () {
          for (let attempt = 0; attempt < 40; attempt++) {
            const receipt = yield* ShellJobReceipt.get(dir, "job_deadline", Date.now())
            if (receipt && receipt.state !== "running" && receipt.state !== "reserved") return receipt
            yield* Effect.sleep("50 millis")
          }
          return yield* ShellJobReceipt.get(dir, "job_deadline", Date.now())
        })
        expect(terminal?.state).toBe("error")
        expect(terminal?.reason).toBe("deadline")
        const pid = Number(yield* Effect.promise(() => fs.readFile(childPid, "utf8")))
        yield* Effect.sleep("200 millis")
        const size = (yield* Effect.promise(() => fs.stat(marker))).size
        yield* Effect.sleep("250 millis")
        expect((yield* Effect.promise(() => fs.stat(marker))).size).toBe(size)
        expect(alive(pid)).toBe(false)
        reap(launched.receipt.pid)
        yield* Effect.promise(() => fs.rm(dir, { recursive: true, force: true }))
      }),
    15_000,
  )

  it.live(
    "stop reaps a running job and leaves a mismatched identity uncertain",
    () =>
      Effect.gen(function* () {
        const dir = yield* Effect.promise(() => fs.mkdtemp("/tmp/shell-supervisor-"))
        const supervisor = yield* ShellSupervisor.make({ killGrace: "500 millis", shutdownWait: "500 millis" })
        const covered = path.join(dir, "covered")
        const coveredPid = path.join(dir, "covered.pid")
        const launched = yield* supervisor.launch({
          directory: dir,
          id: "job_stop",
          owner,
          location: dir,
          toolCallID: "call_stop",
          commandText: "covered",
          command: markerCommand(covered, coveredPid, false),
          wait: "100 millis",
          deadline: "20 seconds",
        })
        expect(launched.outcome).toBe("running")
        const stray = yield* supervisor.launch({
          directory: dir,
          id: "job_stray",
          owner,
          location: dir,
          toolCallID: "call_stray",
          commandText: "stray",
          command: ChildProcess.make(node, ["-e", "setInterval(() => {}, 1000)"]),
          wait: "100 millis",
          deadline: "20 seconds",
        })
        yield* ShellJobReceipt.note(dir, "job_stray", { identity: "not-the-process" })
        yield* supervisor.stop
        const stopped = yield* ShellJobReceipt.get(dir, "job_stop", Date.now())
        expect(stopped?.state).toBe("cancelled")
        expect(stopped?.reason).toBe("shutdown")
        const child = Number(yield* Effect.promise(() => fs.readFile(coveredPid, "utf8")))
        expect(alive(child)).toBe(false)
        const uncertain = yield* ShellJobReceipt.get(dir, "job_stray", Date.now())
        expect(uncertain?.state).toBe("uncertain")
        expect(uncertain?.reason).toBe("identity")
        expect(uncertain?.identity).toBe("not-the-process")
        expect(alive(stray.receipt.pid ?? -1)).toBe(true)
        reap(stray.receipt.pid)
        reap(launched.receipt.pid)
        yield* Effect.promise(() => fs.rm(dir, { recursive: true, force: true }))
      }),
    15_000,
  )

  it.live("keeps a pre-spawn reservation reserved and marks a lost spawn uncertain once", () =>
    Effect.gen(function* () {
      const dir = yield* Effect.promise(() => fs.mkdtemp("/tmp/shell-supervisor-"))
      const marker = path.join(dir, "marker")
      yield* ShellJobReceipt.reserve(dir, {
        id: "before-spawn",
        owner,
        location: dir,
        toolCallID: "call-before",
        command: `printf x >> ${marker}`,
        now: 1,
      })
      const sleeper = yield* Effect.promise(
        () =>
          new Promise<number>((resolve, reject) => {
            const child = spawn("sleep", ["30"], { detached: true, stdio: "ignore" })
            child.unref()
            if (!child.pid) reject(new Error("sleep did not start"))
            else resolve(child.pid)
          }),
      )
      yield* ShellJobReceipt.reserve(dir, {
        id: "after-spawn",
        owner,
        location: dir,
        toolCallID: "call-after",
        command: "sleep 30",
        now: 2,
      })
      yield* ShellJobReceipt.note(dir, "after-spawn", { pid: sleeper, identity: "recorded-at-spawn" })
      yield* ShellJobReceipt.transition(dir, "after-spawn", "running", 3)
      const restarted = yield* ShellSupervisor.make()
      yield* restarted.recover(dir)
      yield* restarted.recover(dir)
      const reserved = yield* ShellJobReceipt.get(dir, "before-spawn", Date.now())
      expect(reserved?.state).toBe("reserved")
      expect(reserved?.pid).toBeUndefined()
      expect(yield* Effect.promise(() => fs.stat(marker).then(() => true, () => false))).toBe(false)
      const lost = yield* ShellJobReceipt.get(dir, "after-spawn", Date.now())
      expect(lost?.state).toBe("uncertain")
      expect(lost?.reason).toBe("restart")
      expect(lost?.pid).toBe(sleeper)
      expect(alive(sleeper)).toBe(true)
      const again = yield* ShellJobReceipt.get(dir, "after-spawn", Date.now())
      expect(again?.completedAt).toBe(lost?.completedAt)
      reap(sleeper)
      yield* Effect.promise(() => fs.rm(dir, { recursive: true, force: true }))
    }),
  )

  it.live("session stop reaps that session and leaves another session running", () =>
    Effect.gen(function* () {
      const dir = yield* Effect.promise(() => fs.mkdtemp("/tmp/shell-supervisor-"))
      const supervisor = yield* ShellSupervisor.make({ killGrace: "500 millis", shutdownWait: "500 millis" })
      const ownedMarker = path.join(dir, "owned")
      const otherMarker = path.join(dir, "other")
      const ownedPid = path.join(dir, "owned.pid")
      const otherPid = path.join(dir, "other.pid")
      const owned = yield* supervisor.launch({
        directory: dir,
        id: "job-owned",
        owner: { type: "session", sessionID: "ses_stop_owned" },
        location: dir,
        toolCallID: "call-owned",
        commandText: "owned",
        command: markerCommand(ownedMarker, ownedPid, false),
        wait: "100 millis",
        deadline: "20 seconds",
      })
      const other = yield* supervisor.launch({
        directory: dir,
        id: "job-other",
        owner: { type: "session", sessionID: "ses_stop_other" },
        location: dir,
        toolCallID: "call-other",
        commandText: "other",
        command: markerCommand(otherMarker, otherPid, false),
        wait: "100 millis",
        deadline: "20 seconds",
      })
      expect(owned.outcome).toBe("running")
      expect(other.outcome).toBe("running")
      expect(yield* supervisor.stopSession("ses_stop_owned")).toEqual(["job-owned"])
      const stopped = yield* ShellJobReceipt.get(dir, "job-owned", Date.now())
      expect(stopped?.state).toBe("cancelled")
      expect(stopped?.reason).toBe("shutdown")
      const otherReceipt = yield* ShellJobReceipt.get(dir, "job-other", Date.now())
      expect(otherReceipt?.state).toBe("running")
      const ownedChild = Number(yield* Effect.promise(() => fs.readFile(ownedPid, "utf8")))
      const otherChild = Number(yield* Effect.promise(() => fs.readFile(otherPid, "utf8")))
      expect(alive(ownedChild)).toBe(false)
      const grown = (yield* Effect.promise(() => fs.stat(otherMarker))).size
      yield* Effect.sleep("200 millis")
      expect((yield* Effect.promise(() => fs.stat(otherMarker))).size).toBeGreaterThan(grown)
      expect(alive(otherChild)).toBe(true)
      reap(other.receipt.pid)
      reap(owned.receipt.pid)
      yield* Effect.promise(() => fs.rm(dir, { recursive: true, force: true }))
    }),
    15_000,
  )

  it.live("a second launch of the same id does not start another process", () =>
    Effect.gen(function* () {
      const dir = yield* Effect.promise(() => fs.mkdtemp("/tmp/shell-supervisor-"))
      const supervisor = yield* ShellSupervisor.make({ killGrace: "200 millis", shutdownWait: "500 millis" })
      const counter = path.join(dir, "starts")
      const command = ChildProcess.make(node, [
        "-e",
        `require('fs').appendFileSync(${JSON.stringify(counter)}, 'x'); setInterval(() => {}, 1000)`,
      ])
      const first = yield* supervisor.launch({
        directory: dir,
        id: "job-once",
        owner,
        location: dir,
        toolCallID: "call-once",
        commandText: "once",
        command,
        wait: "100 millis",
        deadline: "10 seconds",
      })
      const second = yield* supervisor.launch({
        directory: dir,
        id: "job-once",
        owner,
        location: dir,
        toolCallID: "call-once",
        commandText: "once",
        command,
        wait: "100 millis",
        deadline: "10 seconds",
      })
      expect(first.outcome).toBe("running")
      expect(second.outcome).toBe("running")
      expect(second.receipt.pid).toBe(first.receipt.pid)
      yield* Effect.sleep("150 millis")
      expect(yield* Effect.promise(() => fs.readFile(counter, "utf8"))).toBe("x")
      yield* supervisor.cancel(dir, "job-once")
      const finished = yield* supervisor.launch({
        directory: dir,
        id: "job-once",
        owner,
        location: dir,
        toolCallID: "call-once",
        commandText: "once",
        command,
        wait: "100 millis",
        deadline: "10 seconds",
      })
      expect(finished.outcome).toBe("inline")
      expect(yield* Effect.promise(() => fs.readFile(counter, "utf8"))).toBe("x")
      yield* Effect.promise(() => fs.rm(dir, { recursive: true, force: true }))
    }),
  )
})
