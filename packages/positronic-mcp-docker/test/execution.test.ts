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
