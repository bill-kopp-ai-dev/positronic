import fs from "fs/promises"
import { realpathSync } from "node:fs"
import path from "path"
import { describe, expect, test } from "bun:test"
import { Effect, Layer } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { FSUtil } from "@opencode-ai/core/fs-util"
import { Config } from "@opencode-ai/core/config"
import { AppNodeBuilder } from "@opencode-ai/core/effect/app-node-builder"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { Location } from "@opencode-ai/core/location"
import { LocationMutation } from "@opencode-ai/core/location-mutation"
import { PermissionV2 } from "@opencode-ai/core/permission"
import { AppProcess } from "@opencode-ai/core/process"
import { AbsolutePath } from "@opencode-ai/core/schema"
import { SessionV2 } from "@opencode-ai/core/session"
import { BashTool } from "@opencode-ai/core/tool/bash"
import { ShellBackground } from "@opencode-ai/core/shell-background"
import { ShellJobDelivery } from "@opencode-ai/core/shell-job-delivery"
import { ShellJobReceipt } from "@opencode-ai/core/shell-job-receipt"
import { ToolRegistry } from "@opencode-ai/core/tool/registry"
import { ToolOutputStore } from "@opencode-ai/core/tool-output-store"
import { location } from "./fixture/location"
import { tmpdir } from "./fixture/tmpdir"
import { testEffect } from "./lib/effect"
import { toolIdentity, executeTool, settleTool, toolDefinitions } from "./lib/tool"

const sessionID = SessionV2.ID.make("ses_bash_tool_test")

const pidAlive = (pid: number) => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}
const assertions: PermissionV2.AssertInput[] = []
const runs: Array<{
  readonly command: string
  readonly cwd?: string
  readonly shell?: string | boolean
  readonly options?: AppProcess.RunToSinkOptions
}> = []
let denyAction: string | undefined
let output = Buffer.from("hello\n")
let exitCode = 0
let truncated = false
let timedOut = false
let runFailure: AppProcess.AppProcessError | undefined
let afterPermission = (_input: PermissionV2.AssertInput): Effect.Effect<void> => Effect.void

const permission = Layer.succeed(
  PermissionV2.Service,
  PermissionV2.Service.of({
    assert: (input) =>
      Effect.sync(() => assertions.push(input)).pipe(
        Effect.andThen(Effect.suspend(() => afterPermission(input))),
        Effect.andThen(
          input.action === denyAction ? Effect.fail(new PermissionV2.BlockedError({ rules: [] })) : Effect.void,
        ),
      ),
    ask: () => Effect.die("unused"),
    reply: () => Effect.die("unused"),
    get: () => Effect.die("unused"),
    forSession: () => Effect.die("unused"),
    list: () => Effect.die("unused"),
  }),
)
const appProcess = Layer.succeed(
  AppProcess.Service,
  AppProcess.Service.of({
    runToSink: (
      command: ChildProcess.Command,
      sink: (chunk: Uint8Array) => Effect.Effect<void>,
      options?: AppProcess.RunToSinkOptions,
    ) =>
      Effect.suspend(() => {
        if (command._tag !== "StandardCommand") throw new Error("expected standard command")
        runs.push({ command: command.command, cwd: command.options.cwd, shell: command.options.shell, options })
        if (runFailure) return Effect.fail(runFailure)
        return Effect.gen(function* () {
          if (!timedOut) yield* sink(output)
          return {
            exitCode: timedOut ? undefined : exitCode,
            bytes: timedOut ? 0 : output.length,
            truncated,
            timedOut,
          }
        })
      }),
  } as unknown as AppProcess.Interface),
)
const config = Layer.succeed(
  Config.Service,
  Config.Service.of({
    entries: () => Effect.succeed([]),
  }),
)

const reset = () => {
  assertions.length = 0
  runs.length = 0
  denyAction = undefined
  runFailure = undefined
  afterPermission = () => Effect.void
  output = Buffer.from("hello\n")
  exitCode = 0
  truncated = false
  timedOut = false
}

