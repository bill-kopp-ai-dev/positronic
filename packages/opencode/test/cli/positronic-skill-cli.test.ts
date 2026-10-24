/**
 * End-to-end CLI tests for the `skill` and `skill-workshop` subcommands.
 *
 * Uses the shared subprocess harness (`withCliFixture`) which boots the
 * real CLI binary against an isolated temp directory. The harness sets
 * `OPENCODE_TEST_HOME`, `OPENCODE_CONFIG_CONTENT`, and the XDG_* dirs,
 * so each test is hermetic.
 */
import { describe, expect } from "bun:test"
import { randomUUID } from "node:crypto"
import { Effect } from "effect"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { cliIt, withCliFixture } from "../lib/cli-process"

const skillBody = (name: string, description: string) =>
  `---\nname: ${name}\ndescription: ${description}\n---\n\n# ${name}\n`

// Default Positronic home lives at $HOME/.positronic when POSITRONIC_HOME
// is unset. See positronic-projects/src/paths.ts:resolvePositronicPaths.
const positronicHome = (home: string) => join(home, ".positronic")

// Pre-create the empty global skill roots so list() never trips the
// scanGlobalSkills ENOENT path while bootstrapping.
const ensureGlobalSkillRoots = (home: string) =>
  Effect.gen(function* () {
    const posHome = positronicHome(home)
    yield* Effect.promise(() => mkdir(posHome, { recursive: true }))
    yield* Effect.promise(() => mkdir(join(posHome, "global-skills"), { recursive: true }))
    yield* Effect.promise(() => mkdir(join(posHome, "skills"), { recursive: true }))
  })

// Write a SKILL.md under <positronic-home>/global-skills/<name>.
const seedGlobalSkill = (home: string, name: string, description: string) =>
  Effect.gen(function* () {
    const skillDir = join(positronicHome(home), "global-skills", name)
    yield* Effect.promise(() => mkdir(skillDir, { recursive: true }))
    yield* Effect.promise(() => writeFile(join(skillDir, "SKILL.md"), skillBody(name, description), "utf8"))
    return skillDir
  })

// Stage a SKILL.md on disk for `--file <path>` use.
const skillFileInTmp = (tmp: string, name: string, description: string) =>
  Effect.promise(() =>
    writeFile(join(tmp, "SKILL.md"), skillBody(name, description), "utf8").then(() => join(tmp, "SKILL.md")),
  )

interface CliResult {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
  readonly durationMs: number
}

