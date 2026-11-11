import { expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { UpdateBarrier } from "../src/update-barrier"

test("barrier blocks new work and drains only after existing leases close", async () => {
  const directory = await mkdtemp(join(tmpdir(), "positronic-barrier-"))
  try {
    const barrier = new UpdateBarrier.Barrier(directory)
    const lease = await barrier.admit()
    await barrier.install("request")
    await new UpdateBarrier.Barrier(directory).install("request")
    await expect(barrier.install("other")).rejects.toBeInstanceOf(UpdateBarrier.Conflict)
    await expect(barrier.admit()).rejects.toBeInstanceOf(UpdateBarrier.Closed)
    expect(await barrier.drained("request")).toBe(false)
    await expect(barrier.release("other")).rejects.toBeInstanceOf(UpdateBarrier.Conflict)
    await lease.close()
    expect(await new UpdateBarrier.Barrier(directory).drained("request")).toBe(true)
    await barrier.release("request")
    await barrier.release("request")
    const next = await barrier.admit()
    await next.close()
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test("process death releases its lease while the durable barrier remains closed", async () => {
  const directory = await mkdtemp(join(tmpdir(), "positronic-barrier-process-"))
  try {
    const script = `import { UpdateBarrier } from ${JSON.stringify(join(import.meta.dir, "../src/update-barrier.ts"))};
      await new UpdateBarrier.Barrier(process.argv[1]).admit();
      console.log('ready'); setInterval(() => {}, 1000);`
    const child = Bun.spawn([process.execPath, "-e", script, directory], { stdout: "pipe", stderr: "pipe" })
    const reader = child.stdout.getReader()
    expect(new TextDecoder().decode((await reader.read()).value)).toContain("ready")
    const barrier = new UpdateBarrier.Barrier(directory)
    await barrier.install("request")
    expect(await barrier.drained("request")).toBe(false)
    child.kill()
    await child.exited
    expect(await barrier.drained("request")).toBe(true)
    await expect(barrier.admit()).rejects.toBeInstanceOf(UpdateBarrier.Closed)
    await barrier.release("request")
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test("concurrent admission is either rejected or visible to drain", async () => {
  const directory = await mkdtemp(join(tmpdir(), "positronic-barrier-race-"))
  try {
    const barrier = new UpdateBarrier.Barrier(directory)
    const [admission] = await Promise.allSettled([barrier.admit(), barrier.install("request")])
    if (admission.status === "fulfilled") {
      expect(await barrier.drained("request")).toBe(false)
      await admission.value.close()
    } else expect(admission.reason).toBeInstanceOf(UpdateBarrier.Closed)
    expect(await barrier.drained("request")).toBe(true)
    await barrier.release("request")
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test("admit and barrier install serialize across independent processes", async () => {
  const directory = await mkdtemp(join(tmpdir(), "positronic-barrier-cross-process-race-"))
  const script = `import { UpdateBarrier } from ${JSON.stringify(join(import.meta.dir, "../src/update-barrier.ts"))};
    try {
      const lease = await new UpdateBarrier.Barrier(process.argv[1]).admit();
      console.log('admitted'); await Bun.stdin.stream().getReader().read(); await lease.close();
    } catch (error) {
      if (!(error instanceof UpdateBarrier.Closed)) throw error;
      console.log('rejected');
    }`
  const child = Bun.spawn([process.execPath, "-e", script, directory], { stdin: "pipe", stdout: "pipe", stderr: "pipe" })
  try {
    const output = child.stdout.getReader()
    const installing = new UpdateBarrier.Barrier(directory).install("request")
    const admitted = new TextDecoder().decode((await output.read()).value).includes("admitted")
    await installing
    const barrier = new UpdateBarrier.Barrier(directory)
    if (admitted) {
      expect(await barrier.drained("request")).toBe(false)
      child.stdin.write("release\n")
      child.stdin.end()
    }
    expect(await child.exited).toBe(0)
    expect(await barrier.drained("request")).toBe(true)
    await expect(barrier.admit()).rejects.toBeInstanceOf(UpdateBarrier.Closed)
    await barrier.release("request")
  } finally {
    child.stdin.end()
    if (child.exitCode === null) child.kill()
    await child.exited
    await rm(directory, { recursive: true, force: true })
  }
})
