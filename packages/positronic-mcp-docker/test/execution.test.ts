import { expect, test } from "bun:test"
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { containerName, Executions, homeIdentity, isManagedCommand, leaseIdentityMatches } from "../src/execution"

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
