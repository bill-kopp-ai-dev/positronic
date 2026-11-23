// Dedicated binary stream client; no Docker executable or Engine socket in OCI.
import { connect } from "node:net"
import { readFile } from "node:fs/promises"

const socket = connect(process.env.POSITRONIC_MCP_EXECUTOR_SOCKET!)
const token = (await readFile(process.env.POSITRONIC_MCP_EXECUTOR_TOKEN_FILE!, "utf8")).trim()
socket.on("error", () => { process.exitCode = 1 })
socket.on("connect", () => socket.write(JSON.stringify({
  version: 1, token, operation: "attach", args: [process.argv[2], ...(process.argv[3] ? [process.argv[3]] : [])],
}) + "\n"))
let pending = Buffer.alloc(0)
const header = (chunk: Buffer) => {
  pending = Buffer.concat([pending, chunk])
  if (pending.length > 4096) return socket.destroy(new Error("Invalid executor header"))
  const end = pending.indexOf(10)
  if (end < 0) return
  socket.off("data", header)
  if (pending.subarray(0, end).toString() !== '{"ok":true}') return socket.destroy(new Error("Executor refused attach"))
  if (end + 1 < pending.length) process.stdout.write(pending.subarray(end + 1))
  socket.pipe(process.stdout)
  process.stdin.pipe(socket)
}
socket.on("data", header)
socket.on("close", () => process.exit(process.exitCode ? 1 : 0))
