import { expect, test } from "bun:test"
import { createServer } from "node:net"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { RuntimeClient } from "../src/runtime-client"

test("runtime discovery isolates domains, strips private fields, caches announcements and refreshes", async () => {
  const directory = await mkdtemp(join(tmpdir(), "runtime-discovery-"))
  const socket = join(directory, "socket"),
    token = join(directory, "token")
  await writeFile(token, "secret-token", { mode: 0o600 })
  const original = {
    socket: process.env.POSITRONIC_MCP_EXECUTOR_SOCKET,
    token: process.env.POSITRONIC_MCP_EXECUTOR_TOKEN_FILE,
  }
  const calls: string[] = []
  let mode = "vcs"
  const server = createServer((client) =>
    client.once("data", (chunk) => {
      const { operation } = JSON.parse(chunk.toString())
      calls.push(operation)
      if (mode === "hang") return
      const vcs = {
        version: mode === "old" ? 2 : 1,
        operations: ["status", "publish"],
        repositories: [
          {
            project: "fixture",
            repository: "fixture",
            refs: ["refs/heads/main"],
            authentication: { keyFile: "PRIVATE-KEY" },
          },
        ],
        privateToken: "PRIVATE-TOKEN",
      }
      client.end(
        JSON.stringify(
          operation === "vcs-capabilities"
            ? mode === "images"
              ? { ok: false, code: "vcs-unavailable" }
              : { ok: true, value: vcs }
            : {
                ok: true,
                value: {
                  version: 1,
                  maintenance:
                    mode === "images"
                      ? {
                          version: 1,
                          operations: ["submit"],
                          recipes: [
                            {
                              project: "fixture",
                              recipe: "canonical",
                              serverId: "fixture",
                              agentRoot: "/projects/fixture",
                              scanGate: "report-only",
                              hostRoot: "PRIVATE-HOST-ROOT",
                            },
                          ],
                        }
                      : null,
                  vcs,
                },
              },
        ),
      )
    }),
  )
  await new Promise<void>((resolve) => server.listen(socket, resolve))
  const client = RuntimeClient.discovery()
  try {
    delete process.env.POSITRONIC_MCP_EXECUTOR_SOCKET
    expect((await client("/project")).vcs.state).toBe("unconfigured")
    process.env.POSITRONIC_MCP_EXECUTOR_SOCKET = socket
    process.env.POSITRONIC_MCP_EXECUTOR_TOKEN_FILE = token
    const first = await client("/project")
    expect(first.vcs.state).toBe("available")
    expect(first.images).toMatchObject({ state: "unavailable", code: "maintenance-unavailable" })
    expect(first.policy).toMatchObject({ state: "unavailable", code: "policy-unavailable" })
    expect(JSON.stringify(first)).not.toContain("PRIVATE")
    await Promise.all([client("/project"), client("/project")])
    expect(calls.length).toBe(3)
    mode = "images"
    const refreshed = await client("/project", true)
    expect(refreshed.vcs).toMatchObject({ state: "unavailable", code: "vcs-unavailable" })
    expect(refreshed.images.state).toBe("available")
    expect(JSON.stringify(refreshed)).not.toContain("PRIVATE")
    await client("/other-project")
    expect(calls.length).toBe(9)
    mode = "old"
    expect((await client("/project", true)).vcs.state).toBe("incompatible")
    mode = "hang"
    const started = Date.now()
    expect((await client("/project", true)).vcs.state).toBe("unavailable")
    expect(Date.now() - started).toBeLessThan(1800)
    expect(RuntimeClient.errorCode(new Error("key=PRIVATE /host/authentication"))).toBe("executor-unavailable")
  } finally {
    if (original.socket === undefined) delete process.env.POSITRONIC_MCP_EXECUTOR_SOCKET
    else process.env.POSITRONIC_MCP_EXECUTOR_SOCKET = original.socket
    if (original.token === undefined) delete process.env.POSITRONIC_MCP_EXECUTOR_TOKEN_FILE
    else process.env.POSITRONIC_MCP_EXECUTOR_TOKEN_FILE = original.token
    await new Promise<void>((resolve) => server.close(() => resolve()))
    await rm(directory, { recursive: true, force: true })
  }
}, 10_000)