const withTool = <A, E, R>(
  directory: string,
  body: (registry: ToolRegistry.Interface) => Effect.Effect<A, E, R>,
  processLayer: Layer.Layer<AppProcess.Service> = appProcess,
) => {
  const activeLocation = Layer.succeed(
    Location.Service,
    Location.Service.of(location({ directory: AbsolutePath.make(directory) })),
  )
  return Effect.gen(function* () {
    return yield* body(yield* ToolRegistry.Service)
  }).pipe(
    Effect.provide(
      AppNodeBuilder.build(
        LayerNode.group([
          ToolRegistry.node,
          ToolRegistry.toolsNode,
          LocationMutation.node,
          BashTool.node,
          ShellBackground.node,
        ]),
        [
          [Location.node, activeLocation],
          [PermissionV2.node, permission],
          [AppProcess.node, processLayer],
          [Config.node, config],
          [ToolOutputStore.node, ToolOutputStore.nodeWithoutConfig],
        ],
      ),
    ),
  )
}

const call = (input: typeof BashTool.Input.Type, id = "call-bash") => ({
  sessionID,
  ...toolIdentity,
  call: { type: "tool-call" as const, id, name: "bash", input },
})

const it = testEffect(Layer.empty)

describe("BashTool", () => {
  it.live("registers and returns structured successful output from the active Location", () =>
    Effect.acquireUseRelease(
      Effect.promise(() => tmpdir()),
      (tmp) => {
        reset()
        return withTool(tmp.path, (registry) =>
          Effect.gen(function* () {
            const definitions = yield* toolDefinitions(registry)
            expect(definitions.map((tool) => tool.name).sort()).toEqual(["bash", "shell_job", "shell_job_cancel"])
            const bash = definitions.find((tool) => tool.name === "bash")
            expect(bash?.inputSchema).toHaveProperty("properties.background")
            expect(bash?.inputSchema).toHaveProperty("properties.deadline")
            expect(bash?.inputSchema).not.toHaveProperty("properties.description")
            expect(bash?.outputSchema).not.toHaveProperty("properties.output")
            expect(bash?.outputSchema).not.toHaveProperty("properties.command")
            expect(bash?.outputSchema).not.toHaveProperty("properties.cwd")
            expect(yield* toolDefinitions(registry, [{ action: "bash", resource: "*", effect: "deny" }])).toEqual([])
            expect(yield* settleTool(registry, call({ command: "pwd" }))).toEqual({
              result: {
                type: "content",
                value: [
                  { type: "text", text: "hello\n" },
                  { type: "text", text: "Command exited with code 0." },
                ],
              },
              output: {
                structured: {
                  exit: 0,
                  truncated: false,
                  bytes: 6,
                  limit: ToolOutputStore.MAX_STORED_BYTES,
                },
                content: [
                  { type: "text", text: "hello\n" },
                  { type: "text", text: "Command exited with code 0." },
                ],
              },
            })
            expect(runs).toMatchObject([{ command: "pwd", cwd: realpathSync(tmp.path) }])
            expect(runs[0]?.options).toMatchObject({
              maxBytes: ToolOutputStore.MAX_STORED_BYTES,
            })
            expect(assertions).toMatchObject([{ sessionID, action: "bash", resources: ["pwd"], save: ["pwd"] }])
          }),
        )
      },
      (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
    ),
  )

  it.live("resolves a relative workdir from the active Location", () =>
    Effect.acquireUseRelease(
      Effect.promise(() => tmpdir()),
      (tmp) => {
        reset()
        return Effect.promise(() => fs.mkdir(path.join(tmp.path, "src"))).pipe(
          Effect.andThen(
            withTool(tmp.path, (registry) => executeTool(registry, call({ command: "pwd", workdir: "src" }))),
          ),
          Effect.andThen(
            Effect.sync(() => expect(runs).toMatchObject([{ cwd: realpathSync(path.join(tmp.path, "src")) }])),
          ),
        )
      },
      (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
    ),
  )

  it.live("rejects a workdir that stops being a directory during approval", () =>
    Effect.acquireUseRelease(
      Effect.promise(() => tmpdir()),
      (tmp) => {
        reset()
        const workdir = path.join(tmp.path, "src")
        afterPermission = (input) =>
          input.action === "bash"
            ? Effect.promise(async () => {
                await fs.rm(workdir, { recursive: true })
                await fs.writeFile(workdir, "not a directory")
              }).pipe(Effect.orDie)
            : Effect.void
        return Effect.promise(() => fs.mkdir(workdir)).pipe(
          Effect.andThen(
            withTool(tmp.path, (registry) => executeTool(registry, call({ command: "pwd", workdir: "src" }))),
          ),
          Effect.andThen(
            Effect.sync(() => {
              expect(runs).toEqual([])
              expect(assertions.map((input) => input.action)).toEqual(["bash"])
            }),
          ),
        )
      },
      (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
    ),
  )

  if (process.platform !== "win32") {
    it.live("executes a real shell command through AppProcess", () =>
      Effect.acquireUseRelease(
        Effect.promise(() => tmpdir()),
        (tmp) => {
          reset()
          return withTool(
            tmp.path,
            (registry) => settleTool(registry, call({ command: "printf core-bash" })),
            LayerNode.compile(AppProcess.node),
          ).pipe(
            Effect.andThen((settled) =>
              Effect.sync(() => {
                expect(settled.result).toEqual({
                  type: "content",
                  value: [
                    { type: "text", text: "core-bash" },
                    { type: "text", text: "Command exited with code 0." },
                  ],
                })
                expect(settled.output?.structured).toMatchObject({
                  exit: 0,
                })
                expect(settled.output?.structured).not.toHaveProperty("output")
              }),
            ),
          )
        },
        (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
      ),
    )
  }

  it.live("approves an explicit external workdir before bash execution", () =>
    Effect.acquireUseRelease(
      Effect.promise(() => Promise.all([tmpdir(), tmpdir()])),
      ([active, outside]) => {
        reset()
        return withTool(active.path, (registry) =>
          executeTool(registry, call({ command: "pwd", workdir: outside.path })),
        ).pipe(
          Effect.andThen(
            Effect.sync(() => {
              expect(assertions.map((item) => item.action)).toEqual(["external_directory", "bash"])
              expect(assertions[0]).toMatchObject({
                resources: [path.join(realpathSync(outside.path), "*").replaceAll("\\", "/")],
              })
              expect(runs).toHaveLength(1)
            }),
          ),
        )
      },
      ([active, outside]) =>
        Effect.promise(() =>
          Promise.all([active[Symbol.asyncDispose](), outside[Symbol.asyncDispose]()]).then(() => undefined),
        ),
    ),
  )

  it.live("does not reserve a background job when bash is denied", () =>
    Effect.acquireUseRelease(
      Effect.promise(() => tmpdir()),
      (tmp) => {
        reset()
        denyAction = "bash"
        return withTool(tmp.path, (registry) =>
          executeTool(registry, call({ command: "sleep 30", background: true, deadline: 5_000 }, "call-deny-bg")),
        ).pipe(
          Effect.andThen(() =>
            Effect.gen(function* () {
              expect(runs).toEqual([])
              expect(yield* ShellJobReceipt.get(BashTool.receiptDirectory(), "call-deny-bg", Date.now())).toBeUndefined()
            }),
          ),
        )
      },
      (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
    ),
  )

  it.live("rejects a deadline without the background request", () =>
    Effect.acquireUseRelease(
      Effect.promise(() => tmpdir()),
      (tmp) => {
        reset()
        return withTool(tmp.path, (registry) =>
          settleTool(registry, call({ command: "pwd", deadline: 5_000 }, "call-deadline-only")),
        ).pipe(
          Effect.andThen((settled) =>
            Effect.sync(() => {
              expect(runs).toEqual([])
              expect(settled.result).toMatchObject({
                type: "error",
                value: expect.stringContaining("background true and a deadline"),
              })
            }),
          ),
        )
      },
      (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
    ),
  )

  it.live("does not execute after external-directory or bash denial", () =>
    Effect.acquireUseRelease(
      Effect.promise(() => Promise.all([tmpdir(), tmpdir()])),
      ([active, outside]) =>
        Effect.gen(function* () {
          reset()
          denyAction = "external_directory"
          yield* withTool(active.path, (registry) =>
            executeTool(registry, call({ command: "pwd", workdir: outside.path })),
          )
          expect(assertions.map((item) => item.action)).toEqual(["external_directory"])
          expect(runs).toEqual([])

          reset()
          denyAction = "bash"
          yield* withTool(active.path, (registry) => executeTool(registry, call({ command: "pwd" })))
          expect(assertions.map((item) => item.action)).toEqual(["bash"])
          expect(runs).toEqual([])
        }),
      ([active, outside]) =>
        Effect.promise(() =>
          Promise.all([active[Symbol.asyncDispose](), outside[Symbol.asyncDispose]()]).then(() => undefined),
        ),
    ),
  )

  it.live("reports external command arguments as advisory warnings without enforcing approval", () =>
    Effect.acquireUseRelease(
      Effect.promise(() => Promise.all([tmpdir(), tmpdir()])),
      ([active, outside]) => {
        reset()
        denyAction = "external_directory"
        const target = path.join(outside.path, "secret.txt")
        return withTool(active.path, (registry) => settleTool(registry, call({ command: `cat ${target}` }))).pipe(
          Effect.andThen((settled) =>
            Effect.sync(() => {
              expect(assertions.map((item) => item.action)).toEqual(["bash"])
              expect(runs).toHaveLength(1)
              expect(settled.output?.structured).toMatchObject({
                truncated: false,
              })
              expect(settled.output?.structured).not.toHaveProperty("warnings")
              expect(settled.output?.content[1]).toMatchObject({
                type: "text",
                text: expect.stringContaining("Warnings:"),
              })
            }),
          ),
        )
      },
      ([active, outside]) =>
        Effect.promise(() =>
          Promise.all([active[Symbol.asyncDispose](), outside[Symbol.asyncDispose]()]).then(() => undefined),
        ),
    ),
  )

  it.live("keeps non-zero exits useful", () =>
    Effect.acquireUseRelease(
      Effect.promise(() => tmpdir()),
      (tmp) => {
        reset()
        exitCode = 7
        output = Buffer.from("HEAD full output TAIL")
        return withTool(tmp.path, (registry) => settleTool(registry, call({ command: "false" }, "call-overflow"))).pipe(
          Effect.andThen((settled) =>
            Effect.sync(() => {
              expect(settled.output?.content[1]).toMatchObject({
                type: "text",
                text: expect.stringContaining("Command exited with code 7"),
              })
              expect(settled.output?.structured).toMatchObject({
                exit: 7,
                truncated: false,
              })
              expect(settled.output?.content[0]).toEqual({ type: "text", text: "HEAD full output TAIL" })
            }),
          ),
        )
      },
      (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
    ),
  )

  it.live("surfaces bounded process-capture truncation", () =>
    Effect.acquireUseRelease(
      Effect.promise(() => tmpdir()),
      (tmp) => {
        reset()
        truncated = true
        return withTool(tmp.path, (registry) => settleTool(registry, call({ command: "verbose" }))).pipe(
          Effect.andThen((settled) =>
            Effect.sync(() => {
              expect(settled.output?.structured).toMatchObject({ truncated: true })
              expect(settled.output?.content[1]).toMatchObject({
                type: "text",
                text: expect.stringContaining("Output capture was truncated"),
              })
              expect(settled.output?.structured).not.toHaveProperty("resource")
            }),
          ),
        )
      },
      (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
    ),
  )

  it.live("returns a useful timeout settlement", () =>
    Effect.acquireUseRelease(
      Effect.promise(() => tmpdir()),
      (tmp) => {
        reset()
        timedOut = true
        return withTool(tmp.path, (registry) => settleTool(registry, call({ command: "sleep 60", timeout: 10 }))).pipe(
          Effect.andThen((settled) =>
            Effect.sync(() => {
              expect(settled.output?.content[1]).toMatchObject({
                type: "text",
                text: expect.stringContaining("Command timed out"),
              })
              expect(settled.output?.structured).toMatchObject({
                timeout: true,
                truncated: false,
              })
            }),
          ),
        )
      },
      (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
    ),
  )

  if (process.platform !== "win32") {
    it.live("returns an inline exit when a background command finishes during the wait", () =>
      Effect.acquireUseRelease(
        Effect.promise(() => tmpdir()),
        (tmp) => {
          reset()
          return withTool(
            tmp.path,
            (registry) =>
              settleTool(
                registry,
                call(
                  { command: "printf core-bg", background: true, deadline: 5_000, timeout: 2_000 },
                  `call-bg-inline-${Date.now()}`,
                ),
              ),
            LayerNode.compile(AppProcess.node),
          ).pipe(
            Effect.andThen((settled) =>
              Effect.sync(() => {
                expect(settled.output?.structured).toMatchObject({ exit: 0, truncated: false })
                expect(settled.output?.structured).not.toHaveProperty("state")
                expect(settled.output?.content[0]).toMatchObject({ type: "text", text: expect.stringContaining("core-bg") })
              }),
            ),
          )
        },
        (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
      ),
    )

    it.live(
      "returns a running handle when the background wait ends first",
      () =>
        Effect.acquireUseRelease(
          Effect.promise(() => tmpdir()),
          (tmp) => {
            reset()
            const marker = path.join(tmp.path, "marker")
            const id = `call-bg-handle-${Date.now()}`
            const command = `while true; do printf c >> ${JSON.stringify(marker)}; sleep 0.05; done`
            return withTool(
              tmp.path,
              (registry) =>
                settleTool(registry, call({ command, background: true, timeout: 300, deadline: 15_000 }, id)),
              LayerNode.compile(AppProcess.node),
            ).pipe(
              Effect.andThen((settled) =>
                Effect.gen(function* () {
                  expect(settled.output?.structured).toMatchObject({
                    id,
                    state: "running",
                  })
                  expect(settled.output?.structured).not.toHaveProperty("exit")
                  expect(settled.output?.structured).not.toHaveProperty("timeout")
                  expect(settled.output?.structured).toHaveProperty("deadlineAt")
                  yield* Effect.sleep("200 millis")
                  const grown = (yield* Effect.promise(() => fs.stat(marker))).size
                  expect(grown).toBeGreaterThan(0)
                  const receipt = yield* ShellJobReceipt.get(BashTool.receiptDirectory(), id, Date.now())
                  if (receipt?.pid) {
                    try {
                      process.kill(-receipt.pid, "SIGKILL")
                    } catch {
                      // The supervisor already collected the group.
                    }
                  }
                }),
              ),
            )
          },
          (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
        ),
      15_000,
    )

    it.live("lets the owner read a delivered result and refuses another owner", () =>
      Effect.acquireUseRelease(
        Effect.promise(() => tmpdir()),
        (tmp) => {
          reset()
          const id = `call-bg-read-${Date.now()}`
          const secret = `owner-secret-${id}`
          const read = (directory: string, reader: typeof sessionID) =>
            withTool(
              directory,
              (registry) =>
                settleTool(registry, {
                  sessionID: reader,
                  ...toolIdentity,
                  call: { type: "tool-call" as const, id: `read-${reader}`, name: "shell_job", input: { id } },
                }),
              LayerNode.compile(AppProcess.node),
            )
          return withTool(
            tmp.path,
            (registry) =>
              settleTool(
                registry,
                call({ command: `printf ${secret}`, background: true, deadline: 5_000, timeout: 2_000 }, id),
              ),
            LayerNode.compile(AppProcess.node),
          ).pipe(
            Effect.andThen(() => read(tmp.path, sessionID)),
            Effect.andThen((settled) =>
              Effect.gen(function* () {
                expect(settled.output?.structured).toMatchObject({ id, state: "completed" })
                expect(settled.result).toMatchObject({ type: "text", value: expect.stringContaining(secret) })
                const delivered = path.join(BashTool.receiptDirectory(), `${id}.delivered`)
                const first = yield* Effect.promise(() => fs.readFile(delivered, "utf8"))
                expect(first).toContain(secret)
                expect(first).not.toContain("printf")
                const again = yield* read(tmp.path, sessionID)
                expect(yield* Effect.promise(() => fs.readFile(delivered, "utf8"))).toBe(first)
                expect(again.output?.structured).toMatchObject({ state: "completed" })
                const other = yield* read(tmp.path, SessionV2.ID.make("ses_bash_other_owner"))
                expect(other.result).toEqual({ type: "error", value: ShellJobDelivery.REFUSAL })
                const elsewhere = yield* Effect.promise(() => tmpdir())
                const moved = yield* read(elsewhere.path, sessionID)
                expect(moved.result).toEqual({ type: "error", value: ShellJobDelivery.REFUSAL })
                expect(JSON.stringify(other.result)).not.toContain(secret)
                expect(JSON.stringify(moved.result)).not.toContain(secret)
                yield* Effect.promise(() => elsewhere[Symbol.asyncDispose]())
              }),
            ),
          )
        },
        (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
      ),
    )

    it.live("cancels a running job for the owning session", () =>
      Effect.acquireUseRelease(
        Effect.promise(() => tmpdir()),
        (tmp) => {
          reset()
          const id = `call-bg-cancel-${Date.now()}`
          const marker = path.join(tmp.path, "marker")
          const command = `while true; do printf c >> ${JSON.stringify(marker)}; sleep 0.05; done`
          return withTool(
            tmp.path,
            (registry) =>
              settleTool(registry, call({ command, background: true, timeout: 200, deadline: 20_000 }, id)).pipe(
                Effect.andThen(() =>
                  settleTool(registry, {
                    sessionID,
                    ...toolIdentity,
                    call: { type: "tool-call" as const, id: `cancel-${id}`, name: "shell_job_cancel", input: { id } },
                  }),
                ),
              ),
            LayerNode.compile(AppProcess.node),
          ).pipe(
            Effect.andThen((settled) =>
              Effect.gen(function* () {
                expect(settled.output?.structured).toMatchObject({ id, state: "cancelled", cancelRequested: true })
                const size = (yield* Effect.promise(() => fs.stat(marker))).size
                yield* Effect.sleep("300 millis")
                expect((yield* Effect.promise(() => fs.stat(marker))).size).toBe(size)
              }),
            ),
          )
        },
        (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
      ),
      15_000,
    )

    it.live("disabling the opt-in path kills new calls and still cancels a job already running", () =>
      Effect.acquireUseRelease(
        Effect.promise(() => tmpdir()),
        (tmp) => {
          reset()
          const runningId = `call-bg-keep-${Date.now()}`
          const killedId = `call-bg-off-${Date.now()}`
          const keep = path.join(tmp.path, "keep")
          const killed = path.join(tmp.path, "killed")
          const keepCommand = `while true; do printf c >> ${JSON.stringify(keep)}; sleep 0.05; done`
          const killedCommand = `while true; do printf c >> ${JSON.stringify(killed)}; sleep 0.05; done`
          return withTool(tmp.path, (registry) =>
            Effect.gen(function* () {
              const background = yield* ShellBackground.Service
              yield* settleTool(
                registry,
                call({ command: keepCommand, background: true, timeout: 200, deadline: 20_000 }, runningId),
              )
              yield* background.set(false)
              const settled = yield* settleTool(
                registry,
                call({ command: killedCommand, background: true, timeout: 400, deadline: 20_000 }, killedId),
              )
              expect(settled.output?.structured).toMatchObject({ timeout: true })
              expect(yield* ShellJobReceipt.get(BashTool.receiptDirectory(), killedId, Date.now())).toBeUndefined()
              const killedSize = (yield* Effect.promise(() => fs.stat(killed))).size
              yield* Effect.sleep("250 millis")
              expect((yield* Effect.promise(() => fs.stat(killed))).size).toBe(killedSize)
              const still = yield* settleTool(registry, {
                sessionID,
                ...toolIdentity,
                call: { type: "tool-call" as const, id: `read-${runningId}`, name: "shell_job", input: { id: runningId } },
              })
              expect(still.output?.structured).toMatchObject({ id: runningId, state: "running" })
              const cancelled = yield* settleTool(registry, {
                sessionID,
                ...toolIdentity,
                call: {
                  type: "tool-call" as const,
                  id: `cancel-${runningId}`,
                  name: "shell_job_cancel",
                  input: { id: runningId },
                },
              })
              expect(cancelled.output?.structured).toMatchObject({ id: runningId, state: "cancelled" })
            }),
            LayerNode.compile(AppProcess.node),
          )
        },
        (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
      ),
      15_000,
    )

    it.live(
      "timeout of a shell that spawned a child stops the marker",
      () =>
        Effect.acquireUseRelease(
          Effect.promise(() => tmpdir()),
          (tmp) => {
            reset()
            const marker = path.join(tmp.path, "marker")
            const childPid = path.join(tmp.path, "child.pid")
            const command = "(while true; do printf c >> marker; sleep 0.05; done) & printf '%s' \"$!\" > child.pid; while true; do printf p >> marker; sleep 0.05; done"
            return withTool(
              tmp.path,
              (registry) => settleTool(registry, call({ command, timeout: 800 }, "call-group")),
              LayerNode.compile(AppProcess.node),
            ).pipe(
              Effect.andThen((settled) =>
                Effect.gen(function* () {
                  expect(settled.output?.structured).toMatchObject({ timeout: true })
                  const pid = Number(yield* Effect.promise(() => fs.readFile(childPid, "utf8")))
                  const grown = yield* Effect.promise(() => fs.stat(marker).then((stat) => stat.size))
                  expect(grown).toBeGreaterThan(0)
                  expect((yield* Effect.promise(() => fs.readFile(marker, "utf8"))).includes("c")).toBe(true)
                  yield* Effect.sleep("400 millis")
                  expect(yield* Effect.promise(() => fs.stat(marker).then((stat) => stat.size))).toBe(grown)
                  expect(pidAlive(pid)).toBe(false)
                }),
              ),
            )
          },
          (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
        ),
      15_000,
    )

    it.live("streams a large shell output into managed storage and keeps only a bounded preview", () =>
      Effect.acquireUseRelease(
        Effect.promise(() => tmpdir()),
        (tmp) => {
          reset()
          return withTool(
            tmp.path,
            (registry) => settleTool(registry, call({ command: "head -c 524288 /dev/zero | tr '\\0' 'a'" })),
            LayerNode.compile(AppProcess.node),
          ).pipe(
            Effect.andThen((settled) =>
              Effect.sync(() => {
                const preview = settled.output?.content[0]
                if (preview?.type !== "text") throw new Error("expected a text preview")
                expect(Buffer.byteLength(preview.text)).toBeLessThanOrEqual(ToolOutputStore.MAX_BYTES)
                expect(preview.text).toContain("full output saved to")
                expect(settled.output?.structured).toMatchObject({ exit: 0, bytes: 524_288 })
                expect(settled.outputPaths).toHaveLength(1)
              }),
            ),
          )
        },
        (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
      ),
    )
  }
})

test("keeps locked deferred parity TODOs visible", async () => {
  const source = await fs.readFile(new URL("../src/tool/bash.ts", import.meta.url), "utf8")
  for (const todo of [
    "Port tree-sitter bash / PowerShell parser-based approval reduction.",
    "Port BashArity reusable command-prefix approvals.",
    "Replace token-based command-argument external-directory advisories with parser-based detection.",
    "Restore PowerShell and cmd-specific invocation/path handling on Windows.",
    "Add plugin shell.env environment augmentation once V2 plugin hooks exist.",
    "Add durable/live progress metadata streaming for long-running commands once V2 tool invocation progress context is wired.",
    "Persist background job status and define restart recovery before exposing remote observation.",
    "Revisit process-group cleanup and platform coverage with shell-specific tests if current AppProcess semantics do not fully cover it.",
    "Revisit binary output handling if stdout/stderr decoding is text-only.",
  ]) {
    expect(source).toContain(`TODO: ${todo}`)
  }
})
