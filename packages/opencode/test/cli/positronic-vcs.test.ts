import { expect } from "bun:test"
import { Effect } from "effect"
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { startExecutor } from "@positronic/mcp-docker/executor"
import { cliIt } from "../lib/cli-process"

cliIt.live(
  "VCS CLI routes typed requests to the authenticated bridge and rejects caller-supplied transport options",
  (fixture) =>
    Effect.gen(function* () {
      const socket = join(fixture.home, "executor.sock")
      const token = crypto.randomUUID()
      const tokenFile = join(fixture.home, "token")
      yield* Effect.promise(() => writeFile(tokenFile, token, { mode: 0o600 }))
      const home = join(fixture.home, "agent-home")
      yield* Effect.promise(() => mkdir(home))
      yield* Effect.acquireRelease(
        Effect.promise(() =>
          startExecutor({
            socket,
            token,
            commands: [],
            paths: { home, projects: fixture.home, source: { home: "env", projects: "env" } },
            vcs: {
              stateDirectory: join(fixture.home, "private"),
              maxReceipts: 4,
              repositories: [
                {
                  project: "demo",
                  repository: "demo",
                  hostRoot: join(fixture.home, "repo"),
                  remote: join(fixture.home, "remote.git"),
                  refs: ["refs/heads/main"],
                  objectFormat: "sha1",
                  authentication: { type: "local" },
                  checks: { type: "hook", hook: ".githooks/pre-push", bun: process.execPath, dependencies: [] },
                  timeoutMs: 1000,
                  maxBytes: 1000,
                  maxFiles: 100,
                  maxCommits: 10,
                },
              ],
            },
          }),
        ),
        (executor) => Effect.promise(() => executor.close()),
      )
      const env = { POSITRONIC_MCP_EXECUTOR_SOCKET: socket, POSITRONIC_MCP_EXECUTOR_TOKEN_FILE: tokenFile }
      const capabilities = yield* fixture.opencode.spawn(["mcp", "vcs", "capabilities"], { env })
      fixture.opencode.expectExit(capabilities, 0)
      expect(JSON.parse(capabilities.stdout)).toMatchObject({
        repositories: [{ project: "demo", repository: "demo", refs: ["refs/heads/main"] }],
      })
      expect(capabilities.stdout).not.toContain(fixture.home)
      for (const args of [
        ["publish", "--force"],
        ["publish", "--remote", "git@github.com:evil/evil.git"],
        ["publish", "--project", "demo", "--repository", "demo", "--branch", "main"],
        [
          "publish",
          "--project",
          "demo",
          "--repository",
          "demo",
          "--branch",
          "main",
          "--expected-remote",
          "HEAD",
          "--commit",
          "HEAD",
          "--session",
          "ses_demo",
          "--request-id",
          "one",
        ],
      ]) {
        const result = yield* fixture.opencode.spawn(["mcp", "vcs", ...args], { env })
        expect(result.exitCode).not.toBe(0)
      }
      const missing = yield* fixture.opencode.spawn(["mcp", "vcs", "status", "--job", "a".repeat(64)], { env })
      expect(missing.exitCode).not.toBe(0)
      expect(missing.stderr).toContain("job-not-found")
    }).pipe(Effect.scoped),
  30_000,
)
