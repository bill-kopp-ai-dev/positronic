import { expect, test } from "bun:test"
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { containerName, Executions, homeIdentity, isManagedCommand, leaseIdentityMatches, leaseOwnerState } from "../src/execution"
import { fileLock } from "../src/file-lock"

test("only the stable managed command for this HOME acquires ownership", () => {
  const command = [
    "docker",
    "run",
    "--label",
    "io.positronic.managed=mcp",
    "--label",
    `io.positronic.home=${homeIdentity("/fixture/home")}`,
    "sha256:fixture",
  ]
  expect(isManagedCommand("/fixture/home", command)).toBe(true)
  expect(isManagedCommand("/another/home", command)).toBe(false)
  expect(isManagedCommand("/fixture/home", ["docker", "run", "sha256:fixture"])).toBe(false)
  expect(homeIdentity("/fixture/home")).toBe(homeIdentity("/fixture/home"))
  expect(command.join(" ")).not.toContain("/fixture/home")
})

test("container names include a validated server ID and a unique run suffix", () => {
  const command = ["--label", "io.positronic.server-name=deep_research"]
  expect(containerName("43e036fb-a091-4c17-a8b0-df2e2fce6b10", command)).toBe("positronic-mcp-deep-research-43e036fba091")
  expect(containerName("26b073bd-4e12-44c6-89d6-a704630f12f2", command)).toBe("positronic-mcp-deep-research-26b073bd4e12")
  expect(containerName("eec8e6b0-a091-4c17-a8b0-df2e2fce6b10", ["io.positronic.server-name=notes"])).toBe(
    "positronic-mcp-notes-eec8e6b0a091",
  )
})

test("OCI lease recovery tolerates device remapping but still requires the inode", () => {
  const record = { instance: { kind: "oci" as const }, lease: { device: "53", inode: "17161825" } }
  expect(leaseIdentityMatches(record, { device: "55", inode: "17161825" })).toBe(true)
  expect(leaseIdentityMatches(record, { device: "55", inode: "17161826" })).toBe(false)
  expect(leaseIdentityMatches({ ...record, instance: { kind: "host" as const } }, { device: "55", inode: "17161825" })).toBe(false)
})

test("OCI lease ownership distinguishes this live owner, dead lease, and ambiguity", () => {
  const record = {
    nonce: "owner-nonce",
    pid: 41,
    boot: "boot-a",
    instance: { kind: "oci" as const },
    lease: { device: "53", inode: "17161825" },
  }
  expect(leaseOwnerState(record, { busy: true, device: "53", inode: "17161825" }, {
    nonce: "owner-nonce", pid: 41, boot: "boot-a",
  })).toBe("live")
  expect(leaseOwnerState(record, { busy: true, device: "53", inode: "17161825" }, {
    nonce: "another-owner", pid: 42, boot: "boot-a",
  })).toBe("ambiguous")
  expect(leaseOwnerState(record, { busy: false, device: "55", inode: "17161825" }, {
    nonce: "new-process", pid: 99, boot: "boot-a",
  })).toBe("dead")
  expect(leaseOwnerState(record, { busy: false, device: "55", inode: "different-inode" }, {
    nonce: "new-process", pid: 99, boot: "",
  })).toBe("ambiguous")
})

test("container names fall back to the full run UUID when the server label is missing or invalid", () => {
  const run = "43e036fb-a091-4c17-a8b0-df2e2fce6b10"
  expect(containerName(run, [])).toBe(`positronic-mcp-${run}`)
  expect(containerName(run, ["io.positronic.server-name=../notes"])).toBe(`positronic-mcp-${run}`)
  expect(containerName(run, ["io.positronic.server-name=Notes"])).toBe(`positronic-mcp-${run}`)
})

