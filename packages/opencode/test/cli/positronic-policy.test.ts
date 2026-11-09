import { expect } from "bun:test"
import { Effect } from "effect"
import { generateKeyPairSync } from "node:crypto"
import { createServer } from "node:net"
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { startExecutor } from "@positronic/mcp-docker/executor"
import { MaintenanceJobs } from "@positronic/mcp-docker/maintenance"
import { RuntimePolicyAuthorization } from "@positronic/mcp-docker/runtime-policy-authorization"
import { cliIt } from "../lib/cli-process"

cliIt.live(
  "policy CLI shares signed payload, CAS and receipt with native backend and cannot expand scope",
  (fixture) =>
    Effect.gen(function* () {
      const home = join(fixture.home, "agent-home")
      yield* Effect.promise(() => mkdir(home))
      const file = join(fixture.home, "maintenance.json")
      const policy: MaintenanceJobs.Policy = {
        stateDirectory: join(fixture.home, "jobs"),
        recipes: [
          {
            project: "notes",
            id: "canonical",
            hostRoot: join(fixture.home, "source"),
            agentRoot: "/projects/notes",
            dockerfile: "Dockerfile",
            platform: "linux/amd64",
            network: "none",
            timeoutMs: 1000,
            maxFiles: 100,
            maxBytes: 10000,
            rejectSeverities: [],
            buildArgs: {},
          },
        ],
      }
      yield* Effect.promise(() => writeFile(file, JSON.stringify(policy), { mode: 0o600 }))
      const keys = generateKeyPairSync("ed25519")
      const socket = join(fixture.home, "executor.sock")
      const token = crypto.randomUUID()
      const tokenFile = join(fixture.home, "token")
      yield* Effect.promise(() => writeFile(tokenFile, token, { mode: 0o600 }))
      yield* Effect.acquireRelease(
        Effect.promise(() =>
          startExecutor({
            socket,
            token,
            commands: [],
            paths: { home, projects: fixture.home, source: { home: "env", projects: "env" } },
            maintenance: policy,
            maintenanceRefresh: () => MaintenanceJobs.loadPolicy(file, home),
            policyAdministration: {
              directory: join(fixture.home, "admin"),
              publicKey: keys.publicKey,
              maintenanceFile: file,
            },
          }),
        ),
        (executor) => Effect.promise(() => executor.close()),
      )
      const env = { POSITRONIC_MCP_EXECUTOR_SOCKET: socket, POSITRONIC_MCP_EXECUTOR_TOKEN_FILE: tokenFile }
      const selection = {
        version: 1 as const,
        family: "maintenance" as const,
        scope: "project" as const,
        project: "notes",
        target: "canonical",
      }
      const requestId = RuntimePolicyAuthorization.hash("cli-update")
      const ticket = join(fixture.home, "ticket.json")
      const get = RuntimePolicyAuthorization.issue(keys.privateKey, "get", selection, {
        selection,
        sessionID: "ses_cli",
        requestId,
      })
      yield* Effect.promise(() => writeFile(ticket, JSON.stringify(get), { mode: 0o600 }))
      const before = yield* fixture.opencode.spawn(["mcp", "policy", "get", "--authorization", ticket], { env })
      fixture.opencode.expectExit(before, 0)
      const revision = JSON.parse(before.stdout).persistedRevision
      const update = RuntimePolicyAuthorization.issue(
        keys.privateKey,
        "update",
        {
          ...selection,
          expectedRevision: revision,
          set: { network: "default" },
          reset: [],
        },
        { selection, sessionID: "ses_cli", requestId },
      )
      yield* Effect.promise(() => writeFile(ticket, JSON.stringify(update), { mode: 0o600 }))
      const changed = yield* fixture.opencode.spawn(
        ["mcp", "policy", "update", "--authorization", ticket, "--project", "notes"],
        { env },
      )
      fixture.opencode.expectExit(changed, 0)
      expect(JSON.parse(changed.stdout)).toMatchObject({ requestId, state: "applied" })
      const repeated = yield* fixture.opencode.spawn(["mcp", "policy", "update", "--authorization", ticket], { env })
      fixture.opencode.expectExit(repeated, 0)
      expect(JSON.parse(repeated.stdout)).toEqual(JSON.parse(changed.stdout))
      const expanded = yield* fixture.opencode.spawn(
        ["mcp", "policy", "update", "--authorization", ticket, "--scope", "defaults"],
        { env },
      )
      expect(expanded.exitCode).not.toBe(0)
      const status = RuntimePolicyAuthorization.issue(
        keys.privateKey,
        "status",
        { ...selection, requestId },
        { selection, sessionID: "ses_cli", requestId },
      )
      yield* Effect.promise(() => writeFile(ticket, JSON.stringify(status), { mode: 0o600 }))
      const recovered = yield* fixture.opencode.spawn(["mcp", "policy", "status", "--authorization", ticket], { env })
      fixture.opencode.expectExit(recovered, 0)
      expect(JSON.parse(recovered.stdout)).toEqual(JSON.parse(changed.stdout))
      const forged = yield* fixture.opencode.spawn(["mcp", "policy", "update", "--session", "ses_cli"], { env })
      expect(forged.exitCode).not.toBe(0)
    }),
  60_000,
)

cliIt.live("VCS CLI preserves classified hook diagnosis and drops unknown private output", (fixture) =>
  Effect.gen(function* () {
    const socket = join(fixture.home, "diagnostic.sock")
    const token = join(fixture.home, "diagnostic-token")
    yield* Effect.promise(() => writeFile(token, crypto.randomUUID(), { mode: 0o600 }))
    const server = createServer((client) =>
      client.once("data", () =>
        client.end(
          JSON.stringify({
            ok: false,
            code: "checks-failed",
            diagnostic: {
              reason: "hook-missing",
              stage: "checks",
              expectedPath: ".githooks/pre-push",
              privateOutput: "SYNTHETIC_PRIVATE_TOKEN",
            },
          }) + "\n",
        ),
      ),
    )
    yield* Effect.acquireRelease(
      Effect.promise(() => new Promise<void>((resolve) => server.listen(socket, resolve))),
      () => Effect.promise(() => new Promise<void>((resolve) => server.close(() => resolve()))),
    )
    const result = yield* fixture.opencode.spawn(
      [
        "mcp",
        "vcs",
        "publish",
        "--dry-run",
        "--project",
        "notes",
        "--repository",
        "notes",
        "--branch",
        "main",
        "--expected-remote",
        "a".repeat(40),
        "--commit",
        "b".repeat(40),
        "--session",
        "ses_fixture",
        "--request-id",
        "fixture",
      ],
      { env: { POSITRONIC_MCP_EXECUTOR_SOCKET: socket, POSITRONIC_MCP_EXECUTOR_TOKEN_FILE: token } },
    )
    expect(result.exitCode).not.toBe(0)
    expect(result.stderr).toContain("hook-missing")
    expect(result.stderr).toContain(".githooks/pre-push")
    expect(result.stderr).not.toContain("SYNTHETIC_PRIVATE_TOKEN")
  }),
)
