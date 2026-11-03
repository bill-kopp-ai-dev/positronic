import { mkdtemp, open } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

// Files own process-global services and env fixtures. Isolate them so one file cannot
// retain another file's services, tokens, timers, or HOME configuration.
const shard = /^(\d+)\/(\d+)$/.exec(process.env.POSITRONIC_TEST_SHARD ?? "0/1")
if (!shard || Number(shard[2]) < 1 || Number(shard[1]) >= Number(shard[2])) throw new Error("Invalid test shard; expected zero-based index/count")
const files = Array.from(new Bun.Glob("test/**/*.test.{ts,tsx}").scanSync({ cwd: process.cwd() })).sort().filter((_, index) => index % Number(shard[2]) === Number(shard[1]))
if (!files.length) throw new Error("Run the test suite from packages/opencode")
const logs = await mkdtemp(join(tmpdir(), "positronic-tests-"))
const failures: string[] = []
for (const offset of Array.from({ length: Math.ceil(files.length / 4) }, (_, i) => i * 4)) {
  await Promise.all(files.slice(offset, offset + 4).map(async (file) => {
    const logPath = join(logs, file.replaceAll("/", "_"))
    const log = Bun.file(logPath)
    const output = await open(logPath, "w")
    // Concurrent CLI tests each boot a complete server. Keep the four file
    // workers as the only concurrency budget, including subprocess fixtures.
    const child = Bun.spawn([process.execPath, "test", file, "--timeout", "30000", "--max-concurrency", "1", "--only-failures"], {
      stdout: output.fd,
      stderr: output.fd,
      // Journal integration has two sequential tests with 120s each, plus cleanup.
      timeout: 300_000,
    })
    const status = await child.exited
    await output.close()
    if (status === 0) return
    failures.push(file)
    console.error(`${file}: exit ${status}, signal ${child.signalCode ?? "none"}\n${await log.text()}`)
  }))
  console.log(`${Math.min(offset + 4, files.length)}/${files.length} files checked; ${failures.length} failed`)
}
console.log(`Test logs: ${logs}`)
if (failures.length) {
  console.error(`Failed files: ${failures.join(", ")}`)
  process.exitCode = 1
}
