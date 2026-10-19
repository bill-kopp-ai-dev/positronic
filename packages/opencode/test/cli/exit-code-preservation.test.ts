import { describe, expect } from "bun:test"
import { Effect } from "effect"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { cliIt, withCliFixture } from "../lib/cli-process"

describe("CLI global FormatError catch exit codes", () => {
  cliIt.live("preserves exit 4 for an unacknowledged global skill mutation", (fixture) =>
    Effect.gen(function* () {
      const root = join(fixture.home, ".positronic")
      yield* Effect.promise(() => mkdir(join(root, "global-skills"), { recursive: true }))
      yield* Effect.promise(() => mkdir(join(root, "skills"), { recursive: true }))
      const tmp = yield* Effect.promise(() => mkdtemp(join(tmpdir(), "positronic-exit-code-4-")))
      yield* Effect.addFinalizer(() => Effect.promise(() => rm(tmp, { recursive: true, force: true })))
      const file = join(tmp, "SKILL.md")
      yield* Effect.promise(() =>
        writeFile(file, "---\nname: exit-code-check\ndescription: exit code check\n---\n\n# Check\n", "utf8"),
      )

      const result = yield* withCliFixture((child) =>
        child.opencode.spawn([
          "skill", "create", "exit-code-check", "--scope", "global", "--file", file,
          "--description", "exit code check",
        ]),
      )
      fixture.opencode.expectExit(result, 4, "global skill mutation without acknowledgement")
    }),
  )

  cliIt.live("preserves exit 2 for explicit command validation", (fixture) =>
    Effect.gen(function* () {
      const result = yield* fixture.opencode.spawn(["skill", "create", "exit-code-check", "--scope", "local"])
      fixture.opencode.expectExit(result, 2, "local skill create without project path")
    }),
  )

  cliIt.live("uses fallback exit 1 for a formatted CliError without a code", (fixture) =>
    Effect.gen(function* () {
      const result = yield* fixture.opencode.spawn(["token", "revoke", "tok_missing_exit_code"])
      fixture.opencode.expectExit(result, 1, "revoke missing token")
      expect(result.stderr + result.stdout).toContain("token not found or already revoked")
    }),
  )
})
