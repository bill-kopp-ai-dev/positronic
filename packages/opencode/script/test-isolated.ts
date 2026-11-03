import { mkdtemp, open } from "node:fs/promises"
import { availableParallelism, tmpdir } from "node:os"
import { join } from "node:path"

// Files own process-global services and env fixtures. Isolate them so one file cannot
// retain another file's services, tokens, timers, or HOME configuration.
const shard = /^(\d+)\/(\d+)$/.exec(process.env.POSITRONIC_TEST_SHARD ?? "0/1")
if (!shard || Number(shard[2]) < 1 || Number(shard[1]) >= Number(shard[2])) throw new Error("Invalid test shard; expected zero-based index/count")
const files = Array.from(new Bun.Glob("test/**/*.test.{ts,tsx}").scanSync({ cwd: process.cwd() })).sort().filter((_, index) => index % Number(shard[2]) === Number(shard[1]))
if (!files.length) throw new Error("Run the test suite from packages/opencode")
const logs = await mkdtemp(join(tmpdir(), "positronic-tests-"))
const failures: string[] = []
const concurrency = Math.min(4, availableParallelism())
const batches = files.reduce<string[][]>((batches, file) => {
  const last = batches.at(-1)
  // CLI files boot full application processes. Keep their startup and shutdown
  // assertions independent of competing file workers on small hosted runners.
  if (!last || last.length === concurrency || file.startsWith("test/cli/") || last[0]!.startsWith("test/cli/")) {
    batches.push([file])
    return batches
  }
  last.push(file)
  return batches
}, [])
let checked = 0
for (const batch of batches) {
  await Promise.all(batch.map(async (file) => {
    const logPath = join(logs, file.replaceAll("/", "_"))
    const log = Bun.file(logPath)
    const output = await open(logPath, "w")
    // Each file also serializes its own tests, including subprocess fixtures.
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
  checked += batch.length
  console.log(`${checked}/${files.length} files checked; ${failures.length} failed`)
}
console.log(`Test logs: ${logs}`)
if (failures.length) {
  console.error(`Failed files: ${failures.join(", ")}`)
  process.exitCode = 1
}
