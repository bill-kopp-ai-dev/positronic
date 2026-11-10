import { expect, test } from "bun:test"
import { connect } from "node:net"
import { mkdtemp, rm } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { startExecutor } from "../src/executor"

test("executor authenticates and rejects arbitrary Docker operations and forged acquisitions", async () => {
  const directory = await mkdtemp(join(tmpdir(), "positronic-executor-"))
  const socket = join(directory, "executor.sock")
  const token = crypto.randomUUID()
  const executor = await startExecutor({
    socket,
    token,
    commands: [],
    paths: { home: directory, projects: directory, source: { home: "env", projects: "env" } },
  })
  const call = (operation: string, args: unknown[] = [], credential: string = token) =>
    new Promise<unknown>((resolve, reject) => {
      const client = connect(socket)
      const chunks: Buffer[] = []
      client.on("error", reject)
      client.on("connect", () =>
        client.write(JSON.stringify({ version: 1, token: credential, operation, args }) + "\n"),
      )
      client.on("data", (chunk) => chunks.push(chunk))
      client.on("end", () => resolve(JSON.parse(Buffer.concat(chunks).toString())))
    })
  try {
    expect(await call("recover", [], "wrong")).toEqual({ ok: false })
    expect(await call("recover")).toEqual({ ok: true, value: [] })
    expect(await call("capabilities")).toEqual({
      ok: true,
      value: { version: 1, maintenance: null, vcs: null, policy: null },
    })
    expect(await call("vcs-publish", [{ version: 1 }])).toEqual({ ok: false, code: "vcs-unavailable" })
    expect(await call("deployment-submit", [{}])).toEqual({ ok: false, code: "deployment-unavailable" })
    expect(await call("run", ["docker", "run", "--privileged", "anything"])).toEqual({ ok: false })
    expect(await call("image", ["alpine:latest"])).toEqual({ ok: false })
    expect(await call("acquire", [["docker", "run", "--privileged", "anything"], directory])).toEqual({ ok: false })
    expect(await call("attach", [crypto.randomUUID()])).toEqual({ ok: false })
    expect(await call("close", [crypto.randomUUID()])).toEqual({ ok: true })
    await expect(
      startExecutor({
        socket,
        token,
        commands: [],
        paths: { home: directory, projects: directory, source: { home: "env", projects: "env" } },
      }),
    ).rejects.toThrow("already exists")
  } finally {
    await executor.close()
    await rm(directory, { recursive: true, force: true })
  }
}, 15_000)

test("executor reclaims the unchanged socket inode after its listener is killed", async () => {
  const directory = await mkdtemp(join(tmpdir(), "positronic-executor-dead-"))
  const socket = join(directory, "executor.sock")
  const child = Bun.spawn(
    [
      process.execPath,
      "-e",
      'import {createServer} from "node:net";createServer().listen(process.argv[1],()=>console.log("ready"))',
      socket,
    ],
    { stdout: "pipe", stderr: "pipe" },
  )
  const reader = child.stdout.getReader()
  await reader.read()
  reader.releaseLock()
  child.kill("SIGKILL")
  await child.exited
  const executor = await startExecutor({
    socket,
    token: crypto.randomUUID(),
    commands: [],
    paths: { home: directory, projects: directory, source: { home: "env", projects: "env" } },
  })
  await executor.close()
  await rm(directory, { recursive: true, force: true })
}, 15_000)

test("authenticated VCS replies outlive the header admission timeout", async () => {
  const directory = await mkdtemp(join(tmpdir(), "positronic-executor-vcs-"))
  const socket = join(directory, "executor.sock")
  const token = crypto.randomUUID()
  const policy = { stateDirectory: join(directory, "private"), maxReceipts: 4, repositories: [] }
  const gate = Promise.withResolvers<typeof policy>()
  const entered = Promise.withResolvers<void>()
  const executor = await startExecutor({
    socket,
    token,
    commands: [],
    paths: { home: join(directory, "home"), projects: directory, source: { home: "env", projects: "env" } },
    vcs: policy,
    vcsRefresh: () => {
      entered.resolve()
      return gate.promise
    },
  })
  const reply = new Promise<unknown>((resolve, reject) => {
    const client = connect(socket)
    const chunks: Buffer[] = []
    client.on("error", reject)
    client.on("connect", () =>
      client.write(JSON.stringify({ version: 1, token, operation: "vcs-capabilities", args: [] }) + "\n"),
    )
    client.on("data", (chunk) => chunks.push(chunk))
    client.on("end", () => resolve(JSON.parse(Buffer.concat(chunks).toString())))
  })
  await entered.promise
  // Exercise the real socket inactivity deadline, without replacing timers or services.
  await Bun.sleep(10_500)
  gate.resolve(policy)
  await expect(reply).resolves.toMatchObject({ ok: true, value: { version: 1, repositories: [] } })
  await executor.close()
  await rm(directory, { recursive: true, force: true })
}, 20_000)
