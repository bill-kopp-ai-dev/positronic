import { createInterface } from "node:readline"
import { Executions, homeIdentity } from "../../../packages/positronic-mcp-docker/src/execution"
import { fileLock } from "../../../packages/positronic-mcp-docker/src/file-lock"

const action = process.argv[2]!
const home = process.argv[3]!
if (action === "lock") {
  const lock = await fileLock(home, 0)
  console.log("locked")
  for await (const line of createInterface({ input: process.stdin })) if (line === "close") break
  await lock.close()
  process.exit(0)
}
const executions = new Executions(home)
if (action === "recover") {
  console.log(JSON.stringify(await executions.recover()))
  process.exit(0)
}
const execution = await executions.acquire([
  "docker", "run", "--rm", "--interactive", "--network", "none", "--pull=never",
  "--label", "io.positronic.managed=mcp", "--label", `io.positronic.home=${homeIdentity(home)}`,
  "--label", "io.positronic.server-name=fixture", "--label", `io.positronic.server=${homeIdentity("fixture")}`,
  "--env", "POSITRONIC_FIXTURE_MODE=ignore-eof", process.argv[4]!,
])
const child = Bun.spawn(execution.command, { stdin: "pipe", stdout: "pipe", stderr: "ignore" })
console.log(JSON.stringify({ run: execution.run, container: execution.container }))
for await (const line of createInterface({ input: process.stdin })) {
  if (line === "observe") console.log(await execution.observe())
  if (line === "close") break
}
await execution.close()
child.stdin.end()
await child.exited

process.exit(0)