describe("skill CLI", () => {
  cliIt.live("skill list — empty table when no global skills are installed", (fixture) =>
    Effect.gen(function* () {
      yield* ensureGlobalSkillRoots(fixture.home)
      const result = yield* fixture.opencode.spawn(["skill", "list", "--scope", "global"])
      fixture.opencode.expectExit(result, 0, "skill list --scope global")
      expect(result.stdout).toContain("No installed skills.")
    }),
  )

  cliIt.live("skill list --format json — returns an empty array", (fixture) =>
    Effect.gen(function* () {
      yield* ensureGlobalSkillRoots(fixture.home)
      const result = yield* fixture.opencode.spawn(["skill", "list", "--scope", "global", "--format", "json"])
      fixture.opencode.expectExit(result, 0, "skill list --format json")
      const parsed = JSON.parse(result.stdout.trim()) as Array<unknown>
      expect(parsed).toEqual([])
    }),
  )

  cliIt.live("skill show — emits a JSON SkillFile for an installed global skill", (fixture) =>
    Effect.gen(function* () {
      yield* seedGlobalSkill(fixture.home, "release-notes", "weekly release notes")
      const body = skillBody("release-notes", "weekly release notes")

      const result = yield* fixture.opencode.spawn(["skill", "show", "release-notes", "--scope", "global"])
      fixture.opencode.expectExit(result, 0, "skill show release-notes --scope global")
      const parsed = JSON.parse(result.stdout.trim()) as { name: string; scope: string; content: string }
      expect(parsed.name).toBe("release-notes")
      expect(parsed.scope).toBe("global")
      expect(parsed.content).toBe(body)
    }),
  )

  cliIt.live("skill create — local scope without --project-path exits 2", (fixture) =>
    Effect.gen(function* () {
      yield* ensureGlobalSkillRoots(fixture.home)
      const result = yield* fixture.opencode.spawn(["skill", "create", "missing-path", "--scope", "local"])
      fixture.opencode.expectExit(result, 2, "skill create (local, no project-path)")
    }),
  )

  cliIt.live("skill create — local scope stages a project proposal", (fixture) =>
    Effect.gen(function* () {
      yield* ensureGlobalSkillRoots(fixture.home)
      const tmp = yield* Effect.promise(() => mkdtemp(join(tmpdir(), "positronic-skill-cli-local-")))
      yield* Effect.addFinalizer(() => Effect.promise(() => rm(tmp, { recursive: true, force: true })))
      const projectPath = join(tmp, "project")
      yield* Effect.promise(() => mkdir(projectPath, { recursive: true }))
      const filePath = yield* skillFileInTmp(tmp, "mcp-docker-operations", "Percival Docker MCP operations")

      const result = yield* fixture.opencode.spawn([
        "skill",
        "create",
        "mcp-docker-operations",
        "--scope",
        "local",
        "--project-path",
        projectPath,
        "--file",
        filePath,
        "--description",
        "Percival Docker MCP operations",
      ])
      fixture.opencode.expectExit(result, 0, "skill create (local, project-path)")
      expect(result.stdout).toContain('"scope": "project"')

      const list = yield* fixture.opencode.spawn(["skill-workshop", "list"])
      expect(list.stdout).toContain("staged")
      expect(list.stdout).toContain("mcp-docker-operations")
    }),
  )

  cliIt.live(
    "skill create — global scope without --i-understand-this-is-global exits 4",
    (fixture) =>
      Effect.gen(function* () {
        yield* ensureGlobalSkillRoots(fixture.home)
        const tmp = yield* Effect.promise(() => mkdtemp(join(tmpdir(), "positronic-skill-cli-create-")))
        yield* Effect.addFinalizer(() => Effect.promise(() => rm(tmp, { recursive: true, force: true })))
        const filePath = yield* skillFileInTmp(tmp, "release-notes", "weekly release notes")

        const subResult = (yield* withCliFixture((sfx) =>
          Effect.gen(function* () {
            const result = yield* sfx.opencode.spawn([
              "skill",
              "create",
              "release-notes",
              "--scope",
              "global",
              "--file",
              filePath,
              "--description",
              "weekly release notes",
            ])
            return result
          }),
        )) as CliResult

        fixture.opencode.expectExit(subResult, 4, "skill create (global, no flag)")
      }),
  )

  cliIt.live(
    "skill create — global scope with --i-understand-this-is-global stages a proposal",
    (fixture) =>
      Effect.gen(function* () {
        yield* ensureGlobalSkillRoots(fixture.home)
        const tmp = yield* Effect.promise(() => mkdtemp(join(tmpdir(), "positronic-skill-cli-create-ok-")))
        yield* Effect.addFinalizer(() => Effect.promise(() => rm(tmp, { recursive: true, force: true })))
        const filePath = yield* skillFileInTmp(tmp, "release-notes", "weekly release notes")

        const result = yield* fixture.opencode.spawn([
          "skill",
          "create",
          "release-notes",
          "--scope",
          "global",
          "--file",
          filePath,
          "--description",
          "weekly release notes",
          "--i-understand-this-is-global",
        ])
        fixture.opencode.expectExit(result, 0, "skill create (global, with flag)")

        const list = yield* fixture.opencode.spawn(["skill-workshop", "list"])
        expect(list.stdout).toContain("staged")
        expect(list.stdout).toContain("release-notes")
      }),
  )

  cliIt.live(
    "skill edit — global scope without --i-understand-this-is-global exits 4",
    (fixture) =>
      Effect.gen(function* () {
        yield* seedGlobalSkill(fixture.home, "release-notes", "weekly release notes")
        const tmp = yield* Effect.promise(() => mkdtemp(join(tmpdir(), "positronic-skill-cli-edit-")))
        yield* Effect.addFinalizer(() => Effect.promise(() => rm(tmp, { recursive: true, force: true })))
        const filePath = yield* skillFileInTmp(tmp, "release-notes", "weekly release notes (draft)")

        const result = yield* withCliFixture((sfx) =>
          sfx.opencode.spawn([
            "skill",
            "edit",
            "release-notes",
            "--scope",
            "global",
            "--file",
            filePath,
            "--expected-mtime",
            "0",
          ]),
        )
        fixture.opencode.expectExit(result, 4, "skill edit (global, no flag)")
      }),
  )

  cliIt.live(
    "skill edit — global scope with --i-understand-this-is-global stages an update proposal",
    (fixture) =>
      Effect.gen(function* () {
        const skillDir = join(positronicHome(fixture.home), "global-skills", "release-notes")
        yield* Effect.promise(() => mkdir(skillDir, { recursive: true }))
        const originalPath = join(skillDir, "SKILL.md")
        const original = skillBody("release-notes", "weekly release notes")
        yield* Effect.promise(() => writeFile(originalPath, original, "utf8"))

        const tmp = yield* Effect.promise(() => mkdtemp(join(tmpdir(), "positronic-skill-cli-edit-flag-")))
        yield* Effect.addFinalizer(() => Effect.promise(() => rm(tmp, { recursive: true, force: true })))
        const filePath = yield* skillFileInTmp(tmp, "release-notes", "weekly release notes (draft)")

        const result = yield* fixture.opencode.spawn([
          "skill",
          "edit",
          "release-notes",
          "--scope",
          "global",
          "--file",
          filePath,
          "--expected-mtime",
          "0",
          "--i-understand-this-is-global",
        ])
        fixture.opencode.expectExit(result, 0, "skill edit (global, with flag)")
        const onDisk = yield* Effect.promise(() => readFile(originalPath, "utf8"))
        expect(onDisk).toBe(original)
        const list = yield* fixture.opencode.spawn(["skill-workshop", "list"])
        fixture.opencode.expectExit(list, 0, "skill-workshop list after global edit")
        expect(list.stdout).toContain("release-notes")
      }),
  )

  cliIt.live(
    "skill delete — global scope without --i-understand-this-is-global exits 4",
    (fixture) =>
      Effect.gen(function* () {
        yield* seedGlobalSkill(fixture.home, "release-notes", "weekly release notes")
        const result = yield* withCliFixture((sfx) =>
          sfx.opencode.spawn(["skill", "delete", "release-notes", "--scope", "global"]),
        )
        fixture.opencode.expectExit(result, 4, "skill delete (global, no flag)")
      }),
  )

  cliIt.live(
    "skill delete — global scope with --i-understand-this-is-global stages a delete proposal",
    (fixture) =>
      Effect.gen(function* () {
        yield* seedGlobalSkill(fixture.home, "release-notes", "weekly release notes")
        const result = yield* fixture.opencode.spawn([
          "skill",
          "delete",
          "release-notes",
          "--scope",
          "global",
          "--i-understand-this-is-global",
        ])
        fixture.opencode.expectExit(result, 0, "skill delete (global, with flag)")
        // Source SKILL.md must remain — only a proposal was staged.
        const onDisk = yield* Effect.promise(() =>
          readFile(join(positronicHome(fixture.home), "global-skills", "release-notes", "SKILL.md"), "utf8"),
        )
        expect(onDisk).toContain("weekly release notes")
      }),
  )
})

