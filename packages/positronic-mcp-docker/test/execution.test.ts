import { expect, test } from "bun:test"
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Executions, homeIdentity, isManagedCommand } from "../src/execution"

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

test("Linux identity preserves live and ambiguous owners and detects reused PID identity", async () => {
  const home = await mkdtemp(join(tmpdir(), "positronic-i15-identity-"))
  const run = crypto.randomUUID()
  const location = join(home, "mcp/executions", run)
  const text = await readFile(`/proc/${process.pid}/stat`, "utf8")
  const record = {
    version: 1, run, home: homeIdentity(home),
    machine: (await readFile("/etc/machine-id", "utf8")).trim(),
    boot: (await readFile("/proc/sys/kernel/random/boot_id", "utf8")).trim(),
    pid: process.pid, start: text.slice(text.lastIndexOf(")") + 2).split(" ")[19],
    docker: ["--host", `unix://${join(home, "missing-engine.sock")}`], engine: "offline-fixture", state: "acquired",
    container: "a".repeat(64),
  }
  await mkdir(location, { recursive: true })
  try {
    await writeFile(join(location, "owner.json"), JSON.stringify(record))
    expect(await new Executions(home).recover()).toEqual([{ run, status: "live" }])
    await writeFile(join(location, "owner.json"), JSON.stringify({ ...record, machine: "another-machine" }))
    expect(await new Executions(home).recover()).toEqual([{ run, status: "ambiguous" }])
    await writeFile(join(location, "owner.json"), JSON.stringify({ ...record, start: "unknown" }))
    expect(await new Executions(home).recover()).toEqual([{ run, status: "ambiguous" }])
    // Same PID, different start time is a different process. Its unavailable
    // Engine must produce pending recovery, rather than classify it as live.
    await writeFile(join(location, "owner.json"), JSON.stringify({ ...record, start: "0" }))
    await expect(new Executions(home).recover()).rejects.toThrow("cleanup-pending")
    expect(JSON.parse(await readFile(join(location, "owner.json"), "utf8")).state).toBe("cleanup-pending")
  } finally { await rm(home, { recursive: true, force: true }) }
})
