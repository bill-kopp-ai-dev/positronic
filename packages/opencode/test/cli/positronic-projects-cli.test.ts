import { describe, expect } from "bun:test"
import { Effect } from "effect"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { cliIt } from "../lib/cli-process"

describe("projects CLI bootstrap without serve", () => {
  cliIt.live(
    "clones a local remote and accepts Phase B updates through the CLI",
    (fixture) =>
      Effect.gen(function* () {
        const remote = join(fixture.home, "upstream")
        yield* Effect.promise(() => mkdir(remote))
        yield* Effect.promise(() => writeFile(join(remote, "README.md"), "# Seed\n"))
        const seed = Bun.spawnSync(["git", "-c", "init.defaultBranch=main", "init"], { cwd: remote })
        expect(seed.exitCode).toBe(0)
        const commit = Bun.spawnSync(
          ["git", "-c", "user.name=Test", "-c", "user.email=test@local", "add", "README.md"],
          { cwd: remote },
        )
        expect(commit.exitCode).toBe(0)
        expect(
          Bun.spawnSync(["git", "-c", "user.name=Test", "-c", "user.email=test@local", "commit", "-m", "seed"], {
            cwd: remote,
          }).exitCode,
        ).toBe(0)

        const env = { POSITRONIC_PROJECTS: fixture.home }
        const cloned = yield* fixture.opencode.spawn(
          [
            "projects",
            "clone",
            `file://${remote}`,
            "--name",
            "cloned-cli",
            "--skip-git",
            "--skip-analyze",
            "--format",
            "json",
          ],
          { env },
        )
        fixture.opencode.expectExit(cloned, 0, "projects clone")
      const result = JSON.parse(cloned.stdout.trim()) as { summary: { name: string; projectRoot: string } }
      expect(result.summary.name).toBe("cloned-cli")
      const analysis = yield* fixture.opencode.spawn(
        ["projects", "clone-analyze", result.summary.name, "--format", "json"],
        { env },
      )
      fixture.opencode.expectExit(analysis, 0, "projects clone-analyze")
      expect(JSON.parse(analysis.stdout.trim()).hasReadme).toBe(true)
      const brief = join(fixture.home, "clone-brief.md")
        yield* Effect.promise(() => writeFile(brief, "# Cloned project\n", { mode: 0o600 }))
        const updated = yield* fixture.opencode.spawn(
          ["projects", "update-instructions", result.summary.name, "--file", brief],
          { env },
        )
        fixture.opencode.expectExit(updated, 0, "projects update-instructions after clone")
        expect(
          yield* Effect.promise(() => readFile(join(result.summary.projectRoot, ".positronic", "PROJECT.md"), "utf8")),
        ).toBe("# Cloned project\n")
      }),
    30000,
  )

  cliIt.live(
    "creates and updates a capsule, rejects invalid policy, and initializes Git idempotently",
    (fixture) =>
      Effect.gen(function* () {
        const env = { POSITRONIC_PROJECTS: fixture.home }
        const spawn = (args: string[]) => fixture.opencode.spawn(["projects", ...args], { env })
        const created = yield* spawn(["create", "bootstrap-cli", "--skip-git", "--format", "json"])
        fixture.opencode.expectExit(created, 0, "projects create")
        const summary = JSON.parse(created.stdout.trim()) as { name: string; projectRoot: string; git: boolean }
        expect(summary.name).toBe("bootstrap-cli")
        expect(summary.git).toBe(false)

        const brief = join(fixture.home, "brief.md")
        yield* Effect.promise(() => writeFile(brief, "# Confirmed project\n", { mode: 0o600 }))
        const instructions = yield* spawn(["update-instructions", summary.name, "--file", brief])
        fixture.opencode.expectExit(instructions, 0, "projects update-instructions")
        expect(
          yield* Effect.promise(() => readFile(join(summary.projectRoot, ".positronic", "PROJECT.md"), "utf8")),
        ).toBe("# Confirmed project\n")

        const policyFile = join(fixture.home, "policy.json")
        yield* Effect.promise(() =>
          writeFile(policyFile, JSON.stringify({ trust: "minimal", sensitivePaths: ["../secret"] }), { mode: 0o600 }),
        )
        const invalid = yield* spawn(["update-policy", summary.name, "--file", policyFile])
        expect(invalid.exitCode).not.toBe(0)
        const policyPath = join(summary.projectRoot, ".positronic", "policy.json")
        expect(JSON.parse(yield* Effect.promise(() => readFile(policyPath, "utf8"))).trust).toBe("full")

        yield* Effect.promise(() => writeFile(policyFile, JSON.stringify({ trust: "minimal" }), { mode: 0o600 }))
        const policy = yield* spawn(["update-policy", summary.name, "--file", policyFile])
        fixture.opencode.expectExit(policy, 0, "projects update-policy")
        expect(JSON.parse(yield* Effect.promise(() => readFile(policyPath, "utf8"))).trust).toBe("minimal")

        const git = yield* spawn(["git-init", summary.name])
        fixture.opencode.expectExit(git, 0, "projects git-init")
        expect(JSON.parse(git.stdout.trim()).initialized).toBe(true)
        const again = yield* spawn(["git-init", summary.name])
        fixture.opencode.expectExit(again, 0, "projects git-init again")
        expect(JSON.parse(again.stdout.trim()).reason).toBe("already-initialized")

        const info = yield* spawn(["info", summary.name, "--format", "json"])
        fixture.opencode.expectExit(info, 0, "projects info")
        expect(JSON.parse(info.stdout.trim())).toMatchObject({ name: summary.name, trust: "minimal", git: true })
      }),
    30000,
  )
})