describe("skill-workshop CLI", () => {
  cliIt.live("skill-workshop list — empty table when no proposals are staged", (fixture) =>
    Effect.gen(function* () {
      yield* ensureGlobalSkillRoots(fixture.home)
      const result = yield* fixture.opencode.spawn(["skill-workshop", "list"])
      fixture.opencode.expectExit(result, 0, "skill-workshop list")
      expect(result.stdout).toContain("No skill proposals found.")
    }),
  )

  cliIt.live(
    "skill-workshop approve — without --i-understand-this-is-global exits 4 for global",
    (fixture) =>
      Effect.gen(function* () {
        yield* ensureGlobalSkillRoots(fixture.home)
        const proposalID = randomUUID()

        // Stage a global proposal by creating the SKILL.md and proposal.json
        // under <positronic-home>/agents/operator/workshop/<uuid>/ with the
        // schemaVersion 2 layout that the store expects.
        const stagingDir = join(positronicHome(fixture.home), "agents", "operator", "workshop", proposalID)
        yield* Effect.promise(() => mkdir(stagingDir, { recursive: true }))
        yield* Effect.promise(() =>
          writeFile(join(stagingDir, "SKILL.md"), skillBody("release-notes", "weekly release notes"), "utf8"),
        )
        yield* Effect.promise(() =>
          writeFile(
            join(stagingDir, "proposal.json"),
            JSON.stringify({
              schemaVersion: 2,
              id: proposalID,
              agentID: "operator",
              name: "release-notes",
              description: "weekly release notes",
              scope: "global",
              status: "staged",
              createdAt: new Date().toISOString(),
              operation: "create",
            }),
            "utf8",
          ),
        )

        const result = yield* fixture.opencode.spawn(["skill-workshop", "approve", "operator", proposalID])
        fixture.opencode.expectExit(result, 4, "skill-workshop approve (global, no flag)")
      }),
  )

  cliIt.live(
    "skill-workshop approve — with --i-understand-this-is-global publishes the SKILL.md",
    (fixture) =>
      Effect.gen(function* () {
        yield* ensureGlobalSkillRoots(fixture.home)
        const proposalID = randomUUID()

        const stagingDir = join(positronicHome(fixture.home), "agents", "operator", "workshop", proposalID)
        yield* Effect.promise(() => mkdir(stagingDir, { recursive: true }))
        yield* Effect.promise(() =>
          writeFile(join(stagingDir, "SKILL.md"), skillBody("release-notes", "weekly release notes"), "utf8"),
        )
        yield* Effect.promise(() =>
          writeFile(
            join(stagingDir, "proposal.json"),
            JSON.stringify({
              schemaVersion: 2,
              id: proposalID,
              agentID: "operator",
              name: "release-notes",
              description: "weekly release notes",
              scope: "global",
              status: "staged",
              createdAt: new Date().toISOString(),
              operation: "create",
            }),
            "utf8",
          ),
        )

        const result = yield* fixture.opencode.spawn([
          "skill-workshop",
          "approve",
          "operator",
          proposalID,
          "--i-understand-this-is-global",
        ])
        fixture.opencode.expectExit(result, 0, "skill-workshop approve (global, with flag)")
        const onDisk = yield* Effect.promise(() =>
          readFile(join(positronicHome(fixture.home), "global-skills", "release-notes", "SKILL.md"), "utf8"),
        )
        expect(onDisk).toContain("weekly release notes")
      }),
  )

  cliIt.live("skill-workshop reject — records rejection with the operator reason", (fixture) =>
    Effect.gen(function* () {
      yield* ensureGlobalSkillRoots(fixture.home)
      const proposalID = randomUUID()

      const stagingDir = join(positronicHome(fixture.home), "agents", "operator", "workshop", proposalID)
      yield* Effect.promise(() => mkdir(stagingDir, { recursive: true }))
      yield* Effect.promise(() =>
        writeFile(join(stagingDir, "SKILL.md"), skillBody("release-notes", "weekly release notes"), "utf8"),
      )
      yield* Effect.promise(() =>
        writeFile(
          join(stagingDir, "proposal.json"),
          JSON.stringify({
            schemaVersion: 2,
            id: proposalID,
            agentID: "operator",
            name: "release-notes",
            description: "weekly release notes",
            scope: "global",
            status: "staged",
            createdAt: new Date().toISOString(),
            operation: "create",
          }),
          "utf8",
        ),
      )

      const reject = yield* fixture.opencode.spawn([
        "skill-workshop",
        "reject",
        "operator",
        proposalID,
        "needs-narrower-scope",
      ])
      fixture.opencode.expectExit(reject, 0, "skill-workshop reject")
      const list = yield* fixture.opencode.spawn(["skill-workshop", "list"])
      expect(list.stdout).toContain("rejected")
    }),
  )
})