test("recovery preserves malformed and foreign owner records without calling Docker", async () => {
  const home = await mkdtemp(join(tmpdir(), "positronic-i15-records-"))
  const run = crypto.randomUUID()
  const location = join(home, "mcp/executions", run)
  await mkdir(location, { recursive: true })
  await writeFile(join(location, "owner.json"), "broken-json")
  try {
    expect(await new Executions(home).recover()).toEqual([{ run, status: "ambiguous" }])
    expect(await readFile(join(location, "owner.json"), "utf8")).toBe("broken-json")
    await expect(new Executions(home).acquire(["docker", "run", "unmanaged"])).rejects.toThrow("Not a managed")
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})

test("legacy PID identity without a namespace remains ambiguous, including reused PID", async () => {
  const home = await mkdtemp(join(tmpdir(), "positronic-i15-identity-"))
  const run = crypto.randomUUID()
  const location = join(home, "mcp/executions", run)
  const text = await readFile(`/proc/${process.pid}/stat`, "utf8")
  const record = {
    version: 1, run, home: homeIdentity(home),
    machine: (await readFile("/etc/machine-id", "utf8").catch(() => "legacy-host-fixture")).trim(),
    boot: (await readFile("/proc/sys/kernel/random/boot_id", "utf8")).trim(),
    pid: process.pid, start: text.slice(text.lastIndexOf(")") + 2).split(" ")[19],
    docker: ["--host", `unix://${join(home, "missing-engine.sock")}`], engine: "offline-fixture", state: "acquired",
    container: "a".repeat(64),
  }
  await mkdir(location, { recursive: true })
  try {
    await writeFile(join(location, "owner.json"), JSON.stringify(record))
    expect(await new Executions(home).recover()).toEqual([{ run, status: "ambiguous" }])
    await writeFile(join(location, "owner.json"), JSON.stringify({ ...record, machine: "another-machine" }))
    expect(await new Executions(home).recover()).toEqual([{ run, status: "ambiguous" }])
    await writeFile(join(location, "owner.json"), JSON.stringify({ ...record, start: "unknown" }))
    expect(await new Executions(home).recover()).toEqual([{ run, status: "ambiguous" }])
    // V1 does not establish which namespace this PID belongs to. A different
    // start time in the current namespace does not prove the old owner died.
    await writeFile(join(location, "owner.json"), JSON.stringify({ ...record, start: "0" }))
    expect(await new Executions(home).recover()).toEqual([{ run, status: "ambiguous" }])
    expect(JSON.parse(await readFile(join(location, "owner.json"), "utf8")).state).toBe("acquired")
  } finally { await rm(home, { recursive: true, force: true }) }
})

test("direct recovery uses only the Engine recorded by the execution lease", async () => {
  const home = await mkdtemp(join(tmpdir(), "positronic-d3-direct-recovery-"))
  const run = crypto.randomUUID()
  const location = join(home, "mcp/executions", run)
  const bin = join(home, "bin")
  const log = join(home, "docker-args.log")
  const endpoint = "unix:///fixture/deployment.sock"
  const container = "a".repeat(64)
  await mkdir(location, { recursive: true })
  await mkdir(bin, { recursive: true })
  await writeFile(join(bin, "docker"), `#!/bin/sh\nprintf '%s\\n' "$*" >> "$POSITRONIC_D3_DOCKER_LOG"\nif [ "$1" = "--host" ]; then shift 2; fi\ncase "$1" in\n  info) if [ "$POSITRONIC_MCP_DOCKER_BACKEND" = direct ]; then echo configured-engine; else echo global-engine; fi ;;\n  ps) if [ "$POSITRONIC_D3_DOCKER_MODE" = alien ]; then echo ${"f".repeat(64)}; fi ;;\n  inspect) echo foreign-home foreign-run foreign-owner foreign-instance ;;\n  stop|rm) exit 3 ;;\n  *) exit 2 ;;\nesac\n`)
  await Bun.$`chmod 700 ${join(bin, "docker")}`
  const lease = await fileLock(join(location, "lease.flock"), 0)
  await lease.close()
  const owner = {
    version: 2,
    lease: { device: lease.device, inode: lease.inode },
    run,
    home: homeIdentity(home),
    context: homeIdentity(home),
    server: "managed",
    machine: "host-machine",
    boot: "previous-boot",
    pid: 987654,
    start: "stale-host-pid",
    namespace: "pid:[fixture-host-namespace]",
    nonce: crypto.randomUUID(),
    instance: { kind: "oci", container },
    docker: ["--host", endpoint],
    engine: "configured-engine",
    state: "acquired",
    container,
  }
  await writeFile(join(location, "owner.json"), JSON.stringify(owner))
  try {
    const recover = (mode: "empty" | "alien") => Bun.spawn([process.execPath, "-e", `import { Executions } from ${JSON.stringify(new URL("../src/execution.ts", import.meta.url).pathname)}; const result = await new Executions(process.env.POSITRONIC_D3_HOME).recover().then((value) => ({ value }), (cause) => ({ error: String(cause) })); console.log(JSON.stringify(result));`], {
      env: {
        ...process.env,
        PATH: `${bin}:${process.env.PATH}`,
        POSITRONIC_D3_HOME: home,
        POSITRONIC_D3_DOCKER_LOG: log,
        POSITRONIC_MCP_DOCKER_BACKEND: "direct",
        DOCKER_HOST: endpoint,
        DOCKER_CONTEXT: undefined,
        POSITRONIC_MCP_EXECUTOR_SOCKET: "/fixture/maintenance-bridge.sock",
        POSITRONIC_D3_DOCKER_MODE: mode,
      },
      stdout: "pipe",
      stderr: "inherit",
    })
    const child = recover("empty")
    expect(await new Response(child.stdout).json()).toEqual({ value: [{ run, status: "recovered" }] })
    expect(await child.exited).toBe(0)
    const calls = (await readFile(log, "utf8")).trim().split("\n")
    expect(calls.length).toBeGreaterThan(1)
    expect(calls.every((call) => call.startsWith(`--host ${endpoint} `))).toBe(true)
    expect(await Bun.file(join(location, "owner.json")).exists()).toBe(false)

    const foreignRun = crypto.randomUUID()
    const foreignLocation = join(home, "mcp/executions", foreignRun)
    await mkdir(foreignLocation, { recursive: true })
    const foreignLease = await fileLock(join(foreignLocation, "lease.flock"), 0)
    await foreignLease.close()
    await writeFile(join(foreignLocation, "owner.json"), JSON.stringify({
      ...owner,
      run: foreignRun,
      lease: { device: foreignLease.device, inode: foreignLease.inode },
      container: "b".repeat(64),
      boot: "previous-boot",
    }))
    const foreign = recover("alien")
    const foreignOutput = await new Response(foreign.stdout).json() as { readonly error?: string }
    expect(foreignOutput.error).toContain("MCP cleanup-pending")
    expect(await foreign.exited).toBe(0)
    expect(JSON.parse(await readFile(join(foreignLocation, "owner.json"), "utf8")).state).toBe("cleanup-pending")
    const allCalls = (await readFile(log, "utf8")).trim().split("\n")
    expect(allCalls.some((call) => /(?:^|\s)(stop|rm)(?:\s|$)/.test(call))).toBe(false)
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})

test("a global server shares one execution across directories and drops it with the last holder", async () => {
  const home = await mkdtemp(join(tmpdir(), "positronic-i47-global-"))
  const bin = join(home, "bin")
  const log = join(home, "docker.log")
  const state = join(home, "docker-state.json")
  await mkdir(bin, { recursive: true })
  await writeFile(join(bin, "docker"), fakeDocker)
  await Bun.$`chmod 700 ${join(bin, "docker")}`
  const child = Bun.spawn([process.execPath, "-e", globalShareScript], {
    env: dockerEnv(bin, home, log, state),
    stdout: "pipe",
    stderr: "pipe",
  })
  try {
    const output = await new Response(child.stdout).text()
    const error = await new Response(child.stderr).text()
    expect(await child.exited, error || output).toBe(0)
    const result = JSON.parse(output) as {
      run: string
      container: string
      joined: boolean
      contexts: number
      kept: boolean
      holders: number
      removed: boolean
      containers: number
      checks: string[]
    }
    expect(result.joined).toBe(true)
    expect(result.contexts).toBe(2)
    expect(result.kept).toBe(true)
    expect(result.holders).toBe(1)
    expect(result.removed).toBe(true)
    expect(result.containers).toBe(0)
    expect(result.checks).toEqual(["info", "ps", "inspect", "stop", "rm"])
    expect(await Bun.file(join(home, "mcp/executions", result.run, "owner.json")).exists()).toBe(false)
  } finally {
    await rm(home, { recursive: true, force: true })
  }
}, 20_000)

test("local servers keep one execution per directory and its config", async () => {
  const home = await mkdtemp(join(tmpdir(), "positronic-i47-local-"))
  const bin = join(home, "bin")
  const log = join(home, "docker.log")
  const state = join(home, "docker-state.json")
  await mkdir(bin, { recursive: true })
  await writeFile(join(bin, "docker"), fakeDocker)
  await Bun.$`chmod 700 ${join(bin, "docker")}`
  const child = Bun.spawn([process.execPath, "-e", localSeparateScript], {
    env: dockerEnv(bin, home, log, state),
    stdout: "pipe",
    stderr: "pipe",
  })
  try {
    const output = await new Response(child.stdout).text()
    const error = await new Response(child.stderr).text()
    expect(await child.exited, error || output).toBe(0)
    const result = JSON.parse(output) as {
      runs: string[]
      containers: string[]
      contexts: string[]
      configs: string[]
    }
    expect(new Set(result.runs).size).toBe(2)
    expect(new Set(result.containers).size).toBe(2)
    expect(result.contexts).toEqual([homeIdentity("/fixture/project-a"), homeIdentity("/fixture/project-b")])
    expect(result.configs).toEqual(["config-project-a", "config-project-b"])
  } finally {
    child.kill()
    await child.exited
    await rm(home, { recursive: true, force: true })
  }
}, 20_000)

function dockerEnv(bin: string, home: string, log: string, state: string) {
  return {
    ...process.env,
    PATH: `${bin}:${process.env.PATH}`,
    POSITRONIC_STAGE4_HOME: home,
    POSITRONIC_STAGE4_LOG: log,
    POSITRONIC_STAGE4_STATE: state,
    POSITRONIC_MCP_DOCKER_BACKEND: "direct",
    DOCKER_HOST: "unix:///fixture/stage4-engine.sock",
    DOCKER_CONTEXT: "",
    POSITRONIC_MCP_EXECUTOR_SOCKET: "",
  }
}

const fakeDocker = `#!/usr/bin/env bun
import { appendFileSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs"
const statePath = process.env.POSITRONIC_STAGE4_STATE
const logPath = process.env.POSITRONIC_STAGE4_LOG
const args = process.argv.slice(2)
if (args[0] === "--host") args.splice(0, 2)
appendFileSync(logPath, args.join(" ") + "\\n")
const command = args[0]
const rest = args.slice(1)
const withState = (update) => {
  const lock = statePath + ".lock"
  for (;;) {
    try { mkdirSync(lock); break } catch { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5) }
  }
  try {
    let data = { containers: [] }
    try { data = JSON.parse(readFileSync(statePath, "utf8")) } catch {}
    const result = update(data)
    const temporary = statePath + ".tmp"
    writeFileSync(temporary, JSON.stringify(data))
    renameSync(temporary, statePath)
    return result
  } finally { rmSync(lock, { recursive: true, force: true }) }
}
if (command === "info") {
  process.stdout.write("fixture-engine\\n")
  process.exit(0)
}
if (command === "create") {
  const labels = {}
  let cidfile = ""
  for (let index = 0; index < rest.length; index++) {
    if (rest[index] === "--label") {
      const [key, ...value] = rest[++index].split("=")
      labels[key] = value.join("=")
    } else if (rest[index] === "--cidfile") cidfile = rest[++index]
    else if (rest[index] === "--name") index++
  }
  const id = crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "")
  withState((data) => {
    data.containers.push({ id, labels, running: false, path: "/mcp", args: ["serve"] })
  })
  if (cidfile) writeFileSync(cidfile, id)
  process.stdout.write(id + "\\n")
  process.exit(0)
}
if (command === "inspect") {
  const format = rest[rest.indexOf("--format") + 1] ?? ""
  const id = rest.at(-1)
  const container = withState((data) => data.containers.find((item) => item.id === id))
  if (!container) process.exit(1)
  if (format.includes(".Path")) {
    process.stdout.write(JSON.stringify(container.path) + "\\n" + JSON.stringify(container.args))
    process.exit(0)
  }
  const keys = [...format.matchAll(/"([^"]+)"/g)].map((match) => match[1])
  process.stdout.write(keys.map((key) => container.labels[key] ?? "").join(" ") + "\\n")
  process.exit(0)
}
if (command === "ps") {
  const filters = []
  for (let index = 0; index < rest.length; index++) if (rest[index] === "--filter") filters.push(rest[++index])
  const all = rest.includes("--all")
  const ids = withState((data) => data.containers.filter((container) => {
    if (!all && !container.running) return false
    return filters.every((filter) => {
      if (filter.startsWith("id=")) return container.id === filter.slice(3)
      if (!filter.startsWith("label=")) return false
      const body = filter.slice("label=".length)
      const split = body.indexOf("=")
      return container.labels[body.slice(0, split)] === body.slice(split + 1)
    })
  }).map((container) => container.id))
  process.stdout.write(ids.length ? ids.join("\\n") + "\\n" : "")
  process.exit(0)
}
if (command === "start") {
  const id = rest.at(-1)
  withState((data) => {
    const container = data.containers.find((item) => item.id === id)
    if (container) container.running = true
  })
  const stop = () => {
    withState((data) => {
      const container = data.containers.find((item) => item.id === id)
      if (container) container.running = false
    })
    process.exit(0)
  }
  process.on("SIGTERM", stop)
  process.stdin.resume()
  process.stdin.on("end", stop)
  await new Promise(() => {})
}
if (command === "stop" || command === "rm") {
  const id = rest.at(-1)
  withState((data) => {
    if (command === "rm") data.containers = data.containers.filter((container) => container.id !== id)
    else {
      const container = data.containers.find((item) => item.id === id)
      if (container) container.running = false
    }
  })
  process.exit(0)
}
process.exit(0)
`

const globalShareScript = `
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { Executions, homeIdentity } from ${JSON.stringify(new URL("../src/execution.ts", import.meta.url).pathname)}
const home = process.env.POSITRONIC_STAGE4_HOME
const image = "sha256:${"ab".repeat(32)}"
const command = [
  "docker", "run",
  "--label", "io.positronic.managed=mcp",
  "--label", "io.positronic.home=" + homeIdentity(home),
  "--label", "io.positronic.server=global-server",
  "--label", "io.positronic.server-name=weather",
  image,
]
const executions = new Executions(home)
const first = await executions.acquire(command, "/fixture/home-client", { share: true })
const second = await executions.acquire(command, "/fixture/project-client", { share: true })
if (first.run !== second.run || first.container !== second.container || !second.joined) throw new Error("global acquire did not join")
if (second.contexts.length !== 2) throw new Error("contexts missing")
if (!first.command.includes("exec") || !second.command.includes("exec")) throw new Error("holders did not exec")
await first.close()
const record = JSON.parse(await readFile(join(home, "mcp/executions", first.run, "owner.json"), "utf8"))
const kept = record.state === "acquired" && record.container === first.container && record.holders.length === 1
await second.close()
const removed = !(await Bun.file(join(home, "mcp/executions", first.run, "owner.json")).exists())
const state = JSON.parse(await readFile(process.env.POSITRONIC_STAGE4_STATE, "utf8"))
const calls = (await readFile(process.env.POSITRONIC_STAGE4_LOG, "utf8")).trim().split("\\n")
const checks = []
for (const call of calls) {
  const name = call.split(" ")[0]
  if ((name === "info" || name === "ps" || name === "inspect" || name === "stop" || name === "rm") && checks.at(-1) !== name) checks.push(name)
}
const removal = checks.slice(checks.lastIndexOf("info"))
console.log(JSON.stringify({
  run: first.run,
  container: first.container,
  joined: second.joined,
  contexts: second.contexts.length,
  kept,
  holders: record.holders.length,
  removed,
  containers: state.containers.length,
  checks: removal.slice(0, 5),
}))
`

const localSeparateScript = `
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { Executions, homeIdentity } from ${JSON.stringify(new URL("../src/execution.ts", import.meta.url).pathname)}
const home = process.env.POSITRONIC_STAGE4_HOME
const image = "sha256:${"cd".repeat(32)}"
const command = (directory, config) => [
  "docker", "run",
  "--label", "io.positronic.managed=mcp",
  "--label", "io.positronic.home=" + homeIdentity(home),
  "--label", "io.positronic.server=local-server",
  "--label", "io.positronic.server-name=notes",
  "--label", "io.positronic.config=" + config,
  image,
]
const executions = new Executions(home)
const first = await executions.acquire(command("/fixture/project-a", "config-project-a"), "/fixture/project-a")
const second = await executions.acquire(command("/fixture/project-b", "config-project-b"), "/fixture/project-b")
const records = await Promise.all([first, second].map(async (opened) => JSON.parse(await readFile(join(home, "mcp/executions", opened.run, "owner.json"), "utf8"))))
const calls = (await readFile(process.env.POSITRONIC_STAGE4_LOG, "utf8")).trim().split("\\n").filter((call) => call.startsWith("create "))
console.log(JSON.stringify({
  runs: [first.run, second.run],
  containers: [first.container, second.container],
  contexts: records.map((record) => record.context),
  configs: ["config-project-a", "config-project-b"].map((config) => calls.some((call) => call.includes("io.positronic.config=" + config)) ? config : "missing"),
}))
await first.close()
await second.close()
`
