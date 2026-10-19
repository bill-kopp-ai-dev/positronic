// Global Memory (ADR 0022) supersedes the old project-local smoke contract.
// Run the real fixture suites from the application workspace with this Bun.
import { resolve } from "node:path"

// Match positronic-dev.sh and the OCI entrypoint's private creation mask.
process.umask(0o077)

const directory = resolve(import.meta.dir, "../../../packages/opencode")
const backend = Bun.argv.includes("--sqlite") ? "sqlite" : "graphify"
const suites = [
  "test/memory-clean-initialization.test.ts",
  "test/memory-global-storage.test.ts",
  "test/memory-global-operations.test.ts",
  "test/memory-recall.test.ts",
  "test/dream-runtime.test.ts",
  "test/server/httpapi-positronic-memory.test.ts",
]

for (const suite of suites) {
  const process = Bun.spawn([
    Bun.argv[0]!, "test", "--timeout", "30000", suite,
    ...(suite.includes("clean-initialization") ? ["--test-name-pattern", `^${backend}:`] : []),
  ], {
    cwd: directory,
    env: { ...Bun.env, OPENCODE_DISABLE_MODELS_FETCH: "true" },
    stdout: "inherit",
    stderr: "inherit",
  })
  const status = await process.exited
  if (status !== 0) throw new Error(`Global Memory smoke failed: ${suite} (${status})`)
}
console.log(JSON.stringify({ backend, result: "PASS", contract: "global-memory-ADR-0022", suites }))
